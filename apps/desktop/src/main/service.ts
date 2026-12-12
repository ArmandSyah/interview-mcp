import { installedRuntime } from './local-execution';
import { pistonPackages } from '../shared/piston-runtimes';
import { languages, sessionKey, solutionFile, type Language } from '../shared/languages';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { defaultSettings, LocalStore } from './storage';
import { McpConnection } from './mcp';
import { ManagedSandbox } from './sandbox';
import { MANAGED_PISTON_URL, type SandboxStatus } from '../shared/sandbox';
import { parseSubmission, parseTestReport } from '../shared/test-report';
import type {
  PracticeKind,
  PracticeQueueItem,
  PracticeQueueState,
  PracticeReflection,
  ReflectionDraft,
  ReflectionInput,
} from '../shared/practice';
import { runCoachTurn } from '@interview-workbench/coach';
import { runAgent, DESIGN_COACH_PROMPT, discussFailedCase } from './agent';
import {
  passingRuns,
  savePredictionRecord,
  savePredictionOutcome,
  coachGuidance,
} from '../../../../shared/coaching/harness';
import { DISCUSS_FAILED_CASE, desktopCoachStep } from '../shared/coach';
import { DesignStore, designDigest } from './design-storage';
import {
  emptyDesignDraft,
  type DesignCheckpoint,
  type DesignDraft,
  type DesignLibrary,
  type DesignReview,
  type DesignSession,
  type DesignSummary,
} from '../shared/design';
import { AnthropicModel, OllamaModel, type Model } from './providers';
import { gradeEvidence } from './grading';
import type {
  AppEvent,
  ChatItem,
  DebugRecording,
  PracticeSession,
  RunnerInfo,
  Problem,
  Settings,
  SettingsUpdate,
  Snapshot,
} from '../shared/types';

export interface Vault {
  available(): boolean;
  encrypt(value: string): string;
  decrypt(value: string): string;
}
export const settingsSchema = z
  .object({
    provider: z.enum(['disabled', 'ollama', 'anthropic']),
    model: z.string().min(1).max(120),
    ollamaUrl: z.string().max(500),
    corpusPath: z.string().max(4000),
    pistonUrl: z.string().max(500),
    managedSandbox: z.boolean().default(false),
    connection: z.enum(['local', 'remote']),
    mcpUrl: z.string().max(1000),
    apiKey: z.string().max(500).optional(),
    mcpKey: z.string().max(8192).optional(),
    clearApiKey: z.boolean().optional(),
    clearMcpKey: z.boolean().optional(),
  })
  .strict();

type Scaffold = {
  followups?: string[];
  attempt_id: string;
  mode: string;
  files_to_create: { relative_path: string; contents: string; sha256: string }[];
};

export const reflectionDraftSchema = z
  .object({
    reflection_id: z.string().uuid(),
    expected_version: z.number().int().min(0),
    answer: z.string().max(8000),
    takeaway: z.string().max(2000),
    next_action: z.string().max(2000),
    self_rating: z.enum(['needs_work', 'with_effort', 'recalled']),
  })
  .strict();

function coachTestEvidence(session: PracticeSession): string {
  if (session.result == null) return 'Not run';
  try {
    const report = parseTestReport(session.result, session.attemptId, session.problem.id);
    const counts = `${report.tests_passed}/${report.tests_total} passed`;
    const step = desktopCoachStep(session);
    if (step.kind === 'run')
      return `${counts} (draft match unconfirmed). Run tests on the current draft before diagnosing a failure.`;
    const source =
      report.execution_source === 'local_report' ? ' (local report, not server verified)' : '';
    const summary = counts + source + '\nCoaching step: ' + coachGuidance(step);
    const failure = report.tests.find((item) => !item.passed);
    if (!failure) return summary;
    const label = `Case ${failure.index + 1}: ${failure.error ? 'execution error' : 'wrong answer'}`;
    const values = failure.error
      ? { input: failure.input }
      : { input: failure.input, expected: failure.expected, actual: failure.actual };
    const encoded = JSON.stringify(values);
    // Omit oversized examples as a whole to avoid presenting a partial value as evidence.
    return `${summary}\n${label}. ${encoded.length <= 1500 ? encoded : 'Case values omitted for size.'}`;
  } catch {
    return 'Saved report is invalid. Run tests again.';
  }
}

declare const __PRO_QUESTIONS__: { coding: Problem[]; design: DesignSummary[] };

export class WorkbenchService {
  private apiKey = '';
  private mcpKey = '';
  private scope = '';
  private connection: Snapshot['connection'] = 'disconnected';
  private error: string | null = null;
  private busy = false;
  private problems: Problem[] = [];
  private designProblems: DesignSummary[] = [];
  private installedPacks: Snapshot['installedPacks'] = [];
  private readonly designs: DesignStore;
  private progress = '';
  private agent: AbortController | null = null;
  private customRequest?: AbortController;
  private localCoachDiscovery = new AbortController();
  private agentId: string | null = null;
  private approvals = new Map<string, (allow: boolean) => void>();
  private practiceOwned = new Set<string>();
  private designVerified = new Set<string>();
  private designStatusRevision = 0;
  private designRecoveryError: { id: string; message: string } | null = null;
  /** Pending draft operations, including writes that wait for a state change. */
  private draftWrites = new Set<Promise<unknown>>();
  /** Resolves after a state change, including failure. New drafts wait for this promise. */
  private stateWrite: Promise<void> | null = null;

  constructor(
    readonly store: LocalStore,
    private readonly mcp: McpConnection,
    private readonly vault: Vault,
    private readonly emit: (event: AppEvent) => void,
    private readonly modelFactory?: (settings: Settings, key: string) => Model,
    private readonly sandbox?: ManagedSandbox,
  ) {
    this.designs = new DesignStore(store.root);
  }

  /** Load saved state and questions. Discover the optional coach after the library is ready. */
  async initialize(
    signal?: AbortSignal,
    discoverCoach?: (signal: AbortSignal) => Promise<string | null>,
    initiallyOffline = false,
  ): Promise<void> {
    await this.store.load();
    if (initiallyOffline && !this.offlineMode && !signal?.aborted) {
      await this.store.persist({ ...this.store.state, offlineMode: true });
      this.store.state.offlineMode = true;
    }
    let credentialError: string | null = null;
    if (this.vault.available()) {
      const unlock = (stored: string | undefined) => {
        if (!stored) return '';
        try {
          return this.vault.decrypt(stored);
        } catch {
          credentialError = 'Saved credentials could not be unlocked. Re-enter them in Settings.';
          return '';
        }
      };
      this.apiKey = unlock(this.store.state.credentials.apiKey);
      this.mcpKey = unlock(this.store.state.credentials.mcpKey);
    }
    this.scope = this.store.scope(this.mcpKey);
    if (signal?.aborted) return;
    await this.reconnect(signal);
    if (this.store.isNewWorkspace && !this.offlineMode && discoverCoach && !signal?.aborted) {
      const discovery = this.localCoachDiscovery.signal;
      void this.selectFirstCoach(
        discoverCoach,
        signal ? AbortSignal.any([signal, discovery]) : discovery,
      );
    }
    if (credentialError) {
      this.error = credentialError;
      this.publish();
    }
  }

  private async selectFirstCoach(
    discoverCoach: (signal: AbortSignal) => Promise<string | null>,
    signal: AbortSignal,
  ): Promise<void> {
    const model = await discoverCoach(signal).catch(() => null);
    if (!model || signal.aborted) return;
    this.store.state.settings.provider = 'ollama';
    this.store.state.settings.model = model;
    this.publish();
    // An active operation saves its own state snapshot. The next workspace save includes the coach.
    if (!this.busy && !this.draftWrites.size) {
      try {
        await this.store.persist();
      } catch {
        this.error =
          'The local coach is available for this session. Its setting could not be saved.';
        this.publish();
      }
    }
  }

  get offlineMode(): boolean {
    return this.store.state.offlineMode === true;
  }

  private get connectionSettings() {
    return this.offlineMode ? defaultSettings : this.store.state.settings;
  }

  requireOnline(): void {
    if (this.offlineMode)
      throw new Error('Return to your previous connection to use this feature.');
  }

  async setOfflineMode(enabled: boolean): Promise<void> {
    if (!this.store.isLoaded) throw new Error('Wait for the workspace to open.');
    if (this.offlineMode === enabled) return;
    this.idle();
    this.localCoachDiscovery.abort();
    await this.practiceAction(() =>
      this.withDraftBarrier(async () => {
        await this.store.persist({ ...this.store.state, offlineMode: enabled });
        this.store.state.offlineMode = enabled;
        await this.connect();
      }),
    );
  }

  settings(): Settings {
    return {
      ...this.connectionSettings,
      offlineMode: this.offlineMode,
      hasApiKey: !this.offlineMode && !!this.apiKey,
      hasMcpKey: !this.offlineMode && !!this.mcpKey,
      secureStorage: this.vault.available(),
    };
  }

  snapshot(): Snapshot {
    const workspace = this.store.workspace(this.scope);
    const pro =
      typeof __PRO_QUESTIONS__ !== 'undefined' &&
      this.connection === 'connected' &&
      this.connectionSettings.connection === 'local'
        ? __PRO_QUESTIONS__
        : undefined;
    return structuredClone({
      workspaceId: this.scope,
      mode: workspace.mode,
      installedPacks: this.installedPacks,
      designProblems: pro?.design.length
        ? [
            ...this.designProblems.filter((q) => !pro.design.some((p) => p.id === q.id)),
            ...pro.design,
          ]
        : this.designProblems,
      designSessions: workspace.designSessions,
      activeDesignSessionId: workspace.activeDesignSessionId,
      designSessionVerified: this.designVerified.has(workspace.activeDesignSessionId ?? ''),
      designStatusRevision: this.designStatusRevision,
      settings: this.settings(),
      problems: pro?.coding.length
        ? [...this.problems.filter((q) => !pro.coding.some((p) => p.id === q.id)), ...pro.coding]
        : this.problems,
      sessions: workspace.sessions,
      activeProblemId: workspace.activeProblemId,
      welcomeChat: workspace.chat,
      progress: this.progress,
      connection: this.connection,
      error: this.error,
      busy: this.busy,
      chatId: this.agentId,
      customRunning: !!this.customRequest,
      customRunner: this.customRunner(),
      workspacePath: this.store.root,
    });
  }
  private publish(): void {
    this.emit({ type: 'snapshot', snapshot: this.snapshot() });
  }
  private active(): PracticeSession | undefined {
    const workspace = this.store.workspace(this.scope);
    return workspace.sessions.find((session) => sessionKey(session) === workspace.activeProblemId);
  }
  private requiredSession(): PracticeSession {
    const session = this.active();
    if (!session) throw new Error('Choose a problem first');
    return session;
  }
  private idle(): void {
    if (this.busy)
      throw new Error('An operation is still running. Stop it or wait before switching.');
  }
  private sanitize(error: unknown): string {
    let text = error instanceof Error ? error.message : 'Operation failed';
    for (const key of [this.apiKey, this.mcpKey])
      if (key) text = text.split(key).join('[redacted]');
    return text.slice(0, 1200);
  }

  async reconnect(signal?: AbortSignal): Promise<void> {
    await this.practiceAction(() => this.withDraftBarrier(() => this.connect(signal)));
  }

  private async connect(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return;
    this.practiceOwned.clear();
    this.designVerified.clear();
    this.designStatusRevision++;
    this.designRecoveryError = null;
    this.scope = this.store.scope(this.mcpKey);
    this.problems = [];
    this.designProblems = [];
    this.installedPacks = [];
    this.progress = '';
    this.connection = 'connecting';
    this.error = null;
    this.publish();
    try {
      await this.mcp.connect(this.connectionSettings, this.offlineMode ? '' : this.mcpKey, signal);
      signal?.throwIfAborted();
      if (this.connectionSettings.connection === 'remote' && this.mcp.accountIdentity) {
        const next = structuredClone(this.store.state);
        const scope = this.store.bindAccount(this.mcpKey, this.mcp.accountIdentity, next);
        await this.store.persist(next);
        this.store.state.accountScopes = next.accountScopes;
        this.store.state.credentialAccounts = next.credentialAccounts;
        this.scope = scope;
      }
      signal?.throwIfAborted();
      this.problems = await this.mcp.call<Problem[]>('list_problems', {}, signal);
      this.progress = await this.mcp.call<string>('get_progress', {}, signal);
      this.designProblems = this.mcp.tools.some((tool) => tool.name === 'list_design_problems')
        ? await this.mcp.call<DesignSummary[]>('list_design_problems', {}, signal)
        : [];
      this.installedPacks = this.mcp.tools.some((tool) => tool.name === 'list_content_packs')
        ? await this.mcp.call('list_content_packs', {}, signal)
        : [];
      signal?.throwIfAborted();
      this.connection = 'connected';
      if (this.store.workspace(this.scope).mode === 'coding')
        await this.refreshSavedQuestion(signal);
    } catch (error) {
      await this.mcp.close();
      this.connection = 'disconnected';
      this.problems = [];
      this.designProblems = [];
      this.installedPacks = [];
      this.progress = '';
      this.error = this.sanitize(error);
    }
  }

  async updateSettings(input: SettingsUpdate): Promise<void> {
    this.requireOnline();
    this.idle();
    const { apiKey, mcpKey, clearApiKey, clearMcpKey, ...settings } = settingsSchema.parse(input);
    if (settings.managedSandbox && !this.store.state.settings.managedSandbox)
      throw new Error('Use Enable local execution to opt into the privileged sandbox first.');
    if (settings.managedSandbox && settings.pistonUrl !== MANAGED_PISTON_URL)
      throw new Error('The app-managed sandbox uses http://127.0.0.1:2000.');
    for (const value of [settings.ollamaUrl, settings.pistonUrl]) {
      const url = new URL(value);
      if (
        url.protocol !== 'http:' ||
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        throw new Error('Local services must use HTTP loopback URLs');
    }
    if (settings.connection === 'remote') {
      const url = new URL(settings.mcpUrl);
      if (url.username || url.password || url.search || url.hash)
        throw new Error('Do not put credentials or parameters in the MCP URL');
      if (
        url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      )
        throw new Error('Use HTTPS for a remote MCP connection');
    }
    this.localCoachDiscovery.abort();
    await this.practiceAction(() =>
      this.withDraftBarrier(async () => {
        const nextApiKey = clearApiKey ? '' : apiKey || this.apiKey;
        const nextMcpKey = clearMcpKey ? '' : mcpKey || this.mcpKey;
        const previous = this.store.state.settings;
        const coachChanged =
          settings.provider !== previous.provider ||
          settings.model !== previous.model ||
          settings.ollamaUrl !== previous.ollamaUrl ||
          nextApiKey !== this.apiKey;
        const keepConnection =
          this.connection === 'connected' &&
          coachChanged &&
          !mcpKey &&
          !clearMcpKey &&
          (['connection', 'mcpUrl', 'corpusPath', 'pistonUrl', 'managedSandbox'] as const).every(
            (field) => settings[field] === previous[field],
          );
        const next = structuredClone(this.store.state);
        next.settings = settings;
        next.credentials = this.vault.available()
          ? {
              ...(nextApiKey ? { apiKey: this.vault.encrypt(nextApiKey) } : {}),
              ...(nextMcpKey ? { mcpKey: this.vault.encrypt(nextMcpKey) } : {}),
            }
          : {};
        await this.store.persist(next);
        const stopSandbox = this.store.state.settings.managedSandbox && !settings.managedSandbox;
        this.store.state.settings = next.settings;
        this.store.state.credentials = next.credentials;
        this.apiKey = nextApiKey;
        this.mcpKey = nextMcpKey;
        let stopError: string | null = null;
        if (stopSandbox) {
          try {
            await this.sandbox?.stop();
          } catch (error) {
            stopError = this.sanitize(error);
          }
        }
        if (keepConnection) this.error = null;
        else await this.connect();
        if (stopError !== null)
          throw new Error(`Settings saved. Cannot stop the local sandbox: ${stopError}`);
      }),
    );
  }

  sandboxInfo(): SandboxStatus {
    return (
      this.sandbox?.status() ?? {
        phase: 'unchecked',
        managed: false,
        message: 'Sandbox manager is not available in this environment.',
      }
    );
  }
  async inspectSandbox(): Promise<SandboxStatus> {
    this.requireOnline();
    this.idle();
    if (!this.sandbox) throw new Error('Sandbox manager is unavailable');
    this.busy = true;
    this.publish();
    try {
      return await this.sandbox.inspect();
    } finally {
      this.busy = false;
      this.publish();
    }
  }
  async enableSandbox(): Promise<SandboxStatus> {
    this.requireOnline();
    this.idle();
    if (!this.sandbox) throw new Error('Sandbox manager is unavailable');
    if (this.store.state.settings.connection !== 'local' && !this.mcp.usesLocalExecution)
      throw new Error('This remote server does not support local code execution');
    this.busy = true;
    this.publish();
    let status: SandboxStatus;
    try {
      status = await this.sandbox.enable();
      this.store.state.settings.managedSandbox = true;
      this.store.state.settings.pistonUrl = MANAGED_PISTON_URL;
      await this.store.persist();
    } finally {
      this.busy = false;
      this.publish();
    }
    await this.reconnect();
    return status;
  }
  async stopSandbox(): Promise<SandboxStatus> {
    this.idle();
    if (!this.sandbox) throw new Error('Sandbox manager is unavailable');
    this.busy = true;
    this.publish();
    try {
      return await this.sandbox.stop();
    } finally {
      this.busy = false;
      this.publish();
    }
  }

  private async practiceAction<T>(action: () => Promise<T>): Promise<T> {
    this.idle();
    this.busy = true;
    this.publish();
    try {
      return await action();
    } finally {
      this.busy = false;
      this.publish();
    }
  }

  /** Wait for drafts received before the operation. The caller must hold the action lock. */
  private async withDraftBarrier<T>(operation: () => Promise<T>): Promise<T> {
    const earlierWrites = [...this.draftWrites];
    let release!: () => void;
    this.stateWrite = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      const results = await Promise.allSettled(earlierWrites);
      const failure = results.find((result) => result.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
      return await operation();
    } finally {
      this.stateWrite = null;
      release();
    }
  }

  /** Keep draft writes outside the action lock, except during a state change. */
  private draftWrite<T>(operation: () => Promise<T>): Promise<T> {
    const scope = this.scope;
    const invoke = () => {
      if (this.scope !== scope) throw new Error('Workspace changed. Retry the draft save.');
      return operation();
    };
    const pending = this.stateWrite ? this.stateWrite.then(invoke) : invoke();
    this.draftWrites.add(pending);
    return pending.finally(() => this.draftWrites.delete(pending));
  }
  async practiceQueue(): Promise<PracticeQueueState> {
    const names = [
      'get_practice_queue',
      'get_practice_review',
      'list_practice_sources',
      'add_practice_review',
      'record_practice_reflection',
      'list_practice_reflections',
      'reschedule_practice_review',
      'pause_practice_review',
    ];
    if (!names.every((name) => this.mcp.tools.some((tool) => tool.name === name)))
      return { supported: false, items: [], sources: [] };
    return this.practiceAction(async () => ({
      supported: true,
      items: await this.mcp.call<PracticeQueueItem[]>('get_practice_queue', { limit: 2000 }),
      sources: await this.mcp.call('list_practice_sources', { limit: 500 }),
    }));
  }
  async addPracticeReview(
    kind: PracticeKind,
    sourceId: string,
    daysAhead: number,
  ): Promise<PracticeQueueItem> {
    return this.practiceAction(() =>
      this.mcp.call('add_practice_review', {
        kind,
        source_id: sourceId,
        days_ahead: daysAhead,
      }),
    );
  }
  async reschedulePracticeReview(
    itemId: string,
    daysAhead: number,
    expectedVersion: number,
  ): Promise<PracticeQueueItem> {
    return this.practiceAction(() =>
      this.mcp.call('reschedule_practice_review', {
        item_id: itemId,
        days_ahead: daysAhead,
        expected_version: expectedVersion,
      }),
    );
  }
  async pausePracticeReview(
    itemId: string,
    paused: boolean,
    expectedVersion: number,
  ): Promise<PracticeQueueItem> {
    return this.practiceAction(() =>
      this.mcp.call('pause_practice_review', {
        item_id: itemId,
        paused,
        expected_version: expectedVersion,
      }),
    );
  }
  async practiceReflections(itemId: string): Promise<PracticeReflection[]> {
    return this.practiceAction(() =>
      this.mcp.call('list_practice_reflections', { item_id: itemId, limit: 500 }),
    );
  }
  async loadReflectionDraft(itemId: string): Promise<ReflectionDraft> {
    const scope = this.scope;
    const item = await this.mcp.call<PracticeQueueItem>('get_practice_review', { item_id: itemId });
    if (this.scope !== scope) throw new Error('Workspace changed; reopen the practice queue.');
    this.practiceOwned.add(item.id);
    const stored = this.store.workspace(this.scope).reflectionDrafts[itemId];
    return stored
      ? reflectionDraftSchema.parse(stored)
      : {
          reflection_id: randomUUID(),
          expected_version: item.version,
          answer: '',
          takeaway: '',
          next_action: '',
          self_rating: 'needs_work',
        };
  }
  async saveReflectionDraft(itemId: string, input: ReflectionDraft): Promise<void> {
    await this.draftWrite(async () => {
      const scope = this.scope;
      const draft = reflectionDraftSchema.parse(input);
      // Ownership is immutable through practice APIs. Once checked on load, local
      // autosave need not consume a remote request on every short typing pause.
      if (!this.practiceOwned.has(itemId)) {
        await this.mcp.call('get_practice_review', { item_id: itemId });
        this.practiceOwned.add(itemId);
      }
      if (this.scope !== scope) throw new Error('Workspace changed; reopen the practice queue.');
      this.store.workspace(scope).reflectionDrafts[itemId] = draft;
      await this.store.persist();
    });
  }
  async recordPracticeReflection(input: ReflectionInput): Promise<PracticeReflection> {
    const { item_id, ...draft } = input;
    const validated = reflectionDraftSchema.parse(draft);
    if (!validated.answer.trim()) throw new Error('Record your own recall answer first.');
    return this.practiceAction(async () => {
      const result = await this.mcp.call<PracticeReflection>('record_practice_reflection', {
        item_id,
        ...validated,
      });
      // Preserve an in-flight/newer local draft; clear only the committed evidence.
      const drafts = this.store.workspace(this.scope).reflectionDrafts;
      if (
        drafts[item_id] &&
        JSON.stringify(reflectionDraftSchema.parse(drafts[item_id])) === JSON.stringify(validated)
      )
        delete drafts[item_id];
      await this.store.persist();
      return result;
    });
  }

  async startProblem(id: string, language?: Language): Promise<void> {
    this.idle();
    const workspace = this.store.workspace(this.scope);
    const existing = workspace.sessions
      .filter(
        (session) =>
          session.problem.id === id && (!language || (session.language ?? 'python') === language),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const resume =
      existing.find((session) => sessionKey(session) === workspace.activeProblemId) ?? existing[0];
    if (resume) return this.activateProblem(sessionKey(resume));
    const selected = language ?? 'python';
    const problem = this.problems.find((problem) => problem.id === id);
    if (!problem) throw new Error('Problem is not in the connected catalog');
    if (!(problem.languages ?? ['python']).includes(selected))
      throw new Error('This problem does not support the selected language.');
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      const result = await this.mcp.call<Scaffold>('start_problem', {
        problem_id: id,
        language: selected,
      });
      const artifact = result.files_to_create?.find(
        (file) => file.relative_path === `${id}/${solutionFile(selected)}`,
      );
      if (
        result.mode !== 'remote' ||
        !artifact ||
        createHash('sha256').update(artifact.contents).digest('hex') !== artifact.sha256
      )
        throw new Error('Server did not return a valid artifact-only scaffold');
      const description = await this.mcp.call<string>('get_problem_description', {
        attempt_id: result.attempt_id,
      });
      const session: PracticeSession = {
        problem,
        language: selected,
        attemptId: result.attempt_id,
        code: artifact.contents,
        starterCode: artifact.contents,
        followups: z.array(z.string()).safeParse(result.followups).data,
        description,
        chat: [],
        result: null,
        resultStale: false,
        submitted: false,
        hintDepth: 0,
        updatedAt: Date.now(),
      };
      const progress = await this.mcp.call<string>('get_progress', {});
      await this.withDraftBarrier(async () => {
        const next = structuredClone(this.store.state);
        next.workspaces[this.scope].sessions.push(session);
        next.workspaces[this.scope].activeProblemId = sessionKey(session);
        await this.store.saveCode(this.scope, session, next);
        workspace.sessions.push(session);
        workspace.activeProblemId = sessionKey(session);
        this.progress = progress;
      });
    } catch (error) {
      this.error = this.sanitize(error);
      throw new Error(this.error);
    } finally {
      this.busy = false;
      this.publish();
    }
  }

  /** The caller holds the draft barrier while the cached display is replaced. */
  private async refreshSavedQuestion(signal?: AbortSignal): Promise<void> {
    const session = this.active();
    if (
      !session ||
      this.connectionSettings.connection !== 'local' ||
      !this.mcp.tools.some((tool) => tool.name === 'get_saved_question_display')
    )
      return;
    const unavailable = 'Could not refresh this question. Showing your saved copy.';
    try {
      const display = await this.mcp.call<{
        problem_id: string;
        title: string;
        description: string;
        examples_changed: boolean;
      } | null>('get_saved_question_display', { attempt_id: session.attemptId }, signal);
      signal?.throwIfAborted();
      if (this.error?.startsWith(unavailable)) this.error = null;
      if (
        !display ||
        display.problem_id !== session.problem.id ||
        (session.description === display.description && session.problem.title === display.title)
      )
        return;
      const changed = {
        description: display.description,
        problem: { ...session.problem, title: display.title },
        examplesUpdated: display.examples_changed,
      };
      const next = structuredClone(this.store.state);
      const saved = next.workspaces[this.scope].sessions.find(
        (item) => item.attemptId === session.attemptId,
      )!;
      Object.assign(saved, changed);
      await this.store.persist(next);
      Object.assign(session, changed);
    } catch (error) {
      signal?.throwIfAborted();
      this.error = unavailable + ' ' + this.sanitize(error);
    }
  }

  async activateProblem(id: string): Promise<void> {
    await this.practiceAction(async () => {
      const workspace = this.store.workspace(this.scope);
      if (!workspace.sessions.some((session) => sessionKey(session) === id))
        throw new Error('No saved attempt for this problem');
      await this.selectWorkspace({ activeProblemId: id });
    });
  }

  async saveCode(id: string, code: string): Promise<void> {
    await this.draftWrite(async () => {
      if (Buffer.byteLength(code, 'utf8') > 100_000) throw new Error('Code must be at most 100 KB');
      const session = this.store
        .workspace(this.scope)
        .sessions.find((session) => sessionKey(session) === id);
      if (!session) throw new Error('No active workspace for this problem');
      if (session.code !== code) {
        session.code = code;
        session.draftRevision = randomUUID();
        session.updatedAt = Date.now();
        session.resultStale = !!session.result;
      }
      // Equal memory values do not prove that an earlier disk write succeeded.
      await this.store.saveCode(this.scope, session);
    });
  }

  async saveCustomInput(workspaceId: string, attemptId: string, input: string): Promise<void> {
    await this.draftWrite(async () => {
      if (workspaceId !== this.scope) throw new Error('Workspace changed. Retry the draft save.');
      const session = this.store
        .workspace(this.scope)
        .sessions.find((s) => s.attemptId === attemptId);
      if (!session) throw new Error('No saved attempt for this input.');
      session.customInput = input;
      await this.store.persist();
    });
  }

  async setMode(mode: 'coding' | 'design'): Promise<void> {
    await this.practiceAction(() => this.selectWorkspace({ mode }));
  }

  /** Commit selection fields after the write. The caller must hold the action lock. */
  private async selectWorkspace(selection: {
    mode?: 'coding' | 'design';
    activeProblemId?: string;
    activeDesignSessionId?: string;
  }): Promise<void> {
    await this.withDraftBarrier(async () => {
      const next = structuredClone(this.store.state);
      Object.assign(next.workspaces[this.scope], selection);
      await this.store.persist(next);
      Object.assign(this.store.workspace(this.scope), selection);
      if (selection.activeProblemId || selection.mode === 'coding')
        await this.refreshSavedQuestion();
    });
  }

  async installContentPack(packageJson: string, licenseJson: string): Promise<void> {
    if (this.connectionSettings.connection !== 'local')
      throw new Error('Install packs in a local workspace');
    await this.designAction(async () => {
      await this.mcp.call('install_content_pack', {
        package_json: packageJson,
        license_json: licenseJson,
      });
      this.problems = await this.mcp.call('list_problems', {});
      this.designProblems = await this.mcp.call('list_design_problems', {});
      this.installedPacks = await this.mcp.call('list_content_packs', {});
    });
  }

  private designSession(id?: string): DesignSession {
    const workspace = this.store.workspace(this.scope);
    const session = workspace.designSessions.find(
      (item) => item.id === (id ?? workspace.activeDesignSessionId),
    );
    if (!session) throw new Error('Choose a system design question first');
    return session;
  }

  private async designAction<T>(action: () => Promise<T>): Promise<T> {
    this.idle();
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      return await action();
    } catch (error) {
      this.error = this.sanitize(error);
      throw new Error(this.error);
    } finally {
      try {
        await this.store.persist();
      } finally {
        this.busy = false;
        this.publish();
      }
    }
  }

  async startDesign(problemId: string, newAttempt = false): Promise<void> {
    this.idle();
    const workspace = this.store.workspace(this.scope);
    const existing = [...workspace.designSessions]
      .reverse()
      .find((item) => item.problem_id === problemId && item.status === 'in_progress');
    if (existing && !newAttempt) return this.activateDesign(existing.id);
    if (!this.designProblems.some((item) => item.id === problemId))
      throw new Error('This question is not in the connected catalog');
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      const record = await this.mcp.call<
        Pick<
          DesignSession,
          'id' | 'problem_id' | 'brief' | 'status' | 'started_at' | 'completed_at'
        >
      >('start_design_session', { problem_id: problemId });
      const session: DesignSession = {
        ...record,
        chat: [],
        hintDepth: 0,
        latestCheckpointId: null,
        review: null,
        draftDigest: '',
        updatedAt: Date.now(),
      };
      await this.withDraftBarrier(async () => {
        session.draftDigest = await this.designs.save(this.scope, session.id, emptyDesignDraft());
        const next = structuredClone(this.store.state);
        next.workspaces[this.scope].designSessions.push(session);
        next.workspaces[this.scope].activeDesignSessionId = session.id;
        next.workspaces[this.scope].mode = 'design';
        await this.store.persist(next);
        workspace.designSessions.push(session);
        this.designVerified.add(session.id);
        workspace.activeDesignSessionId = session.id;
        workspace.mode = 'design';
      });
    } catch (error) {
      this.error = this.sanitize(error);
      throw new Error(this.error);
    } finally {
      this.busy = false;
      this.publish();
    }
  }

  async activateDesign(sessionId: string): Promise<void> {
    await this.practiceAction(async () => {
      this.designSession(sessionId);
      this.designVerified.delete(sessionId);
      await this.draftWrite(() => this.verifyDesignSession(sessionId));
      await this.selectWorkspace({ activeDesignSessionId: sessionId });
    });
  }

  private async verifyDesignSession(sessionId: string): Promise<void> {
    if (this.designVerified.has(sessionId)) return;
    const session = this.designSession(sessionId);
    if (!this.mcp.tools.some((tool) => tool.name === 'get_design_session'))
      throw new Error('Update the connected server to read the status of saved design sessions.');
    const record = z
      .object({
        id: z.string().uuid(),
        problem_id: z.string(),
        status: z.enum(['in_progress', 'completed']),
        worked_design: z.array(z.string()).optional(),
        completed_at: z.iso.datetime({ offset: true }).nullable(),
      })
      .parse(await this.mcp.call('get_design_session', { session_id: sessionId }));
    if (record.id !== session.id || record.problem_id !== session.problem_id)
      throw new Error('The server returned a different design session.');
    if ((record.status === 'completed') !== (record.completed_at !== null))
      throw new Error('The server returned an incorrect completion time for this design session.');
    // Completion is permanent. An older read must not unlock a completed local session.
    if (record.status === 'completed') {
      if (record.worked_design) session.worked_design = record.worked_design;
      session.status = record.status;
      session.completed_at = record.completed_at;
    }
    try {
      await this.store.persist();
      this.designVerified.add(sessionId);
      if (this.designRecoveryError?.id === sessionId) {
        if (this.error === this.designRecoveryError.message) this.error = null;
        this.designRecoveryError = null;
      }
    } finally {
      this.publish();
    }
  }

  async loadDesignLibrary(workspaceId: string): Promise<DesignLibrary> {
    return this.draftWrite(async () => {
      if (workspaceId !== this.scope)
        throw new Error('Workspace changed. Reopen the design library.');
      return this.designs.loadLibrary(this.scope);
    });
  }

  async saveDesignLibrary(workspaceId: string, library: DesignLibrary): Promise<void> {
    return this.draftWrite(async () => {
      if (workspaceId !== this.scope)
        throw new Error('Workspace changed. Reopen the design library.');
      await this.designs.saveLibrary(this.scope, library);
    });
  }

  async loadDesignDraft(sessionId: string): Promise<DesignDraft> {
    return this.draftWrite(async () => {
      await this.verifyDesignSession(sessionId);
      return this.designs.load(this.scope, sessionId);
    });
  }

  async saveDesignDraft(sessionId: string, draft: DesignDraft): Promise<string> {
    return this.draftWrite(async () => {
      await this.verifyDesignSession(sessionId);
      const session = this.designSession(sessionId);
      if (session.status === 'completed')
        throw new Error('This session is finished; start a new attempt to make changes');
      const digest = await this.designs.save(this.scope, sessionId, draft);
      session.draftDigest = digest;
      session.updatedAt = Date.now();
      await this.store.persist();
      this.publish();
      return digest;
    });
  }

  private async captureDesign(session: DesignSession, label: string): Promise<DesignCheckpoint> {
    await this.verifyDesignSession(session.id);
    if (session.status === 'completed') throw new Error('This session is finished');
    const id = randomUUID();
    const { draft, digest, diagram } = await this.designs.checkpoint(this.scope, session.id, id);
    const checkpoint = await this.mcp.call<DesignCheckpoint>('save_design_checkpoint', {
      session_id: session.id,
      checkpoint_id: id,
      scene_digest: digest,
      notes: draft.notes,
      diagram,
      label,
    });
    session.latestCheckpointId = checkpoint.id;
    return checkpoint;
  }

  async checkpointDesign(label = 'Checkpoint'): Promise<DesignCheckpoint> {
    return this.designAction(() => this.captureDesign(this.designSession(), label));
  }

  async designCheckpoints(): Promise<DesignCheckpoint[]> {
    return this.mcp.call('list_design_checkpoints', { session_id: this.designSession().id });
  }

  async restoreDesignCheckpoint(checkpointId: string): Promise<DesignDraft> {
    return this.designAction(async () => {
      const session = this.designSession();
      if (session.status === 'completed')
        throw new Error('Start a new attempt to edit a finished session');
      const checkpoint = await this.mcp.call<DesignCheckpoint>('get_design_snapshot', {
        session_id: session.id,
        checkpoint_id: checkpointId,
      });
      // Preserve the current draft before restoring older evidence.
      await this.captureDesign(session, 'Before restore');
      const draft = await this.designs.restore(
        this.scope,
        session.id,
        checkpointId,
        checkpoint.scene_digest,
      );
      session.draftDigest = designDigest(draft);
      session.updatedAt = Date.now();
      return draft;
    });
  }

  async reviewDesign(): Promise<void> {
    await this.designAction(async () => {
      const session = this.designSession();
      const checkpoint = await this.captureDesign(session, 'Review');
      session.review = await this.mcp.call('evaluate_design', {
        session_id: session.id,
        checkpoint_id: checkpoint.id,
      });
    });
  }

  private recordDesign(session: DesignSession, item: ChatItem): void {
    const index = session.chat.findIndex((entry) => entry.id === item.id);
    if (index >= 0) session.chat[index] = item;
    else session.chat.push(item);
    if (session.chat.length > 200) session.chat.splice(0, session.chat.length - 200);
    this.emit({ type: 'design-chat', item, sessionId: session.id });
  }

  private async executeDesign(
    name: string,
    args: Record<string, unknown>,
    session: DesignSession,
    checkpoint: DesignCheckpoint | null,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const input: Record<string, unknown> = { session_id: session.id };
    if (name === 'get_design_hint') {
      const depth = z
        .number()
        .int()
        .min(1)
        .max(3)
        .parse(args.depth ?? 1);
      if (depth > session.hintDepth + 1)
        throw new Error('Use hints progressively, one level at a time');
      input.depth = depth;
    } else if (name === 'get_design_snapshot' || name === 'evaluate_design') {
      if (!checkpoint) throw new Error('A captured checkpoint is required');
      input.checkpoint_id = checkpoint.id;
    } else if (name !== 'get_design_brief')
      throw new Error('The design coach only has read/review tools');
    const result = await this.mcp.call(name, input, signal);
    signal?.throwIfAborted();
    if (name === 'get_design_hint')
      session.hintDepth = Math.max(session.hintDepth, input.depth as number);
    if (name === 'evaluate_design') session.review = result as DesignReview;
    return result;
  }

  async designHint(): Promise<void> {
    await this.designAction(async () => {
      const session = this.designSession();
      const result = (await this.executeDesign(
        'get_design_hint',
        { depth: Math.min(3, session.hintDepth + 1) },
        session,
        null,
      )) as { hint: string };
      this.recordDesign(session, {
        id: randomUUID(),
        role: 'assistant',
        text: result.hint,
        timestamp: Date.now(),
      });
    });
  }

  async finishDesign(): Promise<void> {
    await this.designAction(() =>
      this.withDraftBarrier(async () => {
        const session = this.designSession();
        await this.verifyDesignSession(session.id);
        if (!session.review || session.review.scene_digest !== session.draftDigest)
          throw new Error('Review your current checkpoint before finishing');
        this.designVerified.delete(session.id);
        let record: DesignSession;
        try {
          record = await this.mcp.call<DesignSession>('finish_design_session', {
            session_id: session.id,
            checkpoint_id: session.review.checkpoint_id,
          });
        } catch (error) {
          this.designRecoveryError = { id: session.id, message: this.sanitize(error) };
          throw error;
        }
        if (record.worked_design) session.worked_design = record.worked_design;
        session.status = record.status;
        session.completed_at = record.completed_at;
        this.designVerified.add(session.id);
      }),
    );
  }

  async designExport(format: 'excalidraw' | 'workspace'): Promise<string> {
    const session = this.designSession();
    const draft = await this.designs.load(this.scope, session.id);
    return JSON.stringify(
      format === 'excalidraw'
        ? { type: 'excalidraw', version: 2, source: 'Interview Workbench', ...draft.scene }
        : {
            type: 'interview-design',
            version: 1,
            brief: session.brief,
            draft,
            review: session.review,
          },
      null,
      2,
    );
  }

  async exportWorkspace(): Promise<string> {
    this.idle();
    await this.designs.flush();
    const designLibrary = await this.designs.loadLibrary(this.scope);
    const workspace = structuredClone(this.store.workspace(this.scope));
    const practice = await this.mcp.call<{ design_checkpoints: DesignCheckpoint[] }>(
      'export_practice_data',
      {},
    );
    const designs = [];
    for (const session of workspace.designSessions) {
      const draft = await this.designs.load(this.scope, session.id);
      const history = practice.design_checkpoints.filter((item) => item.session_id === session.id);
      const checkpoints = [];
      for (const checkpoint of history)
        checkpoints.push({
          metadata: checkpoint,
          draft: await this.designs.readCheckpoint(
            this.scope,
            session.id,
            checkpoint.id,
            checkpoint.scene_digest,
          ),
        });
      designs.push({ sessionId: session.id, draft, checkpoints });
    }
    return JSON.stringify(
      {
        type: 'interview-workbench-backup',
        version: 1,
        createdAt: new Date().toISOString(),
        workspace,
        practice,
        designs,
        designLibrary,
        installedPacks: this.installedPacks,
      },
      null,
      2,
    );
  }

  private record(session: PracticeSession | undefined, item: ChatItem): void {
    const chat = session?.chat ?? this.store.workspace(this.scope).chat;
    const index = chat.findIndex((existing) => existing.id === item.id);
    if (index >= 0) chat[index] = item;
    else chat.push(item);
    if (chat.length > 200) chat.splice(0, chat.length - 200);
    this.emit({ type: 'chat', item, problemId: session ? sessionKey(session) : '' });
  }

  async recordPrediction(runId: string, answer?: string): Promise<void> {
    await this.practiceAction(() =>
      this.withDraftBarrier(async () => {
        const session = this.requiredSession();
        if (session.runId !== runId || this.store.workspace(this.scope).mode !== 'coding')
          throw new Error('The test run changed. Reopen the current case.');
        const step = desktopCoachStep(session);
        const { prediction } = await runCoachTurn({
          step,
          prediction: { runId, previous: session.prediction, answer },
          signal: new AbortController().signal,
        });
        if (!prediction) throw new Error('Run the current draft before starting a prediction.');
        if (prediction === session.prediction) return;
        const next = structuredClone(this.store.state);
        const target = next.workspaces[this.scope].sessions.find(
          (item) => item.attemptId === session.attemptId,
        )!;
        target.prediction = prediction;
        if (prediction.answered && step.kind === 'predict') {
          savePredictionRecord(
            (target.predictionHistory ??= []),
            prediction,
            runId,
            target.testedRevision,
            step.row,
          );
        }
        await this.store.persist(next);
        session.prediction = prediction;
        session.predictionHistory = target.predictionHistory;
      }),
    );
  }

  async runnerInfo(): Promise<RunnerInfo> {
    const denied = { run: false, submit: false, custom: false };
    const session = this.active();
    if (!session || this.connection !== 'connected')
      return { ...denied, message: 'Reconnect the workspace to run code.' };
    const language = session.language ?? 'python';
    const label = languages[language][0];
    const local = this.connectionSettings.connection === 'local';
    const available = {
      run: this.mcp.tools.some((tool) => tool.name === 'run_tests'),
      submit: this.mcp.tools.some((tool) => tool.name === 'submit_solution'),
      custom: Boolean(this.customRunner()),
    };
    if (local && language === 'python' && this.mcp.hasBundledPython)
      return { ...available, message: 'Bundled Python · Runs on this device, including offline.' };
    if (this.offlineMode)
      return {
        ...denied,
        message:
          language === 'python'
            ? 'Install the desktop download to run Python offline. You can still edit and save.'
            : 'The desktop download runs Python tests offline. You can edit and save ' +
              label +
              ' here.',
      };
    if (!local && !this.mcp.usesLocalExecution) {
      const actions = [available.run && 'tests', available.submit && 'submission'].filter(Boolean);
      return {
        ...available,
        message: actions.length
          ? 'Remote server · ' +
            label +
            ' code goes to the connected server for ' +
            actions.join(' and ') +
            '.'
          : 'The connected server does not offer grading. Switch to a local workspace in Settings.',
      };
    }
    const shared = local ? '' : ' Your account receives the test report.';
    if (this.connectionSettings.managedSandbox)
      return {
        ...available,
        message:
          'Local Piston · Starts on demand. The first run may download ' + label + '.' + shared,
      };
    try {
      if (await installedRuntime(this.connectionSettings.pistonUrl, language))
        return {
          ...available,
          message:
            'Local Piston · ' +
            label +
            ' ' +
            pistonPackages[language].version +
            ' installed.' +
            shared,
        };
      return {
        ...denied,
        setup: true,
        message: 'Local Piston needs ' + label + ' ' + pistonPackages[language].version + '.',
      };
    } catch {
      return {
        ...denied,
        setup: true,
        message: 'Local Piston unavailable. Start the sandbox to run ' + label + '.',
      };
    }
  }

  private customRunner(): Snapshot['customRunner'] {
    const session = this.active();
    if (
      !session ||
      this.connectionSettings.connection !== 'local' ||
      !this.mcp.tools.some((tool) => tool.name === 'run_custom_case')
    )
      return undefined;
    if ((session.language ?? 'python') === 'python' && this.mcp.hasBundledPython) return 'bundled';
    return this.offlineMode ? undefined : 'piston';
  }

  cancelCustomCase(): void {
    this.customRequest?.abort();
  }

  async runCustomCase(input: string, trace = false): Promise<DebugRecording | undefined> {
    this.idle();
    const session = this.requiredSession();
    if (!this.customRunner())
      throw new Error('Custom input needs a local runner for this language.');
    if (trace && (session.language ?? 'python') !== 'python')
      throw new Error('This runner cannot record steps for this language.');
    if (Buffer.byteLength(input, 'utf8') > 100_000 || !Array.isArray(JSON.parse(input)))
      throw new Error('Enter a JSON array of arguments up to 100 KB.');
    const code = session.code;
    const revision = (session.draftRevision ??= randomUUID());
    const request = new AbortController();
    this.customRequest = request;
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      const response = await this.execute(
        'run_custom_case',
        { input_json: input, ...(trace ? { trace: true } : {}) },
        session,
        code,
        request.signal,
      );
      request.signal.throwIfAborted();
      if (trace) {
        const lines = code.split(/\r\n?|\n/).length;
        const local = z.object({ name: z.string().max(160), value: z.string().max(320) });
        const frame = z.object({
          line: z.number().int().min(1).max(lines),
          locals: z.array(local).max(12),
        });
        const data = z
          .object({
            trace: z.object({ steps: z.array(frame).max(200), truncated: z.boolean() }),
            output: z.string(),
            error: z.string().nullable(),
            stderr: z.string(),
          })
          .safeParse(response);
        if (!data.success) throw new Error('The runner returned an invalid recording.');
        if (session.code !== code || session.draftRevision !== revision)
          throw new Error('The draft changed. Debug the current draft again.');
        const { trace: recording, ...outcome } = data.data;
        return { ...recording, ...outcome };
      }
      const result = z
        .object({
          output: z.string(),
          stdout: z.string(),
          stderr: z.string(),
          line: z.number().int().positive().nullish(),
          error: z.string().nullable(),
        })
        .parse(response);
      this.customRequest = undefined;
      session.previousCustomRun = result.error ? session.customRun : undefined;
      session.customRun = { code, revision, input, ...result };
      await this.store.persist();
      return undefined;
    } catch (error) {
      this.error = request.signal.aborted ? 'Custom run canceled.' : this.sanitize(error);
      throw new Error(this.error);
    } finally {
      this.customRequest = undefined;
      this.busy = false;
      this.publish();
    }
  }

  async runTests(submit: boolean): Promise<void> {
    this.idle();
    const session = this.requiredSession();
    const code = session.code;
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      await this.execute(submit ? 'submit_solution' : 'run_tests', {}, session, code);
    } catch (error) {
      this.error = this.sanitize(error);
      throw new Error(this.error);
    } finally {
      try {
        await this.store.persist();
      } finally {
        this.busy = false;
        this.publish();
      }
    }
  }

  async hint(): Promise<void> {
    this.idle();
    const session = this.requiredSession();
    this.busy = true;
    this.error = null;
    this.publish();
    try {
      const depth = Math.min(3, session.hintDepth + 1);
      const result = (await this.execute('get_hint', { depth }, session, session.code)) as {
        hint: string;
      };
      this.record(session, {
        id: randomUUID(),
        role: 'assistant',
        text: result.hint,
        timestamp: Date.now(),
      });
    } catch (error) {
      this.error = this.sanitize(error);
      throw new Error(this.error);
    } finally {
      try {
        await this.store.persist();
      } finally {
        this.busy = false;
        this.publish();
      }
    }
  }

  private async execute(
    name: string,
    args: Record<string, unknown>,
    session?: PracticeSession,
    code?: string,
    signal?: AbortSignal,
    draftRevision = session && (session.draftRevision ??= randomUUID()),
  ): Promise<unknown> {
    const input = { ...args };
    const runsCode = ['run_tests', 'submit_solution', 'run_custom_case'].includes(name);
    if (runsCode || name === 'get_problem_description' || name === 'get_hint') {
      if (!session) throw new Error('Choose a problem first');
      input.attempt_id = session.attemptId;
    }
    if (runsCode) input.code = code;
    if (name === 'get_hint') {
      input.current_code = code;
      const depth = z
        .number()
        .int()
        .min(1)
        .max(3)
        .parse(input.depth ?? 1);
      if (depth > (session?.hintDepth ?? 0) + 1)
        throw new Error('Use hints progressively, one level at a time');
      input.depth = depth;
    }
    const bundledPython =
      this.connectionSettings.connection === 'local' &&
      this.mcp.hasBundledPython &&
      (session?.language ?? 'python') === 'python';
    if (this.offlineMode && runsCode && !bundledPython)
      throw new Error(
        (session?.language ?? 'python') === 'python'
          ? 'Install the desktop download to use the bundled Python runner offline.'
          : 'Offline grading supports Python. You can edit and save this language offline.',
      );
    const invoke = () => {
      signal?.throwIfAborted();
      return this.mcp.call(name, input, signal);
    };
    const value =
      runsCode &&
      !bundledPython &&
      (this.connectionSettings.connection === 'local' || this.mcp.usesLocalExecution) &&
      this.connectionSettings.managedSandbox
        ? await (this.sandbox
            ? this.sandbox.withExecution(invoke, session?.language)
            : Promise.reject(new Error('The app-managed sandbox is unavailable')))
        : await invoke();
    signal?.throwIfAborted();
    if (session && (name === 'run_tests' || name === 'submit_solution')) {
      const submission =
        name === 'submit_solution'
          ? parseSubmission(value, session.attemptId, session.problem.id)
          : null;
      const result = submission
        ? submission.test_run
        : parseTestReport(value, session.attemptId, session.problem.id);
      if (session.prediction?.answered) {
        const original = session.result?.tests.find(
          (row) => row.index === session.prediction?.index,
        );
        savePredictionRecord(
          (session.predictionHistory ??= []),
          session.prediction,
          session.runId,
          session.testedRevision,
          original,
        );
      }
      const previous = passingRuns(
        session.passingRuns,
        session.result?.all_passed === true && !session.resultStale,
      );
      session.previousRun =
        !result.all_passed && session.result
          ? {
              result: session.result,
              testedCode: session.testedCode,
              testedRevision: session.testedRevision,
            }
          : undefined;
      session.result = result;
      session.testedRevision = draftRevision;
      session.testedCode = code;
      session.runId = randomUUID();
      session.resultStale = session.code !== code || session.draftRevision !== draftRevision;
      if (!session.resultStale) delete session.examplesUpdated;
      if (!session.resultStale && session.result.all_passed) session.passingRuns = previous + 1;
      const step = desktopCoachStep(session);
      if (step.kind !== 'run' && step.comparison && session.prediction && session.testedRevision) {
        const row = session.result.tests.find((row) => row.index === step.comparison?.index);
        if (row)
          savePredictionOutcome(
            (session.predictionHistory ??= []),
            session.prediction,
            session.runId,
            session.testedRevision,
            row,
          );
      }
      if (submission) {
        session.submitted ||= submission.completed;
        // Preserve provider replies. Replace only the two fixed MCP and Supabase defaults.
        const reply = submission.followup_questions;
        if (
          !reply ||
          reply ===
            '1. What is the time and space complexity of your solution, and which input size drives that cost?\n2. What edge case or changed constraint would make you reconsider this approach?' ||
          reply ===
            '1. What are the time and space costs of your solution?\n2. Which changed constraint would change your approach?'
        )
          submission.followup_questions = step.kind === 'passed' ? step.question : null;
        if (submission.followup_questions)
          this.record(session, {
            id: randomUUID(),
            role: 'assistant',
            text: submission.followup_questions,
            timestamp: Date.now(),
          });
      }
      const progress = await this.mcp.call<string>('get_progress', {}, signal);
      signal?.throwIfAborted();
      this.progress = progress;
      this.publish();
      if (submission) return submission;
    }
    if (session && name === 'get_hint')
      session.hintDepth = Math.max(session.hintDepth, input.depth as number);
    return value;
  }

  private requestApproval(tool: string, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    const id = randomUUID();
    return new Promise((resolve) => {
      const settle = (allow: boolean) => {
        if (!this.approvals.delete(id)) return;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        this.emit({ type: 'approval-settled', id });
        resolve(allow);
      };
      const cancel = () => settle(false);
      const timer = setTimeout(cancel, 60_000);
      this.approvals.set(id, settle);
      signal.addEventListener('abort', cancel, { once: true });
      this.emit({
        type: 'approval',
        approval: {
          id,
          tool,
          description:
            'The coach wants to submit the draft you shared in this turn. This runs its tests and marks the attempt completed if they pass.',
        },
      });
    });
  }

  /** Resolve this pending approval. Reject an expired or previously resolved ID without a submission. */
  approve(id: string, allow: boolean): void {
    const pending = this.approvals.get(id);
    if (!pending) throw new Error('Approval has expired');
    pending(allow);
  }

  /**
   * Examine the active draft once. Return no value after the last state write.
   * Reject missing prerequisites, an active operation, or a last write error.
   * Record model and protocol errors in the captured conversation and snapshot.error.
   * A design review creates a checkpoint, including when cancellation follows capture.
   * Keep test results, curated reviews, progress, and completion status separate from AI scores.
   */
  async grade(): Promise<void> {
    this.requireOnline();
    this.idle();
    const settings = this.settings();
    if (settings.provider === 'disabled')
      throw new Error(
        'Select a local Ollama model or your Claude API key in Settings for AI review.',
      );
    if (settings.provider === 'anthropic' && !this.apiKey)
      throw new Error('Add your Claude API key in Settings');
    if (this.connection !== 'connected') throw new Error('Reconnect to the MCP before AI review.');
    const design = this.store.workspace(this.scope).mode === 'design' ? this.designSession() : null;
    const session = design ? null : this.requiredSession();
    if (design?.status === 'completed')
      throw new Error('Start a new design attempt before AI review.');
    const code = session?.code ?? '';
    const codeHash = createHash('sha256').update(code).digest('hex');
    const description = session?.description;
    const attemptId = session?.attemptId;
    const problemId = session?.problem.id;
    let testSummary = design
      ? 'Not applicable to design practice.'
      : 'No test report for this captured code.';
    if (session?.result != null && !session.resultStale) {
      try {
        const report = parseTestReport(session.result, session.attemptId, session.problem.id);
        testSummary = `${report.tests_passed}/${report.tests_total} passed before this review. These are recorded execution results.`;
      } catch {
        testSummary = 'The saved test report is invalid. Run tests again.';
      }
    }
    const record = (item: ChatItem) =>
      design ? this.recordDesign(design, item) : this.record(session ?? undefined, item);
    const controller = new AbortController();
    this.busy = true;
    this.error = null;
    this.agent = controller;
    this.agentId = randomUUID();
    this.publish();
    try {
      const checkpoint = design ? await this.captureDesign(design, 'AI review') : null;
      controller.signal.throwIfAborted();
      const evidence = JSON.stringify(
        design
          ? { brief: design.brief, checkpoint }
          : {
              problemId,
              attemptId,
              description,
              code,
              codeSha256: codeHash,
              recordedTests: testSummary,
            },
      );
      const reference = design
        ? `Checkpoint: ${checkpoint!.id}. Scene SHA-256: ${checkpoint!.scene_digest}.`
        : `Attempt: ${attemptId}. Code SHA-256: ${codeHash}.`;
      record({
        id: randomUUID(),
        role: 'user',
        text: 'Examine my captured work with the practice rubric.',
        timestamp: Date.now(),
      });
      await this.store.persist();
      const model =
        this.modelFactory?.(settings, this.apiKey) ??
        (settings.provider === 'anthropic'
          ? new AnthropicModel(this.apiKey, settings.model)
          : new OllamaModel(settings.ollamaUrl, settings.model));
      const text = await gradeEvidence({
        model,
        modelName: settings.model,
        kind: design ? 'design' : 'coding',
        evidence,
        reference,
        testSummary,
        candidateEvidence: checkpoint
          ? [
              ...Object.values(checkpoint.notes),
              ...checkpoint.diagram.map((element) => element.label),
            ].join('\n')
          : code,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      record({ id: randomUUID(), role: 'assistant', text, timestamp: Date.now() });
    } catch (error) {
      const message = controller.signal.aborted ? 'AI review stopped.' : this.sanitize(error);
      record({ id: randomUUID(), role: 'system', text: message, timestamp: Date.now() });
      if (!controller.signal.aborted) this.error = message;
    } finally {
      this.agent = null;
      this.agentId = null;
      this.publish();
      try {
        await this.store.persist();
      } finally {
        this.busy = false;
        this.publish();
        this.emit({ type: 'agent-done', ...(this.error ? { error: this.error } : {}) });
      }
    }
  }

  async chat(text: string): Promise<void> {
    this.requireOnline();
    this.idle();
    if (!text.trim() || text.length > 8000)
      throw new Error('Message must contain 1-8000 characters');
    const settings = this.settings();
    if (settings.provider === 'disabled')
      throw new Error(
        'Enable a local Ollama model or your own Claude API key in Settings. Curated hints work without either.',
      );
    if (settings.provider === 'anthropic' && !this.apiKey)
      throw new Error('Add your Claude API key in Settings');
    if (this.connection !== 'connected')
      throw new Error('Reconnect to the MCP before starting the coach');
    const design = this.store.workspace(this.scope).mode === 'design' ? this.designSession() : null;
    const session = this.active();
    const code = session?.code;
    const revision = session && (session.draftRevision ??= randomUUID());
    const history = [...(design?.chat ?? session?.chat ?? this.store.workspace(this.scope).chat)];
    const record = (item: ChatItem) =>
      design ? this.recordDesign(design, item) : this.record(session, item);
    this.busy = true;
    this.error = null;
    const controller = new AbortController();
    this.agent = controller;
    this.agentId = randomUUID();
    this.publish();
    let checkpoint: DesignCheckpoint | null = null;
    try {
      if (design) checkpoint = await this.captureDesign(design, 'Coach context');
      record({
        id: randomUUID(),
        role: 'user',
        text: text.trim(),
        timestamp: Date.now(),
      });
      controller.signal.throwIfAborted();
      const context = design
        ? `Pinned system design question:\n${JSON.stringify(design.brief)}\nImmutable checkpoint evidence:\n${JSON.stringify(checkpoint)}\nThis is not a correctness grade. Only refer to this checkpoint, even if the live canvas changes.`
        : session
          ? `Problem: ${session.problem.title}\nAttempt ID: ${session.attemptId}\nDescription:\n${session.description}\nLanguage: ${session.language ?? 'python'}\nSaved editor draft:\n${code}\nHighest hint level used: ${session.hintDepth}/3\nLast tests: ${coachTestEvidence(session)}`
          : 'No selected problem. You may browse the catalog and suggest a problem; the user opens it from the sidebar.';
      const model =
        this.modelFactory?.(settings, this.apiKey) ??
        (settings.provider === 'anthropic'
          ? new AnthropicModel(this.apiKey, settings.model)
          : new OllamaModel(settings.ollamaUrl, settings.model));
      await this.store.persist();
      if (!design && session && text === DISCUSS_FAILED_CASE) {
        const reply = await discussFailedCase(model, context, controller.signal);
        controller.signal.throwIfAborted();
        record({ id: randomUUID(), role: 'assistant', text: reply, timestamp: Date.now() });
        return;
      }
      await runAgent({
        model,
        tools: this.mcp.tools.filter((tool) =>
          design
            ? [
                'get_design_brief',
                'get_design_snapshot',
                'get_design_hint',
                'evaluate_design',
              ].includes(tool.name)
            : [
                'list_problems',
                'get_problem_description',
                'get_hint',
                'run_tests',
                'submit_solution',
                'get_progress',
              ].includes(tool.name),
        ),
        ...(design ? { prompt: DESIGN_COACH_PROMPT } : {}),
        step: design
          ? {
              kind: 'design',
              check: design.brief.title,
              reference: design.brief.scenarios?.[0] ?? 'What should happen if a dependency fails?',
            }
          : session
            ? desktopCoachStep(session)
            : undefined,
        message: text.trim(),
        history,
        context,
        signal: controller.signal,
        emit: record,
        execute: async (name, args, signal) => {
          if (name === 'start_problem') throw new Error('Open problems from the sidebar');
          if (name === 'submit_solution' && !(await this.requestApproval(name, signal)))
            throw new Error('Submission approval is necessary');
          signal.throwIfAborted();
          if (design) return this.executeDesign(name, args, design, checkpoint, signal);
          return this.execute(name, args, session, code, signal, revision);
        },
      });
    } catch (error) {
      const message = controller.signal.aborted ? 'Coach stopped.' : this.sanitize(error);
      if (!controller.signal.aborted) this.error = message;
      // A failed capture never accepted the message. Let the composer restore it.
      if (design && !checkpoint) throw new Error(message);
      record({
        id: randomUUID(),
        role: 'system',
        text: message,
        timestamp: Date.now(),
      });
    } finally {
      this.agent = null;
      this.agentId = null;
      this.publish();
      try {
        await this.store.persist();
      } finally {
        this.busy = false;
        this.publish();
        this.emit({ type: 'agent-done', ...(this.error ? { error: this.error } : {}) });
      }
    }
  }

  /**
   * Abort the chat with this ID. An old ID has no effect on a different chat.
   * Without an ID, abort the active chat for window close. Do not change saved drafts.
   */
  cancelChat(chatId?: string): void {
    if (chatId === undefined || chatId === this.agentId) this.agent?.abort();
  }
  /**
   * Clear the selected conversation only after its state write completes.
   * Reject on a busy service, a missing design session, or a write failure.
   * Queued drafts continue after either result.
   */
  async clearChat(): Promise<void> {
    await this.practiceAction(() =>
      this.withDraftBarrier(async () => {
        const next = structuredClone(this.store.state);
        const workspace = next.workspaces[this.scope];
        let target: { chat: ChatItem[] };
        let staged: { chat: ChatItem[] };
        if (workspace.mode === 'design') {
          const session = this.designSession();
          target = session;
          staged = workspace.designSessions.find((item) => item.id === session.id)!;
        } else {
          const session = this.active();
          target = session ?? this.store.workspace(this.scope);
          staged = session
            ? workspace.sessions.find((item) => item.attemptId === session.attemptId)!
            : workspace;
        }
        staged.chat = [];
        await this.store.persist(next);
        target.chat = [];
      }),
    );
  }
  /**
   * Save drafts and workspace state before the window closes. Reject on a write failure.
   * The caller must prevent new work and wait for active calls. Connections stay open.
   */
  async prepareClose(): Promise<void> {
    this.localCoachDiscovery.abort();
    await this.designs.flush();
    if (this.store.isLoaded) await this.store.persist();
  }
  cancelSandboxSetup(): void {
    this.sandbox?.cancelPending();
  }
  /**
   * Cancel chat and release connections. Save pending data by default.
   * Set save to false only after prepareClose succeeds and further writes are disabled.
   * Reject on a write or cleanup failure.
   */
  async close({ save = true }: { save?: boolean } = {}): Promise<void> {
    this.localCoachDiscovery.abort();
    this.cancelChat();
    this.cancelCustomCase();
    for (const approve of this.approvals.values()) approve(false);
    try {
      if (save) await this.prepareClose();
    } finally {
      try {
        await this.mcp.close();
      } finally {
        await this.sandbox?.close();
      }
    }
  }
}
