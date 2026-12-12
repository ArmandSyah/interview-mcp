import { hasVariants, mixedPractice } from '../../../../shared/coaching/catalog';
import { CustomCase } from './CustomCase';
import { CasePrediction } from './CasePrediction';
import { ProviderChat } from './ProviderChat';
import { WordingReport } from './WordingReport';
import figureIndex from '../../../../problems/figures/index.json';
import { isLanguage, languages, sessionKey, solutionFile } from '../shared/languages';
import { DISCUSS_FAILED_CASE, desktopCoachStep, latestPublicResult } from '../shared/coach';
import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Circle,
  Code2,
  PanelRight,
  FileCode2,
  FolderOpen,
  Lightbulb,
  LoaderCircle,
  MessageSquare,
  Play,
  Search,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Trophy,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Markdown } from './Markdown';
import { OnlineInterview } from './OnlineInterview';
import { SettingsDialog } from './Settings';
import { PracticeQueueDialog } from './PracticeQueue';
import { DraftWriter } from './draft-writer';
import { ActionProvider, cleanError, useActions } from './actions';
import { Modal } from './Modal';
import { matchesQuestionSearch } from './question-search';
import { questionAccess } from './question-access';
import { QuestionCatalog, VariantNote } from './QuestionCatalog';
import { useChatStop } from './chat-stop';
import { ApprovalDialog } from './ApprovalDialog';
import type { Approval, ChatItem, PracticeSession, Snapshot, TestCase } from '../shared/types';
import { IncompleteTestRunError, parseTestReport } from '../shared/test-report';
import type { DesignDraft, DesignLibrary } from '../shared/design';

const CodeEditor = lazy(() =>
  import('./Editor').then(({ CodeEditor }) => ({ default: CodeEditor })),
);
const DesignWorkbench = lazy(() =>
  import('./DesignWorkbench').then(({ DesignWorkbench }) => ({ default: DesignWorkbench })),
);

function updateChat(items: ChatItem[], item: ChatItem): ChatItem[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  return index < 0
    ? [...items, item].slice(-200)
    : items.map((existing, i) => (i === index ? item : existing));
}

export function App() {
  return (
    <ActionProvider>
      <Workbench />
    </ActionProvider>
  );
}

function Workbench() {
  const actions = useActions();
  const { beginClose, cancelClose, freezeDrafts, draftsFrozen } = actions;
  const closePending = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [bootError, setBootError] = useState('');
  const [bootLoading, setBootLoading] = useState(true);
  const loadPending = useRef(false);
  const loadVersion = useRef(0);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('all');
  const [showQuestion, setShowQuestion] = useState(true);
  const [tab, setTab] = useState<'solution' | 'problem'>('solution');
  const [bottomTab, setBottomTab] = useState<'tests' | 'progress' | 'custom'>('tests');
  const [diagnostic, setDiagnostic] = useState<{ line: number; attempt: string } | null>(null);
  const [debugLine, setDebugLine] = useState<number>();
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [settingsOpen, setSettingsOpen] = useState<boolean | 'runner'>(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const queueOpener = useRef<HTMLElement | null>(null);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const message = snapshot ? (messages[snapshot.workspaceId] ?? '') : '';
  function setMessage(value: string | ((previous: string) => string)) {
    const id = snapshot?.workspaceId;
    if (!id) return;
    setMessages((previous) => ({
      ...previous,
      [id]: typeof value === 'function' ? value(previous[id] ?? '') : value,
    }));
  }
  const [designMessages, setDesignMessages] = useState<Record<string, string>>({});
  function setDesignMessage(value: string | ((previous: string) => string)) {
    const id = snapshot?.workspaceId;
    if (!id) return;
    setDesignMessages((previous) => ({
      ...previous,
      [id]: typeof value === 'function' ? value(previous[id] ?? '') : value,
    }));
  }
  const [error, setError] = useState('');
  const [closeError, setCloseError] = useState('');
  const chatStop = useChatStop(snapshot?.chatId ?? null, setError);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [includeVariants, setIncludeVariants] = useState(false);
  const [sidebar, setSidebar] = useState<'problems' | 'files'>('problems');
  const [coachVisible, setCoachVisible] = useState(true);
  const [chatWidth, setChatWidth] = useState(360);
  const [bottomHeight, setBottomHeight] = useState(220);
  const [debugHeight, setDebugHeight] = useState(345);
  const panelHeight = debugLine ? debugHeight : bottomHeight;
  const drafts = useRef(new DraftWriter<string>((id, code) => window.interview.saveCode(id, code)));
  const inputDrafts = useRef(
    new DraftWriter<{ workspaceId: string; attemptId: string; input: string }>(
      (_, { workspaceId, attemptId, input }) =>
        window.interview.saveCustomInput(workspaceId, attemptId, input),
    ),
  );
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const designDrafts = useRef(
    new DraftWriter<DesignDraft>((id, draft) => window.interview.saveDesignDraft(id, draft)),
  );
  const libraryDrafts = useRef(
    new DraftWriter<DesignLibrary>((id, library) =>
      window.interview.saveDesignLibrary(id, library),
    ),
  );
  const designSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [designSaveState, setDesignSaveState] = useState('Saved locally');
  const chatEnd = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef(snapshot);
  const queueFlush = useRef<() => Promise<void>>(async () => {});
  const registerQueueFlush = useCallback((callback: () => Promise<void>) => {
    queueFlush.current = callback;
    return () => {
      queueFlush.current = async () => {};
    };
  }, []);
  // Keep design drafts and their timer when the design view closes or changes its attempt.
  const flushDesign = useCallback(async () => {
    if (designSaveTimer.current) clearTimeout(designSaveTimer.current);
    try {
      do {
        await Promise.all([libraryDrafts.current.flush(), designDrafts.current.flush()]);
      } while (libraryDrafts.current.dirty || designDrafts.current.dirty);
      setDesignSaveState('Saved locally');
    } catch (error) {
      setDesignSaveState('Save failed');
      setError(cleanError(error));
      throw error;
    }
  }, []);
  const saveDesignDraft = useCallback(
    (id: string, draft: DesignDraft) => {
      designDrafts.current.set(id, draft);
      setDesignSaveState('Saving…');
      if (designSaveTimer.current) clearTimeout(designSaveTimer.current);
      designSaveTimer.current = setTimeout(() => {
        void flushDesign().catch(() => {});
      }, 600);
    },
    [flushDesign],
  );
  const saveDesignLibrary = useCallback(
    (workspaceId: string, library: DesignLibrary) => {
      libraryDrafts.current.set(workspaceId, library);
      setDesignSaveState('Saving…');
      if (designSaveTimer.current) clearTimeout(designSaveTimer.current);
      designSaveTimer.current = setTimeout(() => {
        void flushDesign().catch(() => {});
      }, 600);
    },
    [flushDesign],
  );
  snapshotRef.current = snapshot;

  const flush = useCallback(async () => {
    await flushDesign();
    await queueFlush.current();
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (drafts.current.dirty || inputDrafts.current.dirty) setSaveState('saving');
    try {
      do {
        await drafts.current.flush();
        await inputDrafts.current.flush();
      } while (drafts.current.dirty || inputDrafts.current.dirty);
      setSaveState('saved');
    } catch (error) {
      setSaveState('error');
      setError(cleanError(error));
      throw error;
    }
  }, [flushDesign]);

  const loadWorkspace = useCallback(async () => {
    if (loadPending.current) return;
    loadPending.current = true;
    const version = ++loadVersion.current;
    setBootLoading(true);
    setBootError('');
    try {
      const value = await window.interview.snapshot();
      if (version === loadVersion.current) setSnapshot((current) => current ?? value);
    } catch (error) {
      if (version === loadVersion.current) setBootError(cleanError(error));
    } finally {
      if (version === loadVersion.current) {
        loadPending.current = false;
        setBootLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = window.interview.onEvent((event) => {
      if (event.type === 'snapshot') {
        setSnapshot(() => {
          return {
            ...event.snapshot,
            sessions: event.snapshot.sessions.map((session) => {
              const code = drafts.current.get(sessionKey(session));
              return code === undefined
                ? session
                : { ...session, code, resultStale: !!session.result };
            }),
          };
        });
      }
      if (event.type === 'chat')
        setSnapshot((current) =>
          current
            ? {
                ...current,
                welcomeChat: event.problemId
                  ? current.welcomeChat
                  : updateChat(current.welcomeChat, event.item),
                sessions: current.sessions.map((session) =>
                  sessionKey(session) === event.problemId
                    ? { ...session, chat: updateChat(session.chat, event.item) }
                    : session,
                ),
              }
            : current,
        );
      if (event.type === 'approval') setApproval(event.approval);
      if (event.type === 'approval-settled')
        setApproval((current) => (current?.id === event.id ? null : current));
      if (event.type === 'design-chat')
        setSnapshot((current) =>
          current
            ? {
                ...current,
                designSessions: current.designSessions.map((session) =>
                  session.id === event.sessionId
                    ? { ...session, chat: updateChat(session.chat, event.item) }
                    : session,
                ),
              }
            : current,
        );
      if (event.type === 'agent-done') setApproval(null);
      if (event.type === 'flush-before-close') {
        if (closePending.current) return;
        closePending.current = true;
        setCloseError('');
        const settled = beginClose();
        void (async () => {
          let restoreInput = () => {};
          try {
            await window.interview.cancelChat();
            await settled;
            // Keep edits available while an earlier operation or save completes.
            await flush();
            freezeDrafts();
            const elements = [
              document.documentElement,
              ...document.querySelectorAll<HTMLDialogElement>('dialog'),
            ];
            const states = elements.map((element) => element.inert);
            elements.forEach((element) => {
              element.inert = true;
            });
            restoreInput = () =>
              elements.forEach((element, index) => {
                element.inert = states[index];
              });
            // A different draft can change while the first flush waits for a write.
            await flush();
            await window.interview.closeReady(true);
          } catch (error) {
            await window.interview.closeReady(false).catch(() => {});
            restoreInput();
            cancelClose();
            setCloseError(cleanError(error));
          } finally {
            closePending.current = false;
          }
        })();
      }
    });
    void loadWorkspace();
    return () => {
      loadVersion.current++;
      loadPending.current = false;
      unsubscribe();
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (designSaveTimer.current) clearTimeout(designSaveTimer.current);
    };
  }, [flush, loadWorkspace, beginClose, cancelClose, freezeDrafts]);

  const active = snapshot?.sessions.find(
    (session) => sessionKey(session) === snapshot.activeProblemId,
  );
  const file = solutionFile(active?.language);
  const activeLanguage = active?.language ?? 'python';
  const choices = snapshot?.problems.find((problem) => problem.id === active?.problem.id)
    ?.languages ?? [activeLanguage];
  const activeResult = savedTestReport(active);
  const inputKey = snapshot?.workspaceId + '/' + active?.attemptId;
  const reveal = (line: number) => {
    if (!active) return;
    setTab('solution');
    setDiagnostic({ line, attempt: active.attemptId });
  };
  const customInput =
    customInputs[inputKey] ?? active?.customInput ?? active?.customRun?.input ?? '';
  const changeInput = (input: string) => {
    if (!snapshot || !active || draftsFrozen()) return;
    inputDrafts.current.set(inputKey, {
      workspaceId: snapshot.workspaceId,
      attemptId: active.attemptId,
      input,
    });
    setCustomInputs((all) => ({ ...all, [inputKey]: input }));
    scheduleSave();
  };
  const retry = (input: unknown[]) => {
    const text = JSON.stringify(input);
    // Older workspaces stored the previous arguments only on the result.
    if (
      active?.customRun &&
      active.customInput === undefined &&
      customInputs[inputKey] === undefined
    )
      changeInput(active.customRun.input);
    setBottomTab('custom');
    void action(() => window.interview.runCustomCase(text));
  };
  const chat = active?.chat ?? snapshot?.welcomeChat ?? [];
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.at(-1)?.text, chat.length]);

  async function action(operation: () => Promise<unknown>, options?: { pauseDrafts: boolean }) {
    if (snapshotRef.current?.busy) return false;
    try {
      return await actions.run(async () => {
        setError('');
        await flush();
        await operation();
      }, options);
    } catch (error) {
      setError(cleanError(error));
      return false;
    }
  }
  const offline = snapshot?.settings.offlineMode === true;
  const [check, setCheck] = useState(0);
  const [availability, setAvailability] = useState<{
    key: string;
    info: Awaited<ReturnType<typeof window.interview.runnerInfo>>;
  }>();
  const runnerKey =
    active && snapshot?.mode === 'coding' && snapshot.connection === 'connected' && !settingsOpen
      ? JSON.stringify([
          inputKey,
          activeLanguage,
          offline,
          snapshot.settings.connection,
          snapshot.settings.pistonUrl,
          snapshot.settings.managedSandbox,
          check,
        ])
      : undefined;
  useEffect(() => {
    let live = true;
    if (!runnerKey) {
      setAvailability(undefined);
      return;
    }
    void window.interview
      .runnerInfo()
      .then((info) => {
        if (live) setAvailability({ key: runnerKey, info });
      })
      .catch(() => {
        if (live)
          setAvailability({
            key: runnerKey,
            info: {
              run: false,
              submit: false,
              custom: false,
              message: 'Could not check the code runner.',
            },
          });
      });
    return () => {
      live = false;
    };
  }, [runnerKey]);
  const runner = availability && availability.key === runnerKey ? availability.info : undefined;
  const run = () => {
    if (!runner?.run) return;
    void action(async () => {
      setBottomTab('tests');
      await window.interview.runTests(false);
    });
  };
  function edit(code: string) {
    if (draftsFrozen()) return;
    const id = snapshotRef.current?.activeProblemId;
    if (!id) return;
    drafts.current.set(id, code);
    scheduleSave();
    setSnapshot((current) =>
      current
        ? {
            ...current,
            sessions: current.sessions.map((session) =>
              sessionKey(session) === id
                ? { ...session, code, resultStale: !!session.result }
                : session,
            ),
          }
        : current,
    );
  }
  function scheduleSave() {
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void flush().catch(() => {});
    }, 400);
  }
  async function recordPrediction(runId: string, answer?: string) {
    const saved = await action(() => window.interview.recordPrediction(runId, answer));
    if (saved && answer === undefined) {
      setCoachVisible(true);
      requestAnimationFrame(() => document.getElementById('case-prediction')?.focus());
    }
  }

  async function send(event?: React.FormEvent, suggestion?: string) {
    event?.preventDefault();
    const text = suggestion ?? message;
    if (!text.trim() || snapshot?.busy || offline) return;
    await action(async () => {
      if (suggestion === undefined) setMessage((current) => (current === text ? '' : current));
      try {
        await window.interview.chat(text);
      } catch (error) {
        if (suggestion === undefined) setMessage((current) => current || text);
        throw error;
      }
    });
  }
  function resize(event: React.PointerEvent, target: 'chat' | 'bottom') {
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    handle.setPointerCapture(pointerId);
    const initial =
      target === 'chat'
        ? (handle.nextElementSibling?.getBoundingClientRect().width ?? chatWidth)
        : (handle.nextElementSibling?.getBoundingClientRect().height ?? panelHeight);
    const x = event.clientX;
    const y = event.clientY;
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      target === 'chat'
        ? setChatWidth(Math.max(280, Math.min(540, initial + x - next.clientX)))
        : (debugLine ? setDebugHeight : setBottomHeight)(
            Math.max(130, Math.min(450, initial + y - next.clientY)),
          );
    };
    const stop = (next: Event) => {
      if (next instanceof PointerEvent && next.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
      handle.removeEventListener('lostpointercapture', stop);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    handle.addEventListener('lostpointercapture', stop);
  }

  const closeErrorDialog = closeError ? (
    <Modal
      className="approval-modal"
      aria-labelledby="close-error-title"
      onDismiss={() => setCloseError('')}
    >
      <h2 id="close-error-title">Cannot close workspace</h2>
      <p role="alert">{closeError}</p>
      <div>
        <button className="primary" onClick={() => setCloseError('')}>
          Continue practice
        </button>
      </div>
    </Modal>
  ) : null;
  if (!snapshot)
    return (
      <>
        <div className="boot">
          <Code2 size={34} />
          <h1>Interview Workbench</h1>
          {bootError ? (
            <>
              <p role="alert">{bootError}</p>
              <button
                className="primary"
                disabled={bootLoading}
                onClick={() => void loadWorkspace()}
              >
                Retry workspace load
              </button>
            </>
          ) : (
            <>
              <p>Opening your workspace…</p>
              <LoaderCircle className="spin" size={20} />
            </>
          )}
        </div>
        {closeErrorDialog}
      </>
    );
  const connected = snapshot.connection === 'connected';
  const localEngine = offline || snapshot.settings.connection === 'local';
  const busy = actions.busy || snapshot.busy;
  const switchConnection = () =>
    void action(() => window.interview.setOfflineMode(!offline), { pauseDrafts: true });
  const connectionControl = (
    <button className="secondary small" disabled={busy} onClick={switchConnection}>
      {offline ? 'Return to previous connection' : 'Practice offline'}
    </button>
  );
  const startingEngine = snapshot.connection === 'connecting';
  let connectionStatus = 'MCP disconnected';
  if (draftsFrozen() && !actions.closing) connectionStatus = 'Switching connection…';
  else if (offline)
    connectionStatus = startingEngine ? 'Opening offline practice…' : 'Practicing offline';
  else if (startingEngine) connectionStatus = 'Connecting MCP…';
  else if (connected) connectionStatus = `MCP connected · ${snapshot.problems.length} problems`;
  const engineMessage = startingEngine
    ? localEngine
      ? 'Loading questions from the built-in interview server…'
      : 'Connecting to the remote practice server…'
    : localEngine
      ? 'The app could not start the built-in interview server.'
      : 'The remote practice server is unavailable.';
  const filtersApplied = Boolean(query) || difficulty !== 'all';
  const matches = snapshot.problems.filter(
    (problem) =>
      (difficulty === 'all' || problem.difficulty === difficulty) &&
      matchesQuestionSearch(problem, query),
  );
  const filtered = query.trim() ? matches : mixedPractice(matches, (p) => p, includeVariants);
  const problemCount =
    filtersApplied || filtered.length !== snapshot.problems.length
      ? `${filtered.length} of ${snapshot.problems.length}`
      : snapshot.problems.length;
  const suggested = offline ? filtered.filter((problem) => problem.tier !== 'pro') : filtered;
  const firstProblem = suggested.find((problem) => problem.difficulty === 'easy') ?? suggested[0];
  const openCodingProblem = (id: string, view: 'solution' | 'problem') =>
    action(async () => {
      const problem = snapshot.problems.find((q) => q.id === id);
      if (!problem) return;
      const access = questionAccess(snapshot, problem);
      if (access.locked) return;
      if (access.browser) return window.interview.openProQuestion(id);
      await window.interview.startProblem(id);
      setShowQuestion(true);
      setTab(view);
    });
  const openBankQuestion = (kind: 'coding' | 'design', id: string) =>
    void action(async () => {
      if (snapshot.mode !== kind) await window.interview.setMode(kind);
      if (kind === 'design') await window.interview.startDesign(id);
      else {
        await window.interview.startProblem(id);
        setShowQuestion(true);
        setTab('problem');
      }
    });
  const completed = snapshot.sessions.filter((session) => session.submitted).length;
  const currentError = error || snapshot.error;
  const needsLocalRunner =
    currentError?.includes('Code runner unavailable.') &&
    (snapshot.settings.connection === 'local' || currentError.includes('Piston on this device'));
  const openQueue = () => {
    queueOpener.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    void action(async () => setQueueOpen(true));
  };

  const queueDialog = queueOpen ? (
    <PracticeQueueDialog
      snapshot={snapshot}
      beforeAction={flush}
      registerFlush={registerQueueFlush}
      onClose={() => setQueueOpen(false)}
      returnFocus={queueOpener.current}
    />
  ) : null;
  if (snapshot.mode === 'design')
    return (
      <>
        <Suspense fallback={<p role="status">Opening system design…</p>}>
          <DesignWorkbench
            openBankQuestion={openBankQuestion}
            snapshot={{ ...snapshot, error: error || snapshot.error }}
            drafts={designDrafts.current}
            saveDraft={saveDesignDraft}
            libraryDrafts={libraryDrafts.current}
            saveLibrary={saveDesignLibrary}
            flushWorkspace={flush}
            saved={designSaveState}
            message={designMessages[snapshot.workspaceId] ?? ''}
            setMessage={setDesignMessage}
            switchMode={() => void action(() => window.interview.setMode('coding'))}
            openQueue={openQueue}
            connectionControl={connectionControl}
            clearError={() => setError('')}
          />
        </Suspense>
        {queueDialog}
        {closeErrorDialog}
      </>
    );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Code2 size={18} />
          </div>
          <span>
            INTERVIEW<span className="brand-light"> WORKBENCH</span>
          </span>
          <span className="local-badge">LOCAL FIRST</span>
        </div>
        <div className="topbar-center">
          <button className="secondary small" disabled={busy} onClick={openQueue}>
            Practice queue
          </button>
          <button
            className="secondary small"
            disabled={busy}
            onClick={() => void action(() => window.interview.setMode('design'))}
          >
            System design
          </button>
          {snapshot.workspaceId && (
            <OnlineInterview
              openQuestion={openBankQuestion}
              offline={offline}
              context={() => {
                if (!active) return null;
                const code = drafts.current.get(sessionKey(active)) ?? active.code;
                return {
                  kind: 'coding',
                  questionId: active.problem.id,
                  title: active.problem.title,
                  language: activeLanguage,
                  code,
                  localResult: localEngine ? latestPublicResult(active, code) : undefined,
                  revealLine: reveal,
                  rerunCase:
                    localEngine && connected && !busy && runner?.custom
                      ? { target: 'local', start: retry }
                      : undefined,
                };
              }}
            />
          )}
          {connectionControl}
        </div>
        <button
          type="button"
          className="secondary small coach-toggle"
          aria-controls="coding-coach"
          aria-expanded={coachVisible}
          onClick={() => setCoachVisible(!coachVisible)}
        >
          <PanelRight size={14} /> {coachVisible ? 'Hide coach' : 'Show coach'}
        </button>
        <button
          className="icon-button"
          aria-label="Open settings"
          onClick={() => setSettingsOpen(true)}
          disabled={busy}
        >
          <Settings2 size={18} />
        </button>
      </header>
      <div className="workbench" inert={draftsFrozen()}>
        <nav className="activity-bar" aria-label="Workspace views">
          <button
            className={sidebar === 'problems' ? 'selected' : ''}
            aria-label="Problem explorer"
            onClick={() => setSidebar('problems')}
          >
            <BookOpen size={23} />
          </button>
          <button
            className={sidebar === 'files' ? 'selected' : ''}
            aria-label="Files explorer"
            onClick={() => setSidebar('files')}
          >
            <FolderOpen size={23} />
          </button>
          <button aria-label="Show progress" onClick={() => setBottomTab('progress')}>
            <Trophy size={22} />
          </button>
          <div className="activity-spacer" />
          <button aria-label="Settings" onClick={() => setSettingsOpen(true)} disabled={busy}>
            <Settings2 size={22} />
          </button>
        </nav>
        <aside
          className={`sidebar${active && tab === 'solution' && showQuestion ? ' reading-question' : ''}`}
        >
          <div className="question-navigation">
            <button className="secondary" disabled={busy} onClick={() => setCatalogOpen(true)}>
              <BookOpen size={15} /> Browse questions
            </button>
            {active && tab === 'solution' && (
              <button
                className="question-toggle"
                aria-expanded={showQuestion}
                aria-controls="current-question"
                onClick={() => setShowQuestion(!showQuestion)}
              >
                {showQuestion ? 'Hide question' : 'Show question'}
              </button>
            )}
          </div>
          {active && tab === 'solution' && (
            <div id="current-question" className="question-reader" hidden={!showQuestion}>
              <QuestionDocument
                key={`${snapshot.workspaceId}/${active.attemptId}`}
                session={active}
              />
            </div>
          )}
          <div className="section-heading">
            <span>{sidebar === 'problems' ? 'PROBLEM EXPLORER' : 'YOUR WORKSPACE'}</span>
            <span className="count" role="status" aria-atomic="true">
              {sidebar === 'problems' ? problemCount : snapshot.sessions.length}
            </span>
          </div>
          {sidebar === 'problems' ? (
            <>
              <label className="search-field">
                <Search size={14} />
                <input
                  ref={searchInput}
                  aria-label="Search problems"
                  placeholder="Search problems or patterns"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="difficulty-filters">
                {['all', 'easy', 'medium', 'hard'].map((value) => (
                  <button
                    key={value}
                    className={difficulty === value ? 'active' : ''}
                    aria-pressed={difficulty === value}
                    onClick={() => setDifficulty(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              {!query.trim() && hasVariants(matches) && (
                <button
                  className="reset-filters"
                  onClick={() => setIncludeVariants(!includeVariants)}
                >
                  {includeVariants ? 'Hide variants' : 'Show variants'}
                </button>
              )}
              {filtersApplied && (
                <button
                  className="reset-filters"
                  onClick={() => {
                    setQuery('');
                    setDifficulty('all');
                    searchInput.current?.focus();
                  }}
                >
                  Clear filters
                </button>
              )}
              <div className="problem-list">
                {filtered.map((problem) => {
                  const access = questionAccess(snapshot, problem);
                  const attempts = snapshot.sessions.filter(
                    (item) => item.problem.id === problem.id,
                  );
                  const session = attempts.find((item) => item.submitted) ?? attempts[0];
                  const card = (
                    <button
                      aria-current={active?.problem.id === problem.id ? true : undefined}
                      className={`problem-card ${active?.problem.id === problem.id ? 'active' : ''}`}
                      disabled={busy || access.locked}
                      onClick={() => openCodingProblem(problem.id, 'solution')}
                    >
                      <span className="problem-title">{access.label}</span>
                      <span className="problem-details">
                        {[problem.difficulty, problem.pattern_tags[0] || problem.tags[0]]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {session && (
                        <span className="practice-state">
                          {session.submitted ? 'Submitted' : 'In progress'}
                        </span>
                      )}
                    </button>
                  );
                  return (
                    <Fragment key={problem.id}>
                      {card}
                      <VariantNote
                        snapshot={snapshot}
                        id={problem.id}
                        disabled={busy}
                        onSelect={(id) => void openCodingProblem(id, 'solution')}
                      />
                    </Fragment>
                  );
                })}
                {!filtered.length && (
                  <p className="empty-small">
                    {connected
                      ? snapshot.problems.length
                        ? 'No matching problems.'
                        : 'No problems in this catalog.'
                      : engineMessage}
                  </p>
                )}
              </div>
            </>
          ) : (
            <div className="file-tree">
              {snapshot.sessions.map((session) => (
                <div key={session.attemptId}>
                  <button
                    className={`folder-row ${session.attemptId === active?.attemptId ? 'active' : ''}`}
                    disabled={busy}
                    onClick={() =>
                      void action(() => window.interview.activateProblem(sessionKey(session)))
                    }
                  >
                    <ChevronRight size={13} />
                    <FolderOpen size={15} />
                    <span>
                      {session.problem.title}
                      {session.language && session.language !== 'python'
                        ? ` · ${languages[session.language][0]}`
                        : ''}
                    </span>
                  </button>
                  {session.attemptId === active?.attemptId && (
                    <>
                      <button
                        className={`file-row ${tab === 'solution' ? 'active' : ''}`}
                        onClick={() => setTab('solution')}
                      >
                        <FileCode2 size={15} />
                        <span>{file}</span>
                      </button>
                      <button
                        className={`file-row ${tab === 'problem' ? 'active' : ''}`}
                        onClick={() => setTab('problem')}
                      >
                        <BookOpen size={15} />
                        <span>problem.md</span>
                      </button>
                    </>
                  )}
                </div>
              ))}
              {!snapshot.sessions.length && (
                <p className="empty-small">Open a problem to create a practice workspace.</p>
              )}
            </div>
          )}
          <div className="sidebar-bottom">
            <div>
              <Trophy size={15} />
              <span>{completed} completed</span>
              <span className="muted">/ {snapshot.sessions.length} started</span>
            </div>
            <div className="progress-track">
              <div
                style={{
                  width: `${snapshot.sessions.length ? (completed / snapshot.sessions.length) * 100 : 0}%`,
                }}
              />
            </div>
            <span className="tiny">PROGRESS SAVED ON THIS DEVICE</span>
          </div>
        </aside>
        <main className="editor-column">
          <div className="file-tabs">
            {active ? (
              <>
                <button
                  className={tab === 'solution' ? 'active' : ''}
                  onClick={() => setTab('solution')}
                >
                  <FileCode2 size={14} className="python-icon" /> {file}{' '}
                  {saveState !== 'saved' && <Circle size={7} fill="currentColor" />}
                </button>
                <button
                  className={tab === 'problem' ? 'active' : ''}
                  onClick={() => setTab('problem')}
                >
                  <BookOpen size={13} /> problem.md
                </button>
              </>
            ) : (
              <span className="untitled">Welcome to your workbench</span>
            )}
            <div className="tab-spacer" />
            {active?.starterCode && tab === 'solution' && (
              <button
                className="export-button"
                disabled={busy}
                title="Reset code"
                aria-label="Reset code"
                onClick={() => {
                  if (window.confirm('Replace this draft with the starter code?'))
                    edit(active.starterCode!);
                }}
              >
                <RotateCcw size={15} />
              </button>
            )}
            {active && (
              <button
                className="export-button"
                title="Export solution"
                aria-label="Export solution"
                disabled={busy}
                onClick={() => void action(() => window.interview.exportSolution())}
              >
                <ArrowDownToLine size={15} />
              </button>
            )}
          </div>
          {active ? (
            <>
              <div className="editor-toolbar">
                <div className="breadcrumb">
                  <span>practice</span>
                  <ChevronRight size={12} />
                  <span title={active.problem.id}>{active.problem.title}</span>
                  <ChevronRight size={12} />
                  <span>{tab === 'solution' ? file : 'problem.md'}</span>
                </div>
                <div className="toolbar-actions">
                  {choices.length > 1 && (
                    <select
                      aria-label="Solution language"
                      value={activeLanguage}
                      disabled={busy || !connected}
                      onChange={(event) => {
                        const language = event.target.value;
                        if (isLanguage(language))
                          void action(() =>
                            window.interview.startProblem(active.problem.id, language),
                          );
                      }}
                    >
                      {choices.filter(isLanguage).map((lang) => (
                        <option key={lang} value={lang}>
                          {languages[lang][0]}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    className="secondary small"
                    onClick={() => {
                      setCoachVisible(true);
                      void action(() => window.interview.hint());
                    }}
                    disabled={busy || !connected}
                  >
                    <Lightbulb size={13} /> Hint
                  </button>
                  <button
                    className="secondary small"
                    onClick={run}
                    aria-describedby="runner-note"
                    disabled={busy || !connected || !runner?.run}
                  >
                    <Play size={13} /> Run tests
                  </button>
                  <button
                    className="primary small"
                    onClick={() =>
                      void action(async () => {
                        setBottomTab('tests');
                        await window.interview.runTests(true);
                      })
                    }
                    aria-describedby="runner-note"
                    disabled={busy || !connected || !runner?.submit}
                  >
                    <Check size={13} /> Submit
                  </button>
                </div>
              </div>
              <div className="offline-runner-note">
                <span id="runner-note" role="status">
                  {!connected
                    ? 'Reconnect the workspace to run code.'
                    : (runner?.message ?? 'Checking the code runner…')}
                </span>
                {runner?.setup && (
                  <button
                    className="secondary small"
                    disabled={busy}
                    onClick={() => setSettingsOpen('runner')}
                  >
                    Set up code runner
                  </button>
                )}
                {runner && !runner.run && !offline && (
                  <button
                    className="secondary small"
                    disabled={busy}
                    onClick={() => setCheck((value) => value + 1)}
                  >
                    Check again
                  </button>
                )}
              </div>
              <div className="editor-area">
                {tab === 'solution' ? (
                  <Suspense fallback={<p role="status">Opening code editor…</p>}>
                    <CodeEditor
                      id={`${snapshot.workspaceId}/${active.problem.id}`}
                      language={activeLanguage}
                      code={active.code}
                      tests={
                        activeResult &&
                        activeResult !== 'unavailable' &&
                        !active.resultStale &&
                        active.testedCode === active.code &&
                        active.testedRevision === active.draftRevision
                          ? activeResult.tests
                          : undefined
                      }
                      customRun={
                        active.customRun?.revision === active.draftRevision &&
                        active.customRun?.code === active.code
                          ? active.customRun
                          : undefined
                      }
                      diagnostic={diagnostic?.attempt === active.attemptId ? diagnostic : null}
                      debugLine={debugLine}
                      clearDiagnostic={() => setDiagnostic(null)}
                      onChange={edit}
                      onRun={run}
                      onSave={() => void flush().catch(() => {})}
                    />
                  </Suspense>
                ) : (
                  <QuestionDocument session={active} />
                )}
              </div>
            </>
          ) : (
            <div className="welcome">
              <h1>Your next interview practice</h1>
              {connected && firstProblem ? (
                <>
                  <h2 id="suggested-problem">
                    {firstProblem.title}
                    {firstProblem.tier === 'pro' && ' · Pro'}
                  </h2>
                  <p className="brief-meta">
                    {[firstProblem.difficulty, ...firstProblem.pattern_tags].join(' · ')}
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    aria-describedby="suggested-problem"
                    onClick={() => openCodingProblem(firstProblem.id, 'problem')}
                  >
                    Read practice problem
                  </button>
                </>
              ) : connected ? (
                <p>
                  {offline && filtered.length
                    ? 'Pro questions need an internet connection.'
                    : snapshot.problems.length
                      ? 'Use Clear filters in the explorer to see all problems.'
                      : 'The connected catalog has no problems.'}
                </p>
              ) : (
                <>
                  <p role="status">{engineMessage}</p>
                  {!startingEngine && !offline && (
                    <button className="primary" onClick={() => setSettingsOpen(true)}>
                      Open connection settings
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <div
            className="resize-horizontal"
            role="separator"
            aria-label="Resize results panel"
            onPointerDown={(event) => resize(event, 'bottom')}
          />
          <section className="results-panel" style={{ height: panelHeight }}>
            <div className="results-tabs">
              <button
                className={bottomTab === 'tests' ? 'active' : ''}
                onClick={() => setBottomTab('tests')}
              >
                <Terminal size={13} /> TEST RESULTS
                {activeResult && activeResult !== 'unavailable' && (
                  <span className={activeResult.all_passed ? 'result-pill success' : 'result-pill'}>
                    {activeResult.tests_passed}/{activeResult.tests_total}
                  </span>
                )}
              </button>
              {active && (
                <button
                  className={bottomTab === 'custom' ? 'active' : ''}
                  onClick={() => setBottomTab('custom')}
                >
                  CUSTOM INPUT
                </button>
              )}
              <button
                className={bottomTab === 'progress' ? 'active' : ''}
                onClick={() => setBottomTab('progress')}
              >
                <Trophy size={13} /> PROGRESS
              </button>
              {active && bottomTab === 'tests' && (
                <span className="results-shortcut">⌘ / Ctrl + Enter to test</span>
              )}
            </div>
            <div className="results-body">
              {bottomTab === 'progress' ? (
                <Markdown text={snapshot.progress || 'Your attempts will appear here.'} />
              ) : bottomTab === 'custom' && active ? (
                <CustomCase
                  reveal={reveal}
                  key={inputKey}
                  session={active}
                  input={customInput}
                  edit={changeInput}
                  runner={snapshot.customRunner}
                  running={!!snapshot.customRunning}
                  disabled={busy || !connected || !runner?.custom}
                  run={(args) => void action(() => window.interview.runCustomCase(args))}
                  highlight={setDebugLine}
                  debug={(args, show) =>
                    void action(async () => {
                      setTab('solution');
                      const result = await window.interview.runCustomCase(args, true);
                      if (result) show(result);
                    })
                  }
                />
              ) : (
                <TestResults
                  reveal={reveal}
                  retry={runner?.custom && connected ? retry : undefined}
                  key={active?.attemptId}
                  session={active}
                  busy={busy}
                  traceFailure={recordPrediction}
                  discussFailure={
                    connected &&
                    !offline &&
                    (snapshot.settings.provider === 'ollama' ||
                      (snapshot.settings.provider === 'anthropic' && snapshot.settings.hasApiKey))
                      ? () => void send(undefined, DISCUSS_FAILED_CASE)
                      : undefined
                  }
                />
              )}
            </div>
          </section>
        </main>
        <div
          hidden={!coachVisible}
          className="resize-vertical"
          role="separator"
          aria-label="Resize coach panel"
          onPointerDown={(event) => resize(event, 'chat')}
        />
        <aside
          id="coding-coach"
          hidden={!coachVisible}
          className="coach-panel"
          style={{ width: chatWidth }}
        >
          <header className="coach-heading">
            <div>
              <Sparkles size={17} />
              <h2>Interview coach</h2>
            </div>
            {!offline && (
              <button
                type="button"
                className="secondary small"
                title="Examine the captured draft. Scores are model estimates."
                disabled={
                  busy ||
                  !active ||
                  snapshot.connection !== 'connected' ||
                  snapshot.settings.provider === 'disabled'
                }
                onClick={() => void action(() => window.interview.grade())}
              >
                AI review
              </button>
            )}
            <button
              className="icon-button"
              aria-label="Clear conversation"
              disabled={busy}
              onClick={() => void action(() => window.interview.clearChat())}
            >
              <Trash2 size={14} />
            </button>
          </header>
          <div className="coach-mode">
            <span
              className={`status-dot ${offline || snapshot.settings.provider === 'disabled' ? '' : 'online'}`}
            />
            <span>
              {offline
                ? 'BUILT-IN HINTS'
                : snapshot.settings.provider === 'disabled'
                  ? 'CURATED HINTS · NO MODEL CONNECTED'
                  : snapshot.settings.provider === 'ollama'
                    ? 'LOCAL OLLAMA · YOUR MACHINE'
                    : 'CLAUDE · YOUR API KEY'}
            </span>
          </div>
          <div className="chat-history">
            {active && (
              <CasePrediction
                key={active.attemptId + (active.runId ?? '')}
                session={active}
                busy={busy}
                record={recordPrediction}
                attemptedIds={snapshot.sessions.map((item) => item.problem.id)}
                catalog={
                  offline ? snapshot.problems.filter((p) => p.tier !== 'pro') : snapshot.problems
                }
                openRelated={(id) => void openCodingProblem(id, 'problem')}
              />
            )}

            {offline && (
              <div className="coach-welcome">
                <h3>Offline practice</h3>
                <p>
                  Run Python tests on this computer. You can edit other languages here and test them
                  after you reconnect.
                </p>
                <p>
                  Use Hint for a clue from the question author. System design includes diagrams,
                  notes, and review checkpoints.
                </p>
              </div>
            )}
            {!offline && !chat.length && (
              <div className="coach-welcome">
                <h3>
                  {snapshot.settings.provider === 'disabled'
                    ? 'Practice hints'
                    : 'Discuss your draft'}
                </h3>
                {snapshot.settings.provider !== 'disabled' && (
                  <p>
                    Ask about your approach or a failing test. The coach can read your current
                    draft.
                  </p>
                )}
                {snapshot.settings.provider === 'disabled' ? (
                  <>
                    <p>Use Hint in the editor for a clue from the problem author.</p>
                    <button className="suggestion" onClick={() => setSettingsOpen(true)}>
                      Connect a local or API model <ArrowRight size={13} />
                    </button>
                  </>
                ) : (
                  [
                    'Help me reason about an approach',
                    'Give me one small hint',
                    'Review my current draft',
                  ].map((suggestion) => (
                    <button
                      className="suggestion"
                      key={suggestion}
                      onClick={() => void send(undefined, suggestion)}
                      disabled={busy}
                    >
                      {suggestion}
                      <ArrowRight size={13} />
                    </button>
                  ))
                )}
              </div>
            )}
            {!offline && active && (
              <ProviderChat
                questionId={active.attemptId}
                context={{
                  title: active.problem.title,
                  description: active.description,
                  language: languages[active.language ?? 'python'][0],
                  draftLabel: 'Code draft',
                  draftToggle: 'Include my current code',
                  draft: active.code,
                }}
              />
            )}
            {chat.map((item) => (
              <ChatMessage key={item.id} item={item} />
            ))}
            {snapshot.busy && (
              <div className="thinking">
                <LoaderCircle size={13} className="spin" />
                <span>Working with your MCP…</span>
              </div>
            )}
            <div ref={chatEnd} />
          </div>
          {!offline && (
            <div className="chat-composer">
              <div className="context-chip">
                <FileCode2 size={12} />
                <span>
                  {active ? `${file} attached to this turn` : 'Problem catalog available'}
                </span>
                <ShieldCheck size={11} />
              </div>
              <form onSubmit={(event) => void send(event)}>
                <textarea
                  aria-label="Message the coach"
                  placeholder={
                    snapshot.settings.provider === 'disabled'
                      ? 'Connect a model in settings to chat…'
                      : 'What are you thinking?'
                  }
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={8000}
                  disabled={snapshot.settings.provider === 'disabled'}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing &&
                      !event.defaultPrevented
                    ) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <div className="composer-footer">
                  <span>Small hints. Your implementation.</span>
                  {snapshot.chatId ? (
                    <button
                      type="button"
                      className="send-button stop"
                      aria-label="Stop coach"
                      disabled={chatStop.stopping || actions.closing}
                      onClick={() => void chatStop.stop()}
                    >
                      <Square size={13} fill="currentColor" />
                    </button>
                  ) : (
                    <button
                      className="send-button"
                      aria-label="Send message"
                      disabled={
                        busy ||
                        !message.trim() ||
                        snapshot.settings.provider === 'disabled' ||
                        !connected
                      }
                    >
                      <Send size={14} />
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}
        </aside>
      </div>
      {currentError && (
        <div className="error-bar" role="alert">
          <span>{currentError}</span>
          {(!offline || !connected) && (
            <button
              className="secondary small"
              onClick={() =>
                !offline && needsLocalRunner
                  ? setSettingsOpen('runner')
                  : void action(() => window.interview.reconnect())
              }
              disabled={busy}
            >
              {offline
                ? 'Retry local server'
                : needsLocalRunner
                  ? 'Set up code runner'
                  : 'Reconnect'}
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Dismiss error"
            onClick={() => {
              setError('');
              setSnapshot((current) => (current ? { ...current, error: null } : current));
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <footer className="statusbar">
        <div>
          {connected && !offline ? <Wifi size={12} /> : <WifiOff size={12} />}
          <span>{connectionStatus}</span>
        </div>
        <div>
          <span>
            {active
              ? saveState === 'saving'
                ? 'Saving draft…'
                : saveState === 'error'
                  ? 'Save failed'
                  : 'Draft saved'
              : 'Ready'}
          </span>
          <span>{activeLanguage === 'python' ? 'Python 3.12' : languages[activeLanguage][0]}</span>
          <span>UTF-8</span>
          <span>
            <ShieldCheck size={11} /> Local workspace
          </span>
        </div>
      </footer>
      {queueDialog}
      {catalogOpen && (
        <QuestionCatalog
          key={snapshot.workspaceId}
          snapshot={snapshot}
          busy={busy}
          error={currentError || ''}
          onClose={() => setCatalogOpen(false)}
          onSelect={async (id) => {
            if (await openCodingProblem(id, 'solution')) setCatalogOpen(false);
          }}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={snapshot.settings}
          focusRunner={settingsOpen === 'runner'}
          beforeAction={flush}
          onClose={() => setSettingsOpen(false)}
          onSave={async (settings) => {
            await flush();
            await window.interview.updateSettings(settings);
          }}
        />
      )}
      {approval && (
        <ApprovalDialog
          key={approval.id}
          approval={approval}
          closing={actions.closing}
          onResolved={(id) => setApproval((current) => (current?.id === id ? null : current))}
        />
      )}
      {closeErrorDialog}
    </div>
  );
}

export function ChatMessage({ item }: { item: ChatItem }) {
  if (item.role === 'tool')
    return (
      <details className={`tool-activity ${item.status}`} open={item.status === 'running'}>
        <summary>
          {item.status === 'running' ? (
            <LoaderCircle size={12} className="spin" />
          ) : item.status === 'error' ? (
            <X size={12} />
          ) : (
            <Check size={12} />
          )}
          <span>{item.tool}</span>
          <ChevronRight size={11} />
        </summary>
        <pre>{item.text}</pre>
      </details>
    );
  if (item.role === 'system') return <div className="system-message">{item.text}</div>;
  return (
    <div className={`chat-message ${item.role}`}>
      <div className="message-label">
        {item.role === 'assistant' ? (
          <>
            <Sparkles size={12} /> COACH
          </>
        ) : (
          'YOU'
        )}
      </div>
      <Markdown text={item.text} />
    </div>
  );
}

const figureImages = import.meta.glob<string>('../../../../problems/figures/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
});
const questionFigures: Record<string, { caption: string; alt: string }> = figureIndex;

function QuestionDocument({ session }: { session: PracticeSession }) {
  const id = session.problem.id;
  const figure = questionFigures[id];
  const image = figureImages[`../../../../problems/figures/${id}.svg`];
  return (
    <article className="problem-description" tabIndex={0} aria-label={session.problem.title}>
      <div className="description-meta">
        <span className={`difficulty ${session.problem.difficulty}`}>
          {session.problem.difficulty}
        </span>
        {session.problem.tags.map((tag) => (
          <span className="tag" key={tag}>
            {tag}
          </span>
        ))}
      </div>
      {session.examplesUpdated && (
        <p>
          The worked examples have changed. Use <strong>Run tests</strong> to check your saved
          solution against all grading cases.
        </p>
      )}
      <Markdown text={session.description} />
      {figure && image && (
        <figure className="question-figure">
          <img src={image} alt={figure.alt} />
          <figcaption>{figure.caption}</figcaption>
        </figure>
      )}
      <WordingReport id={id} kind="coding" />
    </article>
  );
}

function savedTestReport(session?: PracticeSession, result = session?.result) {
  if (!session || result == null) return null;
  try {
    return parseTestReport(result, session.attemptId, session.problem.id);
  } catch (error) {
    return error instanceof IncompleteTestRunError ? 'unavailable' : null;
  }
}

function TestResults({
  reveal,
  retry,
  session,
  busy,
  discussFailure,
  traceFailure,
}: {
  session?: PracticeSession;
  busy: boolean;
  discussFailure?: () => void;
  traceFailure: (runId: string) => void;
  retry?: (input: unknown[]) => void;
  reveal: (line: number) => void;
}) {
  const [onlyFailed, setOnlyFailed] = useState(false);
  const result = savedTestReport(session);
  if (result === 'unavailable')
    return (
      <p role="status">Piston could not finish the saved test run. Run tests again for a score.</p>
    );
  if (session?.result != null && !result)
    return <p role="alert">Cannot display the saved test report. Run tests again.</p>;
  if (!result)
    return (
      <div className="tests-empty">
        <Terminal size={23} strokeWidth={1.4} />
        <p>{session ? 'No test results yet' : 'Choose a problem to start testing'}</p>
        {session && (
          <span>
            {busy ? 'Working…' : 'Use Run tests to compare your output with the expected values.'}
          </span>
        )}
      </div>
    );
  const previous = session?.previousRun && savedTestReport(session, session.previousRun.result);
  const mixed = result.tests_passed > 0 && result.tests_passed < result.tests_total;
  const visibleCases =
    onlyFailed && mixed ? result.tests.filter((test) => !test.passed) : result.tests;
  return (
    <>
      <div className="test-summary">
        <span className={result.all_passed ? 'success' : 'failed'}>
          {result.all_passed ? <Check size={14} /> : <X size={14} />}
          {result.tests_passed} of {result.tests_total} tests passed
        </span>
        {session?.runId && desktopCoachStep(session).kind === 'offer' && (
          <button
            className="secondary small"
            disabled={busy}
            onClick={() => traceFailure(session.runId!)}
          >
            Trace failed case
          </button>
        )}
        {discussFailure &&
          session?.resultStale === false &&
          result.tests_passed < result.tests_total && (
            <button
              type="button"
              className="secondary small"
              disabled={busy}
              onClick={discussFailure}
            >
              Discuss failed case
            </button>
          )}
        {mixed && (
          <label className="iw-choice">
            <input
              type="checkbox"
              checked={onlyFailed}
              onChange={(event) => setOnlyFailed(event.target.checked)}
            />
            Failed cases only
          </label>
        )}
        {session?.submitted && <span className="completed-badge">Attempt completed</span>}
        {session?.resultStale && (
          <span className="stale-badge">Results are for an older draft</span>
        )}
        {result.execution_source === 'local_report' && (
          <span className="stale-badge">Local report — not server verified</span>
        )}
      </div>
      {session?.testedCode && (
        <details className="test-detail">
          <summary>Code used for this run</summary>
          <pre>{session.testedCode}</pre>
        </details>
      )}
      <TestCases
        visibleCases={visibleCases}
        busy={busy}
        retry={retry}
        reveal={session?.testedCode === session?.code && !session?.resultStale ? reveal : undefined}
      />
      {previous && previous !== 'unavailable' && (
        <details className="test-detail">
          <summary>Previous results</summary>
          {previous.execution_source === 'local_report' && (
            <span className="stale-badge">Local report — not server verified</span>
          )}
          <pre>{session?.previousRun?.testedCode}</pre>
          <TestCases visibleCases={previous.tests} />
        </details>
      )}
    </>
  );
}

function TestCases({
  visibleCases,
  busy,
  retry,
  reveal,
}: {
  visibleCases: TestCase[];
  busy?: boolean;
  retry?: (input: unknown[]) => void;
  reveal?: (line: number) => void;
}) {
  return (
    <div className="test-cases">
      {visibleCases.map((test) => (
        <details
          key={test.index}
          className={`test-case ${test.passed ? 'passed' : 'failed'}`}
          open={!test.passed}
        >
          <summary>
            {test.passed ? <Check size={12} /> : <X size={12} />}
            <span>Case {test.index + 1}</span>
            <span>{test.passed ? 'Passed' : test.error ? 'Error' : 'Wrong answer'}</span>
            <span className="test-time">{test.wall_time_ms} ms</span>
          </summary>
          <div className="test-detail">
            <div>
              <span>Input</span>
              <code>{JSON.stringify(test.input)}</code>
            </div>
            <div>
              <span>Expected</span>
              <code>{JSON.stringify(test.expected)}</code>
            </div>
            <div>
              <span>Actual</span>
              <code>{JSON.stringify(test.actual)}</code>
            </div>
            {test.line && reveal && (
              <button className="secondary small" onClick={() => reveal(test.line!)}>
                Go to line {test.line}
              </button>
            )}
            {retry && (
              <button className="secondary small" disabled={busy} onClick={() => retry(test.input)}>
                Rerun this input
              </button>
            )}
            {test.error && (
              <div>
                <span>Error</span>
                <pre className="test-error">{test.error}</pre>
              </div>
            )}
            {test.user_stdout && (
              <div>
                <span>Output</span>
                <pre>{test.user_stdout}</pre>
              </div>
            )}
            {test.user_stderr && (
              <div>
                <span>Stderr</span>
                <pre className="test-error">{test.user_stderr}</pre>
              </div>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
