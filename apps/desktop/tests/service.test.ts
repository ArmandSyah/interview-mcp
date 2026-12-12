import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QuestionCatalog } from '../src/renderer/QuestionCatalog';
import { writeExport } from '../src/main/export-file';
import { WorkbenchService, type Vault } from '../src/main/service';
import { LocalStore, defaultSettings } from '../src/main/storage';
import type { McpConnection } from '../src/main/mcp';
import type { Model } from '../src/main/providers';
import type { ManagedSandbox } from '../src/main/sandbox';
import type { AppEvent, Approval, Problem, TestRun } from '../src/shared/types';
import { DISCUSS_FAILED_CASE, desktopCoachStep } from '../src/shared/coach';
import { testReport } from './test-report-fixture';
import { reviewJSON } from './grading-fixture';

const problem: Problem = {
  id: '0001-test',
  title: 'Test',
  difficulty: 'easy',
  tags: [],
  pattern_tags: [],
};
const code = '# candidate-owned draft';
const memoryVault: Vault = {
  available: () => false,
  encrypt: () => {
    throw new Error('Not available');
  },
  decrypt: () => {
    throw new Error('Not available');
  },
};
async function fixture(
  model?: Model | (() => Model),
  vault = memoryVault,
  sandbox?: ManagedSandbox,
  onEvent?: (event: AppEvent) => void,
  discoverCoach?: (signal: AbortSignal) => Promise<string | null>,
) {
  const store = new LocalStore(await mkdtemp(join(tmpdir(), 'interview-service-')));
  const events: AppEvent[] = [];
  const call = vi.fn(async (name: string, _args: Record<string, unknown>): Promise<unknown> => {
    if (name === 'list_problems') return [problem];
    if (name === 'get_progress') return 'Progress';
    if (name === 'start_problem')
      return {
        attempt_id: 'owned-attempt',
        mode: 'remote',
        files_to_create: [
          {
            relative_path: `${problem.id}/solution.py`,
            contents: code,
            sha256: createHash('sha256').update(code).digest('hex'),
          },
        ],
      };
    if (name === 'get_problem_description') return 'Fixture contract';
    if (name === 'get_hint') return { hint: 'One small hint' };
    if (name === 'get_practice_review') return { id: _args.item_id };
    if (name === 'submit_solution')
      return {
        completed: true,
        test_run: testReport('owned-attempt', problem.id, true),
        followup_questions: null,
        message: 'Attempt completed',
      };
    if (name === 'run_tests') return testReport('owned-attempt', problem.id);
    throw new Error(`Unexpected fixture call ${name}`);
  });
  const mcp = {
    accountIdentity: null as { userId: string; issuer: string } | null,
    connect: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    call,
    tools: ['get_hint', 'submit_solution'].map((name) => ({
      name,
      inputSchema: { type: 'object' },
    })),
  };
  const service = new WorkbenchService(
    store,
    mcp as unknown as McpConnection,
    vault,
    (event) => {
      events.push(event);
      onEvent?.(event);
    },
    typeof model === 'function' ? model : model ? () => model : undefined,
    sandbox,
  );
  await service.initialize(undefined, discoverCoach);
  return { service, store, mcp, events };
}

it('checks bundled Python in offline mode without contacting Piston or running a draft', async () => {
  const { service, mcp } = await fixture();
  const request = vi.fn();
  try {
    await service.setOfflineMode(true);
    await service.startProblem(problem.id);
    mcp.call.mockClear();
    vi.stubGlobal('fetch', request);
    expect(await service.runnerInfo()).toMatchObject({
      run: false,
      submit: false,
      custom: false,
      message: expect.stringContaining('Install the desktop download'),
    });
    Object.assign(mcp, { hasBundledPython: true });
    expect(await service.runnerInfo()).toMatchObject({
      run: false,
      submit: true,
      custom: false,
      message: expect.stringContaining('Bundled Python'),
    });
    expect(request).not.toHaveBeenCalled();
    expect(mcp.call).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    await service.close();
  }
});

it('distinguishes remote execution from a local run with an account report', async () => {
  const { service, mcp } = await fixture();
  const request = vi.fn(async () => Response.json([{ language: 'python', version: '3.12.0' }]));
  try {
    await service.updateSettings({
      ...defaultSettings,
      connection: 'remote',
      mcpUrl: 'https://fixture.invalid/mcp',
    });
    await service.startProblem(problem.id);
    mcp.call.mockClear();
    vi.stubGlobal('fetch', request);
    expect(await service.runnerInfo()).toMatchObject({
      run: false,
      submit: true,
      custom: false,
      message: expect.stringContaining('Remote server'),
    });
    expect(request).not.toHaveBeenCalled();
    Object.assign(mcp, { usesLocalExecution: true });
    expect(await service.runnerInfo()).toMatchObject({
      run: false,
      submit: true,
      custom: false,
      message: expect.stringMatching(/Local Piston.*account receives the test report/),
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(mcp.call).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    await service.close();
  }
});

it('keeps the interview server connected when only the coach changes', async () => {
  const { service, store, mcp } = await fixture();
  try {
    const current = { ...defaultSettings, provider: 'ollama' as const, model: 'fixture:7b' };
    await service.updateSettings(current);
    expect(mcp.connect).toHaveBeenCalledTimes(1);
    expect(service.snapshot().problems).toEqual([problem]);
    expect(store.state.settings).toEqual(current);

    // An unchanged Save & connect explicitly requests a fresh connection.
    mcp.connect.mockRejectedValueOnce(new Error('Server unavailable'));
    await service.updateSettings(current);
    expect(service.snapshot().connection).toBe('disconnected');
    await service.updateSettings({ ...current, model: 'fixture:3b' });
    expect(mcp.connect).toHaveBeenCalledTimes(3);
    expect(service.snapshot().connection).toBe('connected');
  } finally {
    await service.close();
  }
});

it('opens the library while first-run coach discovery is pending and saves the installed model', async () => {
  const reply = deferred();
  const { service, store, mcp } = await fixture(
    undefined,
    undefined,
    undefined,
    undefined,
    async () => {
      await reply.promise;
      return 'installed:7b';
    },
  );
  expect(service.snapshot().problems).toEqual([problem]);
  expect(service.snapshot().busy).toBe(false);
  expect(service.settings().provider).toBe('disabled');
  reply.resolve();
  await vi.waitFor(() => expect(service.settings().model).toBe('installed:7b'));
  expect(service.settings().provider).toBe('ollama');
  expect(mcp.connect).toHaveBeenCalledTimes(1);
  await service.prepareClose();
  const reopened = new LocalStore(store.root);
  await reopened.load();
  expect(reopened.state.settings).toMatchObject({ provider: 'ollama', model: 'installed:7b' });
});

it('honors an explicit Off choice while first-run detection is pending', async () => {
  const reply = deferred();
  const { service } = await fixture(undefined, undefined, undefined, undefined, async () => {
    await reply.promise;
    return 'installed:7b';
  });
  await service.updateSettings({ ...defaultSettings, provider: 'disabled' });
  reply.resolve();
  await reply.promise;
  expect(service.settings().provider).toBe('disabled');
  expect(service.snapshot().problems).toEqual([problem]);
});

it('provides a built-in hint when first-run discovery finds no model', async () => {
  const { service } = await fixture(undefined, undefined, undefined, undefined, async () => null);
  await service.startProblem(problem.id);
  await service.hint();
  expect(service.settings().provider).toBe('disabled');
  expect(service.snapshot().sessions[0].chat.at(-1)?.text).toBe('One small hint');
});

it.each(['disabled', 'ollama', 'anthropic'] as const)(
  'preserves a saved %s coach without running discovery',
  async (provider) => {
    const { service, store, mcp } = await fixture();
    await service.updateSettings({ ...defaultSettings, provider, model: 'previous-choice' });
    const reopened = new WorkbenchService(
      new LocalStore(store.root),
      mcp as unknown as McpConnection,
      memoryVault,
      () => {},
    );
    const discover = vi.fn(async () => 'other-model');
    await reopened.initialize(undefined, discover);
    expect(discover).not.toHaveBeenCalled();
    expect(reopened.settings()).toMatchObject({ provider, model: 'previous-choice' });
  },
);

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it('libraries stay in their workspace, survive account token rotation, and enter credential-free backups', async () => {
  const { service, mcp } = await fixture();
  const local = service.snapshot().workspaceId;
  const library = [
    {
      id: 'local-service',
      status: 'unpublished' as const,
      created: 1,
      elements: [{ id: 'shape', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 }],
    },
  ];
  try {
    mcp.call.mockClear();
    await service.saveDesignLibrary(local, library);
    const saved = await service.loadDesignLibrary(local);
    expect(mcp.call).not.toHaveBeenCalled();
    mcp.call.mockImplementationOnce(async (name) => {
      expect(name).toBe('export_practice_data');
      return { design_checkpoints: [] };
    });
    const backup = JSON.parse(await service.exportWorkspace());
    expect(backup.designLibrary).toEqual(saved);
    expect(backup).not.toHaveProperty('credentials');
    mcp.accountIdentity = {
      userId: '11111111-1111-4111-8111-111111111111',
      issuer: 'https://fixture.invalid/auth/v1',
    };
    const settings = {
      ...defaultSettings,
      connection: 'remote' as const,
      mcpUrl: 'https://fixture.invalid/mcp',
    };
    await service.updateSettings({ ...settings, mcpKey: 'fixture-alice-old' });
    const alice = service.snapshot().workspaceId;
    expect(alice).not.toBe(local);
    expect(await service.loadDesignLibrary(alice)).toEqual([]);
    await expect(service.loadDesignLibrary(local)).rejects.toThrow('Workspace changed');
    await expect(service.saveDesignLibrary(local, [])).rejects.toThrow('Workspace changed');
    await service.saveDesignLibrary(alice, [{ ...library[0], id: 'alice-service' }]);
    await service.updateSettings({ ...settings, mcpKey: 'fixture-alice-new' });
    expect(service.snapshot().workspaceId).toBe(alice);
    expect((await service.loadDesignLibrary(alice))[0].id).toBe('alice-service');
    await service.updateSettings(defaultSettings);
    expect(await service.loadDesignLibrary(local)).toEqual(saved);
  } finally {
    await service.close();
  }
});

it('a queued library write cannot cross a workspace change', async () => {
  const { service, store } = await fixture();
  const originalScope = service.snapshot().workspaceId;
  const writing = deferred();
  const persist = store.persist.bind(store);
  const held = vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
    await writing.promise;
    await persist(...args);
  });
  const change = service.updateSettings({
    ...defaultSettings,
    connection: 'remote',
    mcpUrl: 'https://fixture.invalid/mcp',
    mcpKey: 'fixture-other-workspace',
  });
  let queued: Promise<string | null> | undefined;
  try {
    await vi.waitFor(() => expect(held).toHaveBeenCalledTimes(1));
    queued = service.saveDesignLibrary(originalScope, []).then(
      () => null,
      (error: Error) => error.message,
    );
    writing.resolve();
    await change;
    expect(await queued).toBe('Workspace changed. Retry the draft save.');
    const currentScope = service.snapshot().workspaceId;
    expect(currentScope).not.toBe(originalScope);
    expect(await service.loadDesignLibrary(currentScope)).toEqual([]);
  } finally {
    writing.resolve();
    await Promise.allSettled([change, queued]);
    await service.close();
  }
});

it('AI review captures code once, permits autosave, and does not execute tools or complete practice', async () => {
  const waiting = deferred();
  const entered = deferred();
  let review: Promise<void> | undefined;
  const complete = vi.fn<Model['complete']>(async () => {
    entered.resolve();
    await waiting.promise;
    return { text: reviewJSON(), calls: [] };
  });
  const { service, store, mcp } = await fixture({ complete });
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    await service.runTests(false);
    const before = service.snapshot();
    mcp.call.mockClear();
    review = service.grade();
    expect(service.snapshot().busy).toBe(true);
    expect(service.snapshot().chatId).toBeTruthy();
    await Promise.race([
      entered.promise,
      review.then(() => {
        throw new Error(`grade() ended before model.complete(): ${service.snapshot().error}`);
      }),
    ]);
    expect(complete).toHaveBeenCalledTimes(1);
    const captured = JSON.parse(complete.mock.calls[0]![1][0]!.text);
    expect(captured.code).toBe(code);
    expect(captured.codeSha256).toBe(createHash('sha256').update(code).digest('hex'));
    expect(complete.mock.calls[0]![2]).toEqual([]);
    await expect(service.grade()).rejects.toThrow();
    await service.saveCode(problem.id, '# More recent candidate draft');
    waiting.resolve();
    await review;
    const after = service.snapshot();
    expect(after.sessions[0]!.code).toBe('# More recent candidate draft');
    expect(after.sessions[0]!.chat.at(-1)!.text).toContain(captured.codeSha256);
    expect(after.sessions[0]!.chat.at(-1)!.text).not.toContain('More recent candidate');
    expect(after.sessions[0]!.result).toEqual(before.sessions[0]!.result);
    expect(after.sessions[0]!.submitted).toBe(before.sessions[0]!.submitted);
    expect(after.sessions[0]!.hintDepth).toBe(before.sessions[0]!.hintDepth);
    expect(after.progress).toBe(before.progress);
    expect(after.busy).toBe(false);
    expect(after.chatId).toBeNull();
    expect(mcp.call).not.toHaveBeenCalled();
    const saved = JSON.parse(await readFile(join(store.root, 'workspace.json'), 'utf8'));
    expect(JSON.stringify(saved)).toContain(captured.codeSha256);
  } finally {
    waiting.resolve();
    await review?.catch(() => {});
    await service.close();
  }
});

it('AI review cancellation rejects a late answer and ignores a stale cancellation ID', async () => {
  const waiting = deferred();
  const entered = deferred();
  let review: Promise<void> | undefined;
  let signal: AbortSignal | undefined;
  const complete = vi.fn<Model['complete']>(async (_system, _messages, _tools, activeSignal) => {
    signal = activeSignal;
    entered.resolve();
    await waiting.promise;
    return { text: reviewJSON(), calls: [] };
  });
  const { service } = await fixture({ complete });
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    review = service.grade();
    await Promise.race([
      entered.promise,
      review.then(() => {
        throw new Error(`grade() ended before model.complete(): ${service.snapshot().error}`);
      }),
    ]);
    expect(complete).toHaveBeenCalledTimes(1);
    service.cancelChat('previous-review-id');
    expect(signal!.aborted).toBe(false);
    service.cancelChat(service.snapshot().chatId!);
    expect(signal!.aborted).toBe(true);
    waiting.resolve();
    await review;
    expect(service.snapshot().sessions[0]!.chat.at(-1)!.text).toBe('AI review stopped.');
    expect(service.snapshot().sessions[0]!.chat.some((item) => item.role === 'assistant')).toBe(
      false,
    );
    expect(service.snapshot().busy).toBe(false);
  } finally {
    waiting.resolve();
    await review?.catch(() => {});
    await service.close();
  }
});

it('AI review rejects missing prerequisites before a model call', async () => {
  const complete = vi.fn<Model['complete']>(async () => ({ text: reviewJSON(), calls: [] }));
  const { service, mcp } = await fixture({ complete });
  try {
    await expect(service.grade()).rejects.toThrow('Select a local Ollama model');
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await expect(service.grade()).rejects.toThrow();
    await service.startProblem(problem.id);
    mcp.connect.mockRejectedValueOnce(new Error('Fixture disconnected'));
    await service.reconnect();
    await expect(service.grade()).rejects.toThrow('Reconnect');
    expect(complete).not.toHaveBeenCalled();
    expect(service.snapshot().busy).toBe(false);
  } finally {
    await service.close();
  }
});

it('a failed review state write prevents inference and releases the lock', async () => {
  const complete = vi.fn<Model['complete']>(async () => ({ text: reviewJSON(), calls: [] }));
  const { service, store } = await fixture({ complete });
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    const persist = vi
      .spyOn(store, 'persist')
      .mockRejectedValueOnce(new Error('Fixture review write failed'));
    await service.grade();
    expect(complete).not.toHaveBeenCalled();
    expect(service.snapshot().error).toContain('Fixture review write failed');
    expect(service.snapshot().busy).toBe(false);
    persist.mockRestore();
    await service.grade();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(service.snapshot().error).toBeNull();
  } finally {
    await service.close();
  }
});

it('a final review write failure rejects without another model call and releases the lock', async () => {
  const complete = vi.fn<Model['complete']>(async () => ({ text: reviewJSON(), calls: [] }));
  const { service, store } = await fixture({ complete });
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    const original = store.persist.bind(store);
    const persist = vi
      .spyOn(store, 'persist')
      .mockImplementationOnce(original)
      .mockRejectedValueOnce(new Error('Fixture final review write failed'));
    await expect(service.grade()).rejects.toThrow('Fixture final review write failed');
    expect(complete).toHaveBeenCalledTimes(1);
    expect(service.snapshot().busy).toBe(false);
    expect(service.snapshot().chatId).toBeNull();
    expect(
      service.snapshot().sessions[0]!.chat.filter((item) => item.role === 'assistant'),
    ).toHaveLength(1);
    expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).not.toContain(
      'AI practice review',
    );
    persist.mockRestore();
  } finally {
    await service.close();
  }
});

it('a new coding attempt write failure keeps the previous workspace and permits retry', async () => {
  const { service, store } = await fixture();
  try {
    await store.persist();
    const before = service.snapshot();
    const previous = await readFile(join(store.root, 'workspace.json'), 'utf8');
    vi.spyOn(store, 'saveCode').mockRejectedValueOnce(new Error('Fixture creation write failure'));
    await expect(service.startProblem(problem.id)).rejects.toThrow(
      'Fixture creation write failure',
    );
    expect(service.snapshot().activeProblemId).toBe(before.activeProblemId);
    expect(service.snapshot().sessions).toEqual(before.sessions);
    expect(service.snapshot().busy).toBe(false);
    expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).toBe(previous);
    await service.startProblem(problem.id);
    expect(service.snapshot().activeProblemId).toBe(problem.id);
    expect(service.snapshot().sessions).toHaveLength(1);
    expect(await readFile(store.path(store.scope(), problem.id), 'utf8')).toBe(code);
  } finally {
    await service.close();
  }
});

it.each([false, true])(
  'new coding attempts preserve earlier and queued drafts after a write failure=%s',
  async (failure) => {
    const { service, store, mcp } = await fixture();
    const second = { ...problem, id: '0002-test', title: 'Second fixture' };
    const originalCall = mcp.call.getMockImplementation()!;
    mcp.call.mockImplementation(async (name, args) => {
      if (name === 'list_problems') return [problem, second];
      if (name === 'start_problem' && args.problem_id === second.id)
        return {
          attempt_id: 'second-attempt',
          mode: 'remote',
          files_to_create: [
            {
              relative_path: `${second.id}/solution.py`,
              contents: '# New starter',
              sha256: createHash('sha256').update('# New starter').digest('hex'),
            },
          ],
        };
      return originalCall(name, args);
    });
    const earlier = deferred();
    const writing = deferred();
    let first: Promise<void> | undefined;
    let next: Promise<void> | undefined;
    let creation: Promise<string | null> | undefined;
    try {
      await service.reconnect();
      await service.startProblem(problem.id);
      const originalSave = store.saveCode.bind(store);
      let oldWrites = 0;
      let newWrites = 0;
      vi.spyOn(store, 'saveCode').mockImplementation(async (...args) => {
        if (args[1].problem.id === second.id) {
          newWrites += 1;
          await writing.promise;
        } else if (++oldWrites === 1) await earlier.promise;
        await originalSave(...args);
      });
      first = service.saveCode(problem.id, '# Edit before creation');
      creation = service.startProblem(second.id).then(
        () => null,
        (error: Error) => error.message,
      );
      await vi.waitFor(() =>
        expect(mcp.call).toHaveBeenCalledWith('get_problem_description', {
          attempt_id: 'second-attempt',
        }),
      );
      expect(newWrites).toBe(0);
      earlier.resolve();
      await first;
      await vi.waitFor(() => expect(newWrites).toBe(1));
      expect(service.snapshot()).toMatchObject({ busy: true, activeProblemId: problem.id });
      expect(service.snapshot().sessions).toHaveLength(1);
      next = service.saveCode(problem.id, '# Edit during creation');
      expect(oldWrites).toBe(1);
      expect(service.snapshot().sessions[0].code).toBe('# Edit before creation');
      if (failure) writing.reject(new Error('Fixture creation write failure'));
      else writing.resolve();
      expect(await creation).toBe(failure ? 'Fixture creation write failure' : null);
      await next;
      const restored = new LocalStore(store.root);
      await restored.load();
      const saved = restored.workspace(store.scope());
      expect(saved.activeProblemId).toBe(failure ? problem.id : second.id);
      expect(saved.sessions).toHaveLength(failure ? 1 : 2);
      expect(saved.sessions[0].code).toBe('# Edit during creation');
      expect(await readFile(store.path(store.scope(), problem.id), 'utf8')).toBe(
        '# Edit during creation',
      );
      expect(service.snapshot().sessions).toEqual(saved.sessions);
      expect(service.snapshot().busy).toBe(false);
    } finally {
      earlier.resolve();
      writing.resolve();
      await Promise.allSettled([first, next, creation]);
      await service.close();
    }
  },
);

it('a progress request failure does not publish or save a new coding attempt', async () => {
  const { service, store, mcp } = await fixture();
  try {
    await store.persist();
    const before = service.snapshot();
    const previous = await readFile(join(store.root, 'workspace.json'), 'utf8');
    const original = mcp.call.getMockImplementation()!;
    mcp.call.mockImplementation(async (name, args) => {
      if (name === 'get_progress') throw new Error('Fixture progress request failure');
      return original(name, args);
    });
    await expect(service.startProblem(problem.id)).rejects.toThrow(
      'Fixture progress request failure',
    );
    expect(service.snapshot()).toMatchObject({
      busy: false,
      activeProblemId: before.activeProblemId,
    });
    expect(service.snapshot().sessions).toEqual(before.sessions);
    expect(service.snapshot().progress).toBe(before.progress);
    expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).toBe(previous);
    await expect(readFile(store.path(store.scope(), problem.id))).rejects.toMatchObject({
      code: 'ENOENT',
    });
    mcp.call.mockImplementation(original);
    await service.startProblem(problem.id);
    expect(service.snapshot().sessions).toHaveLength(1);
  } finally {
    await service.close();
  }
});

for (const submit of [false, true]) {
  it(`keeps saved results and completion after an invalid ${submit ? 'submission' : 'test'} report`, async () => {
    const { service, store, mcp } = await fixture();
    await service.startProblem(problem.id);
    await service.runTests(true);
    const previous = service.snapshot().sessions[0];
    const original = mcp.call.getMockImplementation()!;
    mcp.call.mockImplementation(async (name, args) =>
      name === (submit ? 'submit_solution' : 'run_tests')
        ? { completed: true, test_run: { tests: null }, tests: null }
        : original(name, args),
    );
    await expect(service.runTests(submit)).rejects.toThrow(/Invalid .* report/);
    expect(service.snapshot().sessions[0]).toEqual(previous);
    expect(service.snapshot().busy).toBe(false);
    const reload = new LocalStore(store.root);
    await reload.load();
    expect(reload.workspace(reload.scope()).sessions[0]).toEqual(previous);
    mcp.call.mockImplementation(original);
    await service.runTests(submit);
    expect(service.snapshot().sessions[0].submitted).toBe(true);
    expect(service.snapshot().error).toBeNull();
    await service.close();
  });
}

it.each(['literal', 'structured'])(
  'keeps the guided failure discussion tool-free for a %s tool request',
  async (kind) => {
    const raw = '{"name":"get_hint","arguments":{"depth":1}}';
    const model: Model = {
      complete: vi
        .fn<Model['complete']>()
        .mockResolvedValueOnce(
          kind === 'literal'
            ? { text: raw, calls: [] }
            : { text: '', calls: [{ id: 'call', name: 'get_hint', args: { depth: 1 } }] },
        )
        .mockResolvedValue({ text: 'What have you tried?', calls: [] }),
    };
    const { service, mcp } = await fixture(model);
    try {
      await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
      await service.startProblem(problem.id);
      await service.runTests(false);
      mcp.call.mockClear();
      await service.chat(DISCUSS_FAILED_CASE);
      expect(vi.mocked(model.complete).mock.calls[0][2]).toEqual([]);
      expect(vi.mocked(model.complete).mock.calls[0][1][0].text).toContain('Case 1: wrong answer');
      expect(service.snapshot().sessions[0].chat.at(-1)?.text).toContain('intermediate value');
      expect(mcp.call).not.toHaveBeenCalled();
      await service.chat('Please give me a hint.');
      expect(vi.mocked(model.complete).mock.calls[1][2].map((tool) => tool.name)).toContain(
        'get_hint',
      );
    } finally {
      await service.close();
    }
  },
);

it('grounds a coach turn in one current failing case and excludes stale or foreign evidence', async () => {
  const model: Model = {
    complete: vi.fn(async () => ({ text: 'What did you predict?', calls: [] })),
  };
  const { service, store, mcp } = await fixture(model);
  const ask = async () => {
    await service.chat('Help me reason about the failing case.');
    return vi.mocked(model.complete).mock.lastCall![1].at(-1)!.text;
  };
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    await service.hint();
    const report = testReport('owned-attempt', problem.id);
    report.execution_source = 'local_report';
    report.tests[0] = {
      ...report.tests[0],
      index: 1,
      input: [9],
      expected: 7,
      actual: 3,
      user_stdout: 'private-log',
    };
    report.tests.unshift({
      ...report.tests[0],
      index: 0,
      passed: true,
      input: ['unneeded-passing-case'],
    });
    report.tests_total = 2;
    report.tests_passed = 1;
    const original = mcp.call.getMockImplementation()!;
    mcp.call.mockImplementation(async (name, args) =>
      name === 'run_tests' ? report : original(name, args),
    );
    await service.runTests(false);
    const current = await ask();
    expect(current).toContain('Highest hint level used: 1/3');
    expect(current).toContain('1/2 passed (local report, not server verified)');
    expect(current).toContain('Case 2: wrong answer. {"input":[9],"expected":7,"actual":3}');
    expect(current).not.toMatch(/private-log|unneeded-passing-case/);
    const savedSession = store.workspace(store.scope()).sessions[0];
    const testedRevision = savedSession.testedRevision;
    savedSession.testedRevision = 'foreign-revision';
    expect(await ask()).not.toContain('Case 2:');
    savedSession.testedRevision = testedRevision;

    await service.saveCode(problem.id, '# edited after the run');
    const stale = await ask();
    expect(stale).toContain('# edited after the run');
    expect(stale).toContain('draft match unconfirmed');
    expect(stale).not.toContain('Case 2:');

    const session = store.workspace(store.scope()).sessions[0];
    session.resultStale = false;
    session.result = { ...report, attempt_id: 'another-attempt' };
    const foreign = await ask();
    expect(foreign).toContain('Saved report is invalid');
    expect(foreign).not.toContain('Case 2:');
    await service.updateSettings({
      ...defaultSettings,
      provider: 'ollama',
      connection: 'remote',
      mcpUrl: 'https://example.test/mcp',
      mcpKey: 'other-account',
    });
    const empty = await ask();
    expect(empty).toContain('No selected problem');
    expect(empty).not.toMatch(/edited after the run|owned-attempt|Case 2/);
  } finally {
    await service.close();
  }
});

it('omits oversized case values and keeps runtime errors distinct from wrong answers', async () => {
  const model: Model = {
    complete: vi.fn(async () => ({ text: 'Describe the input.', calls: [] })),
  };
  const { service, store } = await fixture(model);
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    const session = store.workspace(store.scope()).sessions[0];
    const report = testReport(session.attemptId, problem.id);
    report.tests[0].input = ['oversized-value'.repeat(150)];
    report.tests[0].error = 'private error detail';
    session.result = report;
    session.runId = 'current-run';
    session.testedRevision = session.draftRevision = 'current-revision';
    await service.chat('Help');
    const context = vi.mocked(model.complete).mock.lastCall![1].at(-1)!.text;
    expect(context).toContain('Case 1: execution error. Case values omitted for size.');
    expect(context).not.toMatch(/oversized-value|private error detail|"actual"/);
  } finally {
    await service.close();
  }
});

it('an invalid saved report cannot block the coach or leave the service busy', async () => {
  const model: Model = {
    complete: vi.fn(async (_system, _messages, _tools, _signal, delta) => {
      delta('Fixture reply');
      return { text: 'Fixture reply', calls: [] };
    }),
  };
  const { service, store } = await fixture(model);
  await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
  await service.startProblem(problem.id);
  const invalid = { tests_passed: { toString: null, valueOf: null }, tests_total: 3 };
  store.workspace(store.scope()).sessions[0].result = invalid as unknown as TestRun;
  await store.persist();
  await expect(
    service.chat('Use my draft without trusting the saved report.'),
  ).resolves.toBeUndefined();
  expect(service.snapshot()).toMatchObject({ busy: false, chatId: null, error: null });
  expect(service.snapshot().sessions[0].result).toEqual(invalid);
  expect(model.complete).toHaveBeenCalledTimes(1);
  expect(
    vi.mocked(model.complete).mock.calls[0][1].find((item) => item.role === 'user')?.text,
  ).toContain('Saved report is invalid. Run tests again.');
  expect(service.snapshot().sessions[0].chat.at(-1)?.text).toBe('Fixture reply');
  await service.close();
});

it('a coach context error releases the controls and permits a subsequent chat', async () => {
  const model: Model = {
    complete: vi.fn(async () => ({ text: 'Fixture reply', calls: [] })),
  };
  const { service, store } = await fixture(model);
  try {
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    await service.startProblem(problem.id);
    const session = store.workspace(store.scope()).sessions[0];
    const description = session.description;
    session.description = { toString: null, valueOf: null } as unknown as string;
    await expect(service.chat('Read the problem context.')).resolves.toBeUndefined();
    expect(service.snapshot()).toMatchObject({
      busy: false,
      chatId: null,
      error: 'Cannot convert object to primitive value',
    });
    expect(model.complete).not.toHaveBeenCalled();
    expect(service.snapshot().sessions[0].code).toBe(code);
    session.description = description;
    await expect(service.chat('Read the corrected problem context.')).resolves.toBeUndefined();
    expect(model.complete).toHaveBeenCalledTimes(1);
    expect(service.snapshot()).toMatchObject({ busy: false, chatId: null, error: null });
    expect(service.snapshot().sessions[0].chat.at(-1)?.text).toBe('Fixture reply');
  } finally {
    await service.close();
  }
});

it.each(
  ['problem', 'mode'].flatMap((operation) =>
    [false, true].map((failure) => ({ operation, failure })),
  ),
)(
  '$operation selection preserves drafts and keeps its previous value on failure=$failure',
  async ({ operation, failure }) => {
    const { service, store } = await fixture();
    await service.startProblem(problem.id);
    const workspace = store.workspace(store.scope());
    const second = {
      ...structuredClone(workspace.sessions[0]),
      problem: { ...problem, id: '0002-test' },
      attemptId: 'second-attempt',
      code: '# second saved draft',
    };
    workspace.sessions.push(second);
    await store.saveCode(store.scope(), second);
    const earlier = deferred();
    const writing = deferred();
    const originalSave = store.saveCode.bind(store);
    vi.spyOn(store, 'saveCode').mockImplementationOnce(async (...args) => {
      await earlier.promise;
      await originalSave(...args);
    });
    const originalPersist = store.persist.bind(store);
    const persist = vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
      await writing.promise;
      await originalPersist(...args);
    });
    const first = service.saveCode(problem.id, '# edit before selection');
    const change = (
      operation === 'problem'
        ? service.activateProblem(second.problem.id)
        : service.setMode('design')
    ).then(
      () => null,
      (error: Error) => error.message,
    );
    const next = service.saveCode(second.problem.id, '# edit during selection');
    try {
      expect(persist).not.toHaveBeenCalled();
      earlier.resolve();
      await first;
      await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
      expect(service.snapshot()).toMatchObject({
        busy: true,
        mode: 'coding',
        activeProblemId: problem.id,
      });
      expect(service.snapshot().sessions[1].code).toBe('# second saved draft');
      if (failure) writing.reject(new Error('Fixture selection write failure'));
      else writing.resolve();
      expect(await change).toBe(failure ? 'Fixture selection write failure' : null);
      await next;
      const restored = new LocalStore(store.root);
      await restored.load();
      const saved = restored.workspace(store.scope());
      expect(saved.activeProblemId).toBe(
        operation === 'problem' && !failure ? second.problem.id : problem.id,
      );
      expect(saved.mode).toBe(operation === 'mode' && !failure ? 'design' : 'coding');
      expect(saved.sessions.map((item) => item.code)).toEqual([
        '# edit before selection',
        '# edit during selection',
      ]);
      expect(await readFile(store.path(store.scope(), second.problem.id), 'utf8')).toBe(
        '# edit during selection',
      );
    } finally {
      earlier.resolve();
      writing.resolve();
      await Promise.allSettled([first, change, next]);
      await service.close();
    }
  },
);

for (const failure of ['disk-replace', 'disk-remove', 'vault'] as const) {
  it(`settings ${failure} preserves settings, credentials, workspace, and connection`, async () => {
    const vault: Vault = {
      available: () => true,
      encrypt: (value) => Buffer.from(value).toString('base64'),
      decrypt: (value) => Buffer.from(value, 'base64').toString(),
    };
    const { service, store, mcp } = await fixture(undefined, vault);
    try {
      await service.updateSettings({
        ...defaultSettings,
        apiKey: 'fixture-old-api',
        mcpKey: 'fixture-old-mcp',
      });
      await service.startProblem(problem.id);
      const before = service.snapshot();
      const stored = structuredClone(store.state);
      const disk = await readFile(join(store.root, 'workspace.json'), 'utf8');
      const connections = mcp.connect.mock.calls.length;
      if (failure === 'vault') {
        vi.spyOn(vault, 'encrypt')
          .mockImplementationOnce(() => 'fixture-first-encrypted-value')
          .mockImplementationOnce(() => {
            throw new Error('Fixture encryption failure');
          });
      } else
        vi.spyOn(store, 'persist').mockRejectedValueOnce(
          new Error('Fixture settings write failure'),
        );
      const changes =
        failure === 'disk-remove'
          ? { clearApiKey: true, clearMcpKey: true }
          : { apiKey: 'fixture-new-api', mcpKey: 'fixture-new-mcp' };
      await expect(
        service.updateSettings({ ...defaultSettings, provider: 'ollama', ...changes }),
      ).rejects.toThrow(
        failure === 'vault' ? 'Fixture encryption failure' : 'Fixture settings write failure',
      );
      expect(
        service.snapshot(),
        'A rejected settings save must not change the active configuration',
      ).toEqual(before);
      expect(store.state).toEqual(stored);
      expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).toBe(disk);
      expect(mcp.connect).toHaveBeenCalledTimes(connections);
      await service.reconnect();
      expect(mcp.connect).toHaveBeenLastCalledWith(defaultSettings, 'fixture-old-mcp', undefined);
      await service.updateSettings({ ...defaultSettings, provider: 'ollama', ...changes });
      expect(service.settings().provider).toBe('ollama');
      expect(service.settings().hasApiKey).toBe(failure !== 'disk-remove');
      expect(service.settings().hasMcpKey).toBe(failure !== 'disk-remove');
      expect(service.snapshot().sessions).toEqual(before.sessions);
    } finally {
      await service.close();
    }
  });
}

for (const unreadable of ['apiKey', 'mcpKey'] as const) {
  for (const recovery of ['replace', 'remove'] as const) {
    it(`credential recovery ${unreadable}/${recovery} keeps the readable credential after a fresh load`, async () => {
      const vault: Vault = {
        available: () => true,
        encrypt: (value) => Buffer.from('fixture-vault:' + value).toString('base64'),
        decrypt: (value) => {
          const decoded = Buffer.from(value, 'base64').toString();
          if (!decoded.startsWith('fixture-vault:'))
            throw new Error('Fixture credential cannot be read');
          return decoded.slice('fixture-vault:'.length);
        },
      };
      const keys = { apiKey: 'fixture-kept-api', mcpKey: 'fixture-kept-mcp' };
      const settings = {
        ...defaultSettings,
        connection: 'remote' as const,
        mcpUrl: 'https://fixture.invalid/mcp',
      };
      const identity = {
        userId: '11111111-1111-4111-8111-111111111111',
        issuer: 'https://fixture.invalid/auth/v1',
      };
      const seeded = await fixture(undefined, vault);
      seeded.mcp.connect.mockImplementation(async (...args: unknown[]) => {
        const [config, key] = args as [typeof settings, string];
        seeded.mcp.accountIdentity = null;
        if (config.connection === 'remote') {
          if (!key) throw new Error('Add an MCP bearer credential in Settings');
          seeded.mcp.accountIdentity = identity;
        }
      });
      await seeded.service.updateSettings({ ...settings, ...keys });
      await seeded.service.startProblem(problem.id);
      await seeded.service.saveCode(problem.id, '# Keep this account practice.\n');
      const before = seeded.service.snapshot();
      await seeded.service.close();
      const file = join(seeded.store.root, 'workspace.json');
      const corrupted = JSON.parse(await readFile(file, 'utf8'));
      corrupted.credentials[unreadable] = Buffer.from('fixture-unreadable-value').toString(
        'base64',
      );
      await writeFile(file, JSON.stringify(corrupted));

      // A new service must obtain both credentials from the altered file.
      const store = new LocalStore(seeded.store.root);
      const service = new WorkbenchService(
        store,
        seeded.mcp as unknown as McpConnection,
        vault,
        () => {},
      );
      try {
        await service.initialize();
        const failed = service.snapshot();
        expect(failed.error).toBe(
          'Saved credentials could not be unlocked. Re-enter them in Settings.',
        );
        expect(failed.settings.provider).toBe('disabled');
        expect(failed.settings.hasApiKey).toBe(unreadable !== 'apiKey');
        expect(failed.settings.hasMcpKey).toBe(unreadable !== 'mcpKey');
        expect(seeded.mcp.connect).toHaveBeenLastCalledWith(
          settings,
          unreadable === 'mcpKey' ? '' : keys.mcpKey,
          undefined,
        );
        if (unreadable === 'apiKey') {
          expect(failed.connection).toBe('connected');
          expect(failed.workspaceId).toBe(before.workspaceId);
          expect(failed.sessions).toEqual(before.sessions);
        } else {
          expect(failed.connection).toBe('disconnected');
          expect(failed.sessions).toEqual([]);
        }
        const replacement = 'fixture-replacement-' + unreadable;
        const change =
          recovery === 'replace'
            ? { [unreadable]: replacement }
            : unreadable === 'apiKey'
              ? { clearApiKey: true }
              : { clearMcpKey: true };
        await service.updateSettings({ ...settings, ...change });
        const saved = JSON.parse(await readFile(file, 'utf8'));
        const readable = unreadable === 'apiKey' ? 'mcpKey' : 'apiKey';
        // Real OS encryption can produce different ciphertext for the same key.
        expect(vault.decrypt(saved.credentials[readable])).toBe(keys[readable]);
        if (recovery === 'replace')
          expect(vault.decrypt(saved.credentials[unreadable])).toBe(replacement);
        else expect(saved.credentials).not.toHaveProperty(unreadable);
        expect(Object.keys(saved.credentials).sort()).toEqual(
          recovery === 'replace' ? ['apiKey', 'mcpKey'] : [readable],
        );
        for (const [scope, workspace] of Object.entries(corrupted.workspaces))
          expect(saved.workspaces[scope]).toEqual(workspace);
        expect(
          Object.values(saved.workspaces as typeof store.state.workspaces).flatMap(
            (workspace) => workspace.sessions,
          ),
        ).toEqual(before.sessions);
        const recovered = service.snapshot();
        expect(recovered.settings.provider).toBe('disabled');
        expect(recovered.settings.hasApiKey).toBe(
          unreadable !== 'apiKey' || recovery === 'replace',
        );
        expect(recovered.settings.hasMcpKey).toBe(
          unreadable !== 'mcpKey' || recovery === 'replace',
        );
        if (unreadable !== 'mcpKey' || recovery === 'replace') {
          expect(recovered.connection).toBe('connected');
          expect(recovered.workspaceId).toBe(before.workspaceId);
          expect(recovered.sessions).toEqual(before.sessions);
        } else {
          expect(recovered.connection).toBe('disconnected');
          expect(recovered.sessions).toEqual([]);
        }
        for (const key of [...Object.values(keys), replacement, corrupted.credentials[unreadable]])
          expect(JSON.stringify(recovered)).not.toContain(key);
      } finally {
        await service.close();
      }
    });
  }
}

it.each([false, true])(
  'settings order earlier and queued code saves (failure=%s)',
  async (failure) => {
    const { service, store, mcp } = await fixture();
    await service.startProblem(problem.id);
    const earlier = deferred();
    const writing = deferred();
    const originalSave = store.saveCode.bind(store);
    const save = vi.spyOn(store, 'saveCode').mockImplementationOnce(async (...args) => {
      await earlier.promise;
      await originalSave(...args);
    });
    const originalPersist = store.persist.bind(store);
    const persist = vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
      await writing.promise;
      await originalPersist(...args);
    });
    const first = service.saveCode(problem.id, '# before settings');
    const change = service.updateSettings({ ...defaultSettings, provider: 'ollama' }).then(
      () => null,
      (error: Error) => error.message,
    );
    const next = service.saveCode(problem.id, '# during settings');
    try {
      expect(persist).not.toHaveBeenCalled();
      expect(save).toHaveBeenCalledTimes(1);
      earlier.resolve();
      await first;
      await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
      expect(service.settings().provider).toBe('disabled');
      expect(service.snapshot().sessions[0].code).toBe('# before settings');
      expect(mcp.connect).toHaveBeenCalledTimes(1);
      if (failure) writing.reject(new Error('Fixture settings write failure'));
      else writing.resolve();
      expect(await change).toBe(failure ? 'Fixture settings write failure' : null);
      await next;
      const restored = new LocalStore(store.root);
      await restored.load();
      expect(restored.state.settings.provider).toBe(failure ? 'disabled' : 'ollama');
      expect(restored.workspace(store.scope()).sessions[0].code).toBe('# during settings');
      expect(await readFile(store.path(store.scope(), problem.id), 'utf8')).toBe(
        '# during settings',
      );
    } finally {
      earlier.resolve();
      writing.resolve();
      await Promise.allSettled([first, change, next]);
      await service.close();
    }
  },
);

it('an earlier draft failure cancels settings changes and releases a later save', async () => {
  const { service, store, mcp } = await fixture();
  await service.startProblem(problem.id);
  const earlier = deferred();
  vi.spyOn(store, 'saveCode').mockReturnValueOnce(earlier.promise);
  const first = service
    .saveCode(problem.id, '# earlier failure')
    .catch((error: Error) => error.message);
  const change = service
    .updateSettings({ ...defaultSettings, provider: 'ollama' })
    .catch((error: Error) => error.message);
  const next = service.saveCode(problem.id, '# recovered draft');
  earlier.reject(new Error('Earlier draft failed'));
  expect(await first).toBe('Earlier draft failed');
  expect(await change).toBe('Earlier draft failed');
  await next;
  expect(service.settings().provider).toBe('disabled');
  expect(service.snapshot().sessions[0].code).toBe('# recovered draft');
  expect(mcp.connect).toHaveBeenCalledTimes(1);
  await service.close();
});

it.each([false, true])(
  'a queued draft cannot cross an account change (same account=%s)',
  async (sameAccount) => {
    const { service, store, mcp } = await fixture();
    const alice = {
      userId: '11111111-1111-4111-8111-111111111111',
      issuer: 'https://fixture.invalid/auth/v1',
    };
    mcp.accountIdentity = alice;
    const settings = {
      ...defaultSettings,
      connection: 'remote' as const,
      mcpUrl: 'https://fixture.invalid/mcp',
    };
    await service.updateSettings({ ...settings, mcpKey: 'fixture-alice-old' });
    await service.startProblem(problem.id);
    await service.saveCode(problem.id, '# Alice saved draft');
    const aliceScope = store.scope('fixture-alice-old');
    const writing = deferred();
    const original = store.persist.bind(store);
    const persist = vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
      await writing.promise;
      await original(...args);
    });
    mcp.connect.mockImplementationOnce(async () => {
      mcp.accountIdentity = sameAccount
        ? alice
        : { ...alice, userId: '22222222-2222-4222-8222-222222222222' };
    });
    const key = sameAccount ? 'fixture-alice-new' : 'fixture-bob';
    const change = service.updateSettings({ ...settings, mcpKey: key });
    await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    const next = service.saveCode(problem.id, '# Alice queued draft').then(
      () => null,
      (error: Error) => error.message,
    );
    try {
      writing.resolve();
      await change;
      expect(await next).toBe(sameAccount ? null : 'Workspace changed. Retry the draft save.');
      const expected = sameAccount ? '# Alice queued draft' : '# Alice saved draft';
      expect(store.workspace(aliceScope).sessions[0].code).toBe(expected);
      expect(service.snapshot().sessions).toHaveLength(sameAccount ? 1 : 0);
      const restored = new LocalStore(store.root);
      await restored.load();
      expect(restored.workspace(aliceScope).sessions[0].code).toBe(expected);
      expect(await readFile(store.path(aliceScope, problem.id), 'utf8')).toBe(expected);
      expect(restored.scope(key) === aliceScope).toBe(sameAccount);
    } finally {
      writing.resolve();
      await Promise.allSettled([change, next]);
      await service.close();
    }
  },
);

it('an account mapping write failure preserves the stored mappings and closes the new connection', async () => {
  const { service, store, mcp } = await fixture();
  await service.startProblem(problem.id);
  const previous = service.snapshot().sessions;
  mcp.accountIdentity = {
    userId: '11111111-1111-4111-8111-111111111111',
    issuer: 'https://fixture.invalid/auth/v1',
  };
  const original = store.persist.bind(store);
  vi.spyOn(store, 'persist')
    .mockImplementationOnce(original)
    .mockRejectedValueOnce(new Error('Fixture account mapping failure'));
  await service.updateSettings({
    ...defaultSettings,
    connection: 'remote',
    mcpUrl: 'https://fixture.invalid/mcp',
    mcpKey: 'fixture-new-account',
  });
  expect(service.snapshot()).toMatchObject({
    connection: 'disconnected',
    sessions: [],
    problems: [],
    installedPacks: [],
    progress: '',
    error: 'Fixture account mapping failure',
  });
  expect(store.state.accountScopes).toBeUndefined();
  expect(store.state.credentialAccounts).toBeUndefined();
  expect(mcp.close).toHaveBeenCalledTimes(1);
  expect(
    Object.values(store.state.workspaces).some(
      (workspace) => JSON.stringify(workspace.sessions) === JSON.stringify(previous),
    ),
  ).toBe(true);
  await service.reconnect();
  expect(service.snapshot().connection).toBe('connected');
  expect(store.state.accountScopes).toBeDefined();
  const restored = new LocalStore(store.root);
  await restored.load();
  expect(restored.state.accountScopes).toEqual(store.state.accountScopes);
  await service.close();
});

it.each(['disk', 'stop', 'none'])(
  'sandbox disable commits settings before its stop operation (failure=%s)',
  async (failure) => {
    const sandbox = { stop: vi.fn(async () => {}), close: vi.fn(async () => {}) };
    const { service, store, mcp } = await fixture(
      undefined,
      memoryVault,
      sandbox as unknown as ManagedSandbox,
    );
    store.state.settings.managedSandbox = true;
    await store.persist();
    if (failure === 'disk')
      vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('Fixture disk failure'));
    if (failure === 'stop') sandbox.stop.mockRejectedValueOnce(new Error('Fixture stop failure'));
    try {
      const result = await service.updateSettings(defaultSettings).then(
        () => null,
        (error: Error) => error.message,
      );
      expect(result).toBe(
        failure === 'disk'
          ? 'Fixture disk failure'
          : failure === 'stop'
            ? 'Settings saved. Cannot stop the local sandbox: Fixture stop failure'
            : null,
      );
      expect(sandbox.stop).toHaveBeenCalledTimes(failure === 'disk' ? 0 : 1);
      expect(mcp.connect).toHaveBeenCalledTimes(failure === 'disk' ? 1 : 2);
      const restored = new LocalStore(store.root);
      await restored.load();
      expect(restored.state.settings.managedSandbox).toBe(failure === 'disk');
      expect(service.settings().managedSandbox).toBe(failure === 'disk');
    } finally {
      await service.close();
    }
  },
);

for (const owner of ['welcome', 'coding'] as const) {
  it.each([false, true])(
    `${owner} history clear orders code saves and preserves history on failure=%s`,
    async (failure) => {
      const { service, store } = await fixture();
      await service.startProblem(problem.id);
      const workspace = store.workspace(store.scope());
      workspace.chat = [{ id: 'welcome', role: 'user', text: 'Welcome history', timestamp: 1 }];
      workspace.sessions[0].chat = [
        { id: 'coding', role: 'user', text: 'Coding history', timestamp: 2 },
      ];
      if (owner === 'welcome') workspace.activeProblemId = null;
      await store.persist();
      const history = structuredClone(
        owner === 'coding' ? workspace.sessions[0].chat : workspace.chat,
      );
      const earlier = deferred();
      const clearing = deferred();
      const originalSave = store.saveCode.bind(store);
      const save = vi.spyOn(store, 'saveCode').mockImplementationOnce(async (...args) => {
        await earlier.promise;
        await originalSave(...args);
      });
      const originalPersist = store.persist.bind(store);
      const persist = vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
        await clearing.promise;
        await originalPersist(...args);
      });
      const first = service.saveCode(problem.id, '# earlier edit');
      const clear = service.clearChat().then(
        () => null,
        (error: Error) => error.message,
      );
      const next = service.saveCode(problem.id, '# edit during clear');
      try {
        await Promise.resolve();
        expect(persist, 'clearChat must wait for the earlier saveCode call').not.toHaveBeenCalled();
        expect(save, 'The newer save must wait for clearChat').toHaveBeenCalledTimes(1);
        earlier.resolve();
        await first;
        await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
        const pending = service.snapshot();
        expect(
          owner === 'coding' ? pending.sessions[0].chat : pending.welcomeChat,
          'A pending clear must not remove live history',
        ).toEqual(history);
        expect(pending.sessions[0].code).toBe('# earlier edit');
        expect(pending.busy).toBe(true);
        if (failure) clearing.reject(new Error('Fixture history write failure'));
        else clearing.resolve();
        expect(await clear).toBe(failure ? 'Fixture history write failure' : null);
        await next;
        expect(save).toHaveBeenCalledTimes(2);
        const after = service.snapshot();
        expect(owner === 'coding' ? after.sessions[0].chat : after.welcomeChat).toEqual(
          failure ? history : [],
        );
        expect(
          owner === 'coding' ? after.welcomeChat[0].text : after.sessions[0].chat[0].text,
        ).toBe(owner === 'coding' ? 'Welcome history' : 'Coding history');
        expect(after.sessions[0].code).toBe('# edit during clear');
        expect(after.busy).toBe(false);
        const restored = new LocalStore(store.root);
        await restored.load();
        const disk = restored.workspace(store.scope());
        expect(owner === 'coding' ? disk.sessions[0].chat : disk.chat).toEqual(
          failure ? history : [],
        );
        expect(disk.sessions[0].code).toBe('# edit during clear');
        expect(await readFile(store.path(store.scope(), problem.id), 'utf8')).toBe(
          '# edit during clear',
        );
      } finally {
        earlier.resolve();
        clearing.resolve();
        await Promise.allSettled([first, clear, next]);
        await service.close();
      }
    },
  );
}

it('an earlier draft failure cancels history deletion and releases later draft saves', async () => {
  const { service, store } = await fixture();
  await service.startProblem(problem.id);
  await service.hint();
  const history = service.snapshot().sessions[0].chat;
  const earlier = deferred();
  vi.spyOn(store, 'saveCode').mockReturnValueOnce(earlier.promise);
  const first = service
    .saveCode(problem.id, '# failed earlier write')
    .catch((error: Error) => error.message);
  const clear = service.clearChat().catch((error: Error) => error.message);
  const next = service.saveCode(problem.id, '# recovered write');
  earlier.reject(new Error('Earlier draft failed'));
  expect(await first).toBe('Earlier draft failed');
  expect(await clear).toBe('Earlier draft failed');
  await next;
  expect(service.snapshot().sessions[0].chat).toEqual(history);
  expect(service.snapshot().sessions[0].code).toBe('# recovered write');
  await service.clearChat();
  expect(service.snapshot().sessions[0].chat).toEqual([]);
  await service.close();
});

it.each(
  ['history', 'settings'].flatMap((operation) =>
    [false, true].map((failure) => ({ operation, failure })),
  ),
)(
  'a recall draft waits for $operation and retains its result (failure=$failure)',
  async ({ operation, failure }) => {
    const { service, store } = await fixture();
    await service.startProblem(problem.id);
    await service.hint();
    const history = service.snapshot().sessions[0].chat;
    const disk = deferred();
    const original = store.persist.bind(store);
    vi.spyOn(store, 'persist').mockImplementationOnce(async (...args) => {
      await disk.promise;
      await original(...args);
    });
    const clear = (
      operation === 'history'
        ? service.clearChat()
        : service.updateSettings({ ...defaultSettings, provider: 'ollama' })
    ).then(
      () => null,
      (error: Error) => error.message,
    );
    const id = randomUUID();
    const draft = {
      reflection_id: randomUUID(),
      expected_version: 1,
      answer: `Recall during ${operation}`,
      takeaway: '',
      next_action: '',
      self_rating: 'needs_work' as const,
    };
    const save = service.saveReflectionDraft(id, draft);
    try {
      await Promise.resolve();
      expect(store.workspace(store.scope()).reflectionDrafts[id]).toBeUndefined();
      if (failure) disk.reject(new Error('State write failed'));
      else disk.resolve();
      expect(await clear).toBe(failure ? 'State write failed' : null);
      await save;
      const restored = new LocalStore(store.root);
      await restored.load();
      expect(restored.workspace(store.scope()).reflectionDrafts[id]).toEqual(draft);
      expect(restored.workspace(store.scope()).sessions[0].chat).toEqual(
        failure || operation === 'settings' ? history : [],
      );
      expect(restored.state.settings.provider).toBe(
        operation === 'settings' && !failure ? 'ollama' : 'disabled',
      );
    } finally {
      disk.resolve();
      await Promise.allSettled([clear, save]);
      await service.close();
    }
  },
);

it.each(
  (['settings', 'activate', 'mode', 'clear', 'tests', 'hint'] as const).flatMap((operation) =>
    [false, true].map((failure) => ({ operation, failure })),
  ),
)(
  '$operation keeps the service busy until its state write settles (failure: $failure)',
  async ({ operation, failure }) => {
    const { service, store } = await fixture();
    await service.startProblem(problem.id);
    const disk = deferred();
    const persist = vi.spyOn(store, 'persist').mockReturnValueOnce(disk.promise);
    const running =
      operation === 'settings'
        ? service.updateSettings({ ...defaultSettings, provider: 'ollama' })
        : operation === 'activate'
          ? service.activateProblem(problem.id)
          : operation === 'mode'
            ? service.setMode('design')
            : operation === 'clear'
              ? service.clearChat()
              : operation === 'tests'
                ? service.runTests(false)
                : service.hint();
    const settled = running.then(
      () => null,
      (error: Error) => error.message,
    );
    try {
      await vi.waitFor(() => expect(persist).toHaveBeenCalled());
      expect(service.snapshot().busy, `${operation} must retain the lock during persist()`).toBe(
        true,
      );
      await expect(
        service.reconnect(),
        'A connection change must not overlap the state write',
      ).rejects.toThrow('operation is still running');
    } finally {
      if (failure) disk.reject(new Error('Fixture state write failure'));
      else disk.resolve();
      expect(await settled, `${operation} must report its disk result`).toBe(
        failure ? 'Fixture state write failure' : null,
      );
      expect(service.snapshot().busy).toBe(false);
      await service.reconnect();
      await service.close();
    }
  },
);

it('starts with AI off, resumes drafts, and never exposes credentials in snapshots', async () => {
  const { service, store } = await fixture();
  await expect(service.chat('Help')).rejects.toThrow('Enable a local');
  await service.startProblem(problem.id);
  await service.saveCode(problem.id, '# my changed draft');
  await service.startProblem(problem.id);
  expect(service.snapshot().sessions[0].code).toBe('# my changed draft');
  await service.updateSettings({ ...defaultSettings, apiKey: 'fixture-secret-not-a-real-key' });
  expect(service.snapshot().settings.hasApiKey).toBe(true);
  expect(JSON.stringify(service.snapshot())).not.toContain('fixture-secret');
  expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).not.toContain(
    'fixture-secret',
  );
  await service.close();
});

it('an older remote engine can keep practicing without queue support', async () => {
  const { service, mcp } = await fixture();
  try {
    expect(await service.practiceQueue()).toEqual({ supported: false, items: [], sources: [] });
    expect(service.snapshot().connection).toBe('connected');
    expect(mcp.call.mock.calls.some(([name]) => name === 'get_practice_queue')).toBe(false);
    await service.startProblem(problem.id);
    expect(service.snapshot().sessions[0].code).toBe(code);
  } finally {
    await service.close();
  }
});

it('retries the same code after a disk write fails', async () => {
  const { service, store } = await fixture();
  try {
    await service.startProblem(problem.id);
    const save = vi.spyOn(store, 'saveCode');
    save.mockRejectedValueOnce(new Error('Fixture disk failure'));
    const latest = '# draft retained after a failed write';
    await expect(service.saveCode(problem.id, latest)).rejects.toThrow('Fixture disk failure');
    await service.saveCode(problem.id, latest);
    expect(
      save,
      'The retry must write the same draft instead of returning early',
    ).toHaveBeenCalledTimes(2);
    expect(await readFile(store.path(store.scope(), problem.id), 'utf8')).toBe(latest);
    const disk = JSON.parse(await readFile(join(store.root, 'workspace.json'), 'utf8'));
    expect(disk.workspaces[store.scope()].sessions[0].code).toBe(latest);
  } finally {
    await service.close();
  }
});

it('binds agent tools to the selected attempt and captured editor draft', async () => {
  let round = 0;
  const model: Model = {
    complete: async () =>
      ++round === 1
        ? {
            text: '',
            calls: [
              {
                id: 'hint',
                name: 'get_hint',
                args: {
                  attempt_id: 'foreign-attempt',
                  current_code: 'model-generated replacement',
                  depth: 1,
                },
              },
            ],
          }
        : { text: 'Your turn', calls: [] },
  };
  const { service, mcp } = await fixture(model);
  await service.startProblem(problem.id);
  await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
  await service.chat('One hint');
  expect(mcp.call).toHaveBeenCalledWith(
    'get_hint',
    {
      attempt_id: 'owned-attempt',
      current_code: code,
      depth: 1,
    },
    expect.any(AbortSignal),
  );
  expect(service.snapshot().sessions[0].code).toBe(code);
  expect(service.snapshot().sessions[0].hintDepth).toBe(1);
  await service.close();
});

it.each([false, true])('agent submission requires explicit approval (allow=%s)', async (allow) => {
  let round = 0;
  const model: Model = {
    complete: async () =>
      ++round === 1
        ? {
            text: '',
            calls: [
              {
                id: 'submit',
                name: 'submit_solution',
                args: {
                  attempt_id: 'foreign',
                  code: 'not my code',
                },
              },
            ],
          }
        : { text: 'Finished', calls: [] },
  };
  const { service, mcp, events } = await fixture(model);
  await service.startProblem(problem.id);
  await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
  const turn = service.chat('Submit my draft');
  await vi.waitFor(() => expect(events.some((event) => event.type === 'approval')).toBe(true));
  expect(mcp.call.mock.calls.some(([name]) => name === 'submit_solution')).toBe(false);
  const event = events.find((event) => event.type === 'approval');
  if (event?.type !== 'approval') throw new Error('Missing approval');
  await service.saveCode(problem.id, '# newer draft after the approval request');
  service.approve(event.approval.id, allow);
  expect(() => service.approve(event.approval.id, !allow)).toThrow('Approval has expired');
  await turn;
  expect(events.filter((event) => event.type === 'approval-settled')).toEqual([
    { type: 'approval-settled', id: event.approval.id },
  ]);
  expect(service.snapshot().sessions[0].submitted).toBe(allow);
  expect(service.snapshot().sessions[0].code).toBe('# newer draft after the approval request');
  expect(service.snapshot().sessions[0].resultStale).toBe(allow);
  if (allow)
    expect(mcp.call).toHaveBeenCalledWith(
      'submit_solution',
      {
        attempt_id: 'owned-attempt',
        code,
      },
      expect.any(AbortSignal),
    );
  await service.close();
});

it.each([false, true])(
  'replays the first submission result for retries in the same turn (allow=%s)',
  async (allow) => {
    const submit = (id: string) => ({ id, name: 'submit_solution', args: {} });
    const replies: { id?: string; text: string }[] = [];
    let round = 0;
    const model: Model = {
      complete: async (_system, messages) => {
        if (++round === 1) return { text: '', calls: [submit('first'), submit('duplicate')] };
        if (round === 2) return { text: '', calls: [submit('retry')] };
        for (const message of messages)
          if (message.role === 'tool') replies.push({ id: message.callId, text: message.text });
        return { text: 'Your turn.', calls: [] };
      },
    };
    const { service, mcp, events } = await fixture(model, memoryVault, undefined, (event) => {
      if (event.type === 'approval') service.approve(event.approval.id, allow);
    });
    try {
      await service.startProblem(problem.id);
      await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
      await service.chat('Submit this draft.');
      expect(events.filter((event) => event.type === 'approval')).toHaveLength(1);
      expect(mcp.call.mock.calls.filter(([name]) => name === 'submit_solution')).toHaveLength(
        allow ? 1 : 0,
      );
      expect(replies.map(({ id }) => id)).toEqual(['first', 'duplicate', 'retry']);
      expect(JSON.parse(replies[0].text)).toMatchObject(
        allow ? { completed: true } : { error: 'Submission approval is necessary' },
      );
      expect(replies.every(({ text }) => text === replies[0].text)).toBe(true);

      round = 0;
      await service.chat('Submit my draft again.');
      expect(events.filter((event) => event.type === 'approval')).toHaveLength(2);
    } finally {
      await service.close();
    }
  },
);

it.each(['deadline', 'cancellation'] as const)(
  'approval %s resolves once without submission and rejects a late decision',
  async (reason) => {
    let receiveApproval!: (approval: Approval) => void;
    const approvalReceived = new Promise<Approval>((resolve) => {
      receiveApproval = resolve;
    });
    const provider = deferred();
    const nextRound = deferred();
    let round = 0;
    const model: Model = {
      complete: async () => {
        if (++round === 1)
          return { text: '', calls: [{ id: 'submit', name: 'submit_solution', args: {} }] };
        nextRound.resolve();
        await provider.promise;
        return { text: 'Continue with your draft.', calls: [] };
      },
    };
    const { service, mcp, events } = await fixture(model, memoryVault, undefined, (event) => {
      if (event.type === 'approval') receiveApproval(event.approval);
    });
    await service.startProblem(problem.id);
    await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const turn = service.chat('Discuss submission.');
    try {
      const approval = await approvalReceived;
      if (reason === 'deadline') {
        await vi.advanceTimersByTimeAsync(59_999);
        expect(events.some((event) => event.type === 'approval-settled')).toBe(false);
        expect(round).toBe(1);
        await vi.advanceTimersByTimeAsync(1);
        await nextRound.promise;
        expect(
          service.snapshot().busy,
          'Expiry must close approval before the chat completes',
        ).toBe(true);
      } else {
        service.cancelChat();
        await turn;
      }
      expect(events.filter((event) => event.type === 'approval-settled')).toEqual([
        { type: 'approval-settled', id: approval.id },
      ]);
      expect(() => service.approve(approval.id, true)).toThrow('Approval has expired');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(events.filter((event) => event.type === 'approval-settled')).toHaveLength(1);
      expect(mcp.call.mock.calls.some(([name]) => name === 'submit_solution')).toBe(false);
      expect(service.snapshot().sessions[0].submitted).toBe(false);
    } finally {
      vi.useRealTimers();
      provider.resolve();
      service.cancelChat();
      await turn;
      await service.close();
    }
  },
);

it('a failed final close check keeps the service connected and permits a retry', async () => {
  const { service, store, mcp } = await fixture();
  await service.startProblem(problem.id);
  const closeCalls = mcp.close.mock.calls.length;
  const write = vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('Final write failure'));
  await expect(service.prepareClose()).rejects.toThrow('Final write failure');
  expect(mcp.close).toHaveBeenCalledTimes(closeCalls);
  expect(service.snapshot().connection).toBe('connected');
  await service.hint();
  await service.prepareClose();
  const writes = write.mock.calls.length;
  await service.close({ save: false });
  expect(
    write,
    'The close after a successful check must not write the state again',
  ).toHaveBeenCalledTimes(writes);
  expect(mcp.close).toHaveBeenCalledTimes(closeCalls + 1);
});

it('a provider construction failure releases chat state and the service action lock', async () => {
  const { service } = await fixture(() => {
    throw new Error('Provider construction failed');
  });
  await service.startProblem(problem.id);
  await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
  await service.chat('Start the coach.');
  expect(service.snapshot()).toMatchObject({
    busy: false,
    chatId: null,
    error: 'Provider construction failed',
  });
  await service.hint();
  expect(service.snapshot().sessions[0].hintDepth).toBe(1);
  await service.close();
});

it('chat cancellation is unavailable during the final write but the service remains busy', async () => {
  const { service, store, events } = await fixture({
    complete: async () => ({ text: 'Fixture response', calls: [] }),
  });
  await service.startProblem(problem.id);
  await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
  const finalWrite = deferred();
  const persist = store.persist.bind(store);
  let calls = 0;
  vi.spyOn(store, 'persist').mockImplementation(() =>
    ++calls === 2 ? finalWrite.promise.then(() => persist()) : persist(),
  );
  const turn = service.chat('Start the coach.');
  try {
    await vi.waitFor(() => expect(calls).toBe(2));
    expect(service.snapshot()).toMatchObject({ busy: true, chatId: null });
    const last = events.filter((event) => event.type === 'snapshot').at(-1);
    expect(last?.snapshot).toMatchObject({ busy: true, chatId: null });
    service.cancelChat();
    expect(service.snapshot().sessions[0].chat.some((item) => item.text === 'Coach stopped.')).toBe(
      false,
    );
    finalWrite.resolve();
    await turn;
    expect(service.snapshot()).toMatchObject({ busy: false, chatId: null });
  } finally {
    finalWrite.resolve();
    await turn;
    await service.close();
  }
});

it('closing after a failed load preserves the damaged workspace', async () => {
  const { service, store } = await fixture();
  await service.close();
  await writeFile(join(store.root, 'workspace.json'), '{broken');
  const fresh = new WorkbenchService(
    new LocalStore(store.root),
    {
      close: async () => {},
    } as unknown as McpConnection,
    memoryVault,
    () => {},
  );
  await expect(fresh.initialize()).rejects.toThrow('not been overwritten');
  await fresh.close();
  expect(await readFile(join(store.root, 'workspace.json'), 'utf8')).toBe('{broken');
});

it('requires sandbox opt-in, reconnects the engine URL, and wraps only code execution', async () => {
  const ready = { phase: 'ready' as const, managed: true, message: 'Ready' };
  const sandbox = {
    status: vi.fn(() => ready),
    inspect: vi.fn(async () => ready),
    enable: vi.fn(async () => ready),
    stop: vi.fn(async () => ready),
    withExecution: vi.fn(async (operation: () => Promise<unknown>) => operation()),
    close: vi.fn(async () => {}),
  };
  const { service, mcp, store } = await fixture(
    undefined,
    memoryVault,
    sandbox as unknown as ManagedSandbox,
  );
  expect(sandbox.enable).not.toHaveBeenCalled();
  expect(service.settings().managedSandbox).toBe(false);
  await expect(
    service.updateSettings({ ...defaultSettings, managedSandbox: true }),
  ).rejects.toThrow('opt into');
  await service.updateSettings({ ...defaultSettings, pistonUrl: 'http://127.0.0.1:2999' });
  await service.enableSandbox();
  expect(service.settings().pistonUrl).toBe('http://127.0.0.1:2000');
  expect(mcp.connect).toHaveBeenLastCalledWith(
    expect.objectContaining({ pistonUrl: 'http://127.0.0.1:2000', managedSandbox: true }),
    '',
    undefined,
  );
  expect(
    JSON.parse(await readFile(join(store.root, 'workspace.json'), 'utf8')).settings.managedSandbox,
  ).toBe(true);
  await service.startProblem(problem.id);
  await service.hint();
  expect(sandbox.withExecution).not.toHaveBeenCalled();
  await service.runTests(false);
  expect(sandbox.withExecution).toHaveBeenCalledTimes(1);
  expect(mcp.call).toHaveBeenCalledWith(
    'run_tests',
    { attempt_id: 'owned-attempt', code },
    undefined,
  );
  await service.updateSettings({ ...defaultSettings });
  expect(sandbox.stop).toHaveBeenCalledTimes(1);
  await service.runTests(false);
  expect(sandbox.withExecution).toHaveBeenCalledTimes(1);
  await service.close();
  expect(sandbox.close).toHaveBeenCalledTimes(1);
});

it('does not persist sandbox opt-in after failed setup, and closes it even if MCP cleanup fails', async () => {
  const sandbox = {
    enable: vi.fn(async () => {
      throw new Error('Docker is unavailable');
    }),
    close: vi.fn(async () => {}),
  };
  const { service, mcp } = await fixture(
    undefined,
    memoryVault,
    sandbox as unknown as ManagedSandbox,
  );
  await expect(service.enableSandbox()).rejects.toThrow('Docker is unavailable');
  expect(service.settings().managedSandbox).toBe(false);
  expect(service.snapshot().busy).toBe(false);
  mcp.close.mockRejectedValueOnce(new Error('Fixture transport failure'));
  await expect(service.close()).rejects.toThrow('Fixture transport failure');
  expect(sandbox.close).toHaveBeenCalledTimes(1);
});

it('refreshes the saved question on local reconnect and selection without changing the attempt', async () => {
  const { service, store, mcp } = await fixture();
  try {
    await service.startProblem(problem.id);
    await service.saveCode(problem.id, '# my existing answer');
    const session = store.workspace(service.snapshot().workspaceId).sessions[0];
    Object.assign(session, {
      hintDepth: 2,
      submitted: true,
      result: testReport(session.attemptId, problem.id, true),
    });
    await store.persist();
    const original = structuredClone(session);
    mcp.tools.push({ name: 'get_saved_question_display', inputSchema: { type: 'object' } });
    const prior = mcp.call.getMockImplementation()!;
    let fail = false;
    let description = '# Revised question';
    mcp.call.mockImplementation(async (name, args) => {
      if (name !== 'get_saved_question_display') return prior(name, args);
      expect(args).toEqual({ attempt_id: original.attemptId });
      if (fail) throw new Error('Temporary catalog read error');
      return { problem_id: problem.id, title: problem.title, description, examples_changed: true };
    });
    await service.reconnect();
    expect(service.snapshot().sessions[0]).toEqual({
      ...original,
      description,
      examplesUpdated: true,
    });

    fail = true;
    await service.activateProblem(problem.id);
    expect(service.snapshot().connection).toBe('connected');
    expect(service.snapshot().sessions[0]).toEqual({
      ...original,
      description,
      examplesUpdated: true,
    });

    expect(service.snapshot().error).toContain('Showing your saved copy');
    fail = false;
    description = '# Another correction';
    await service.startProblem(problem.id);
    expect(service.snapshot().error).toBeNull();
    expect(service.snapshot().sessions[0]).toEqual({
      ...original,
      description,
      examplesUpdated: true,
    });
    const disk = new LocalStore(store.root);
    await disk.load();
    expect(disk.workspace(service.snapshot().workspaceId).sessions[0]).toEqual(
      service.snapshot().sessions[0],
    );
    expect(mcp.call.mock.calls.filter(([name]) => name === 'start_problem')).toHaveLength(1);
  } finally {
    await service.close();
  }
});

it('opens only saved Pro attempts offline after a tier change and exports the original grade', async () => {
  const { service, store, mcp } = await fixture();
  await service.startProblem(problem.id);
  await service.saveCode(problem.id, '# My saved solution');
  await service.hint();
  await service.runTests(true);
  await service.saveCode(problem.id, '# A later edit');
  const original = service.snapshot().sessions[0];
  expect(original).toMatchObject({
    chat: expect.arrayContaining([expect.objectContaining({ text: 'One small hint' })]),
    result: { all_passed: true },
    submitted: true,
    resultStale: true,
    testedCode: '# My saved solution',
  });
  await service.close();

  // The new installer lists these questions but has no new local copies.
  vi.stubGlobal('__PRO_QUESTIONS__', {
    coding: [
      { ...problem, tier: 'pro' },
      { ...problem, id: 'other', title: 'Other', tier: 'pro' },
    ],
    design: [],
  });
  const reopened = new WorkbenchService(
    new LocalStore(store.root),
    mcp as unknown as McpConnection,
    memoryVault,
    () => {},
  );
  try {
    mcp.call.mockClear().mockImplementationOnce(async () => []);
    await reopened.initialize(undefined, undefined, true);
    const snapshot = reopened.snapshot();
    expect(snapshot.settings.offlineMode).toBe(true);
    const html = renderToStaticMarkup(
      createElement(QuestionCatalog, {
        snapshot,
        busy: false,
        error: '',
        onClose: vi.fn(),
        onSelect: vi.fn(),
      }),
    );
    expect(html).toContain('<button>Test · Pro · Saved copy</button>');
    expect(html).toContain('<button disabled="">Other · Pro</button>');
    await reopened.startProblem(problem.id);
    expect(reopened.snapshot().sessions).toEqual([original]);
    await expect(reopened.startProblem('other')).rejects.toThrow('not in the connected catalog');
    await expect(reopened.startProblem(problem.id, 'rust')).rejects.toThrow(
      'not in the connected catalog',
    );
    mcp.call.mockImplementationOnce(async () => ({ design_checkpoints: [] }));
    const backup = JSON.parse(await reopened.exportWorkspace());
    expect(backup.workspace.sessions).toEqual([original]);
    const path = join(store.root, 'export.py');
    await writeExport(path, reopened.snapshot().sessions[0].code);
    expect(await readFile(path, 'utf8')).toBe('# A later edit');
    expect(mcp.call.mock.calls.map(([name]) => name)).toEqual([
      'list_problems',
      'get_progress',
      'export_practice_data',
    ]);
  } finally {
    vi.unstubAllGlobals();
    await reopened.close();
  }
});

it('keeps remote credentials and drafts separate during offline practice and restart', async () => {
  const vault: Vault = {
    available: () => true,
    encrypt: (value) => 'encrypted-' + value,
    decrypt: (value) => value.slice('encrypted-'.length),
  };
  const { service, store, mcp } = await fixture(undefined, vault);
  const localId = service.snapshot().workspaceId;
  await service.startProblem(problem.id);
  await service.saveCode(problem.id, '# saved locally');
  await service.updateSettings({
    ...defaultSettings,
    connection: 'remote',
    mcpUrl: 'https://example.test/mcp',
    provider: 'anthropic',
    model: 'saved-model',
    apiKey: 'saved-api',
    mcpKey: 'saved-mcp',
  });
  const remoteId = service.snapshot().workspaceId;
  expect(remoteId).not.toBe(localId);
  await service.startProblem(problem.id);
  await service.saveCode(problem.id, '# saved remotely scoped draft');
  const savedSettings = structuredClone(store.state.settings);
  const credentials = structuredClone(store.state.credentials);
  await service.setOfflineMode(true);
  expect(mcp.connect).toHaveBeenLastCalledWith(defaultSettings, '', undefined);
  expect(service.snapshot()).toMatchObject({
    workspaceId: localId,
    settings: { offlineMode: true, provider: 'disabled', hasMcpKey: false, hasApiKey: false },
    sessions: [{ code: '# saved locally' }],
  });
  await expect(service.chat('hello')).rejects.toThrow('previous connection');
  await expect(service.grade()).rejects.toThrow('previous connection');
  await expect(service.enableSandbox()).rejects.toThrow('previous connection');
  await expect(service.updateSettings(defaultSettings)).rejects.toThrow('previous connection');
  await expect(service.runTests(true)).rejects.toThrow('bundled Python');
  expect(mcp.call.mock.calls.filter(([name]) => name === 'submit_solution')).toHaveLength(0);
  await service.hint();
  await service.saveCode(problem.id, '# updated offline');
  await service.close();
  const reloaded = new LocalStore(store.root);
  const reopened = new WorkbenchService(reloaded, mcp as unknown as McpConnection, vault, () => {});
  const discover = vi.fn(async () => 'unused');
  mcp.connect.mockClear();
  await reopened.initialize(undefined, discover);
  expect(discover).not.toHaveBeenCalled();
  expect(mcp.connect).toHaveBeenCalledExactlyOnceWith(defaultSettings, '', undefined);
  expect(reloaded.state.credentials).toEqual(credentials);
  expect(reloaded.state.settings).toEqual(savedSettings);
  expect(reopened.snapshot().sessions[0]).toMatchObject({
    code: '# updated offline',
    hintDepth: 1,
  });
  await reopened.setOfflineMode(false);
  expect(mcp.connect).toHaveBeenLastCalledWith(savedSettings, 'saved-mcp', undefined);
  expect(reopened.snapshot()).toMatchObject({
    workspaceId: remoteId,
    sessions: [{ code: '# saved remotely scoped draft' }],
    settings: { offlineMode: false, provider: 'anthropic', hasApiKey: true },
  });
  await reopened.close();

  // The network went away while the app was closed with the remote account selected.
  mcp.connect.mockClear();
  const disconnected = new WorkbenchService(
    new LocalStore(store.root),
    mcp as unknown as McpConnection,
    vault,
    () => {},
  );
  await disconnected.initialize(undefined, discover, true);
  expect(mcp.connect).toHaveBeenCalledExactlyOnceWith(defaultSettings, '', undefined);
  expect(disconnected.snapshot().workspaceId).toBe(localId);
  expect(disconnected.snapshot().sessions[0].code).toBe('# updated offline');
  await disconnected.close();
});

it('starts offline on a new device without discovering a model', async () => {
  const { mcp } = await fixture();
  const store = new LocalStore(await mkdtemp(join(tmpdir(), 'interview-new-offline-')));
  const service = new WorkbenchService(
    store,
    mcp as unknown as McpConnection,
    memoryVault,
    () => {},
  );
  const discover = vi.fn(async () => 'unused');
  await service.initialize(undefined, discover, true);
  expect(service.snapshot()).toMatchObject({
    connection: 'connected',
    settings: { offlineMode: true },
  });
  expect(discover).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(join(store.root, 'workspace.json'), 'utf8')).offlineMode).toBe(
    true,
  );
  await service.close();
});

it('keeps the active connection when it cannot save the offline choice', async () => {
  const { service, store, mcp } = await fixture();
  vi.spyOn(store, 'persist').mockRejectedValueOnce(new Error('Disk full'));
  await expect(service.setOfflineMode(true)).rejects.toThrow('Disk full');
  expect(service.snapshot()).toMatchObject({
    connection: 'connected',
    settings: { offlineMode: false },
  });
  expect(mcp.connect).toHaveBeenCalledTimes(1);
  await service.close();
});

it('compares a reordered case after a rerun and restores its original prediction history', async () => {
  const { service, store, mcp } = await fixture();
  try {
    await service.startProblem(problem.id);
    await service.runTests(false);
    const run = service.snapshot().sessions[0].runId!;
    const text = 'The second value is missing.';
    await service.recordPrediction(run);
    await service.recordPrediction(run, text);
    const report = testReport('owned-attempt', problem.id, true);
    const original = report.tests[0];
    const rerun = async (tests: typeof report.tests) => {
      mcp.call.mockResolvedValueOnce({
        ...report,
        tests,
        tests_total: tests.length,
        tests_passed: tests.filter((row) => row.passed).length,
        all_passed: tests.every((row) => row.passed),
      });
      await service.runTests(false);
      return service.snapshot().sessions[0];
    };
    for (const change of [{ input: [3] }, { expected: 3 }]) {
      const changed = await rerun([{ ...original, ...change, actual: 0, passed: false }]);
      const step = desktopCoachStep(changed);
      expect(step.kind).toBe('offer');
      expect(step).not.toHaveProperty('comparison');
      expect(changed.predictionHistory?.[0].outcomes).toEqual([]);
    }
    const moved = await rerun([
      { ...original, input: [3], expected: 3, actual: 0, passed: false },
      { ...original, index: 1 },
    ]);
    const comparison = { index: 1, passed: true, text };
    expect(desktopCoachStep(moved)).toMatchObject({ kind: 'offer', index: 0, comparison });
    const reopened = new LocalStore(store.root);
    await reopened.load();
    const saved = reopened.workspace(reopened.scope()).sessions[0];
    expect(saved.predictionHistory).toMatchObject([
      { index: 0, text, outcomes: [{ runId: moved.runId, actual: '2', passed: true }] },
    ]);
    delete saved.prediction!.caseKey;
    expect(desktopCoachStep(saved)).toMatchObject({ comparison });
    delete saved.predictionHistory;
    expect(desktopCoachStep(saved)).not.toHaveProperty('comparison');
  } finally {
    await service.close();
  }
});

it('saves a prediction locally, rejects stale answers and compares the same case after another run', async () => {
  const { service, store, mcp } = await fixture();
  try {
    await service.startProblem(problem.id);
    await service.runTests(false);
    const session = () => service.snapshot().sessions[0];
    const runId = session().runId!;
    expect(desktopCoachStep(session()).kind).toBe('offer');
    mcp.call.mockClear();
    await service.recordPrediction(runId);
    await expect(service.recordPrediction(runId, '   ')).rejects.toThrow('prediction');
    await service.recordPrediction(runId, 'The count starts at zero.');
    await service.recordPrediction(runId, 'The count starts at zero.');
    expect(session().predictionHistory).toHaveLength(1);
    expect(mcp.call).not.toHaveBeenCalled();
    const reopened = new LocalStore(store.root);
    await reopened.load();
    const saved = reopened.workspace(reopened.scope()).sessions[0];
    expect(desktopCoachStep(saved).kind).toBe('review');
    expect(saved.prediction?.text).toBe('The count starts at zero.');

    await service.saveCode(problem.id, '# edited draft');
    expect(desktopCoachStep(session())).toEqual({ kind: 'run', reason: 'stale' });
    await expect(service.recordPrediction(runId, 'old answer')).rejects.toThrow(
      'current failed case',
    );
    mcp.call.mockResolvedValueOnce(testReport('owned-attempt', problem.id, true));
    await service.runTests(false);
    expect(desktopCoachStep(session())).toMatchObject({
      kind: 'passed',
      comparison: { index: 0, text: 'The count starts at zero.', passed: true },
    });
    expect(session().predictionHistory).toMatchObject([
      {
        runId,
        text: 'The count starts at zero.',
        outcomes: [{ runId: session().runId, passed: true }],
      },
    ]);
    await expect(service.recordPrediction(runId)).rejects.toThrow('test run changed');
    expect(session().hintDepth).toBe(0);
    expect(session().submitted).toBe(false);
  } finally {
    await service.close();
  }
});

it('saves argument edits only for their workspace and attempt without grading them', async () => {
  const { service, store, mcp } = await fixture();
  try {
    await service.startProblem(problem.id);
    await service.runTests(true);
    const {
      workspaceId,
      sessions: [original],
    } = service.snapshot();
    mcp.call.mockClear();
    await expect(service.saveCustomInput('other', original.attemptId, '[1]')).rejects.toThrow(
      'Workspace changed',
    );
    await expect(service.saveCustomInput(workspaceId, 'other', '[2]')).rejects.toThrow(
      'No saved attempt',
    );
    expect(service.snapshot().sessions).toEqual([original]);
    await service.saveCustomInput(workspaceId, original.attemptId, '[3, ');
    expect(service.snapshot().sessions).toEqual([{ ...original, customInput: '[3, ' }]);
    await service.saveCustomInput(workspaceId, original.attemptId, '');
    const reopened = new LocalStore(store.root);
    await reopened.load();
    expect(reopened.workspace(workspaceId).sessions).toEqual([{ ...original, customInput: '' }]);
    expect(mcp.call).not.toHaveBeenCalled();
  } finally {
    await service.close();
  }
});

it('keeps a custom run on its captured draft without changing the grade', async () => {
  const { service, mcp } = await fixture();
  const gate = deferred();
  try {
    await service.startProblem(problem.id);
    await service.runTests(false);
    const before = service.snapshot().sessions[0];
    mcp.tools.push({ name: 'run_custom_case', inputSchema: { type: 'object' } });
    mcp.call.mockImplementationOnce(async () => {
      await gate.promise;
      return { output: '42', stdout: 'trace', stderr: '', error: null };
    });
    const result = service.runCustomCase('[1,2]');
    expect(mcp.call).toHaveBeenLastCalledWith(
      'run_custom_case',
      {
        attempt_id: before.attemptId,
        code,
        input_json: '[1,2]',
      },
      expect.any(AbortSignal),
    );
    await service.saveCustomInput(service.snapshot().workspaceId, before.attemptId, '[4, ');
    await service.saveCode(problem.id, '# new draft');
    gate.resolve();
    await result;
    const after = service.snapshot().sessions[0];
    expect(after.result).toEqual(before.result);
    expect(after.runId).toBe(before.runId);
    expect(after.submitted).toBe(false);
    expect(after.customInput).toBe('[4, ');
    expect(after.customRun).toMatchObject({ code, output: '42', input: '[1,2]' });
    expect(after.customRun?.revision).not.toBe(after.draftRevision);
    expect(after.code).toBe('# new draft');
  } finally {
    gate.resolve();
    await service.close();
  }
});

it('returns local variables only to the debugger and rejects invalid or obsolete recordings', async () => {
  const { service, mcp, store, events } = await fixture();
  const gate = deferred();
  try {
    await service.startProblem(problem.id);
    mcp.tools.push({ name: 'run_custom_case', inputSchema: { type: 'object' } });
    await service.runTests(false);
    const before = service.snapshot().sessions[0];
    const step = { line: 1, locals: [{ name: 'value', value: 'private-value-417' }] };
    const recording = { steps: [step], truncated: false };
    const output = { output: '42', stderr: '', error: null };
    const reply = { trace: recording, ...output };
    mcp.call.mockResolvedValueOnce(reply);
    await expect(service.runCustomCase('[1]', true)).resolves.toEqual({ ...recording, ...output });
    expect(mcp.call).toHaveBeenLastCalledWith(
      'run_custom_case',
      { attempt_id: before.attemptId, code, input_json: '[1]', trace: true },
      expect.any(AbortSignal),
    );
    expect(service.snapshot().sessions[0]).toEqual(before);
    expect(JSON.stringify([events, store.state])).not.toContain('private-value-417');
    for (const steps of [[{ ...step, line: 2 }], Array(201).fill(step)]) {
      mcp.call.mockResolvedValueOnce({ ...output, trace: { ...recording, steps } });
      await expect(service.runCustomCase('[1]', true)).rejects.toThrow('invalid recording');
    }
    mcp.call.mockImplementationOnce(async () => {
      await gate.promise;
      return reply;
    });
    const running = service.runCustomCase('[1]', true);
    await service.saveCode(problem.id, '# edited during recording');
    gate.resolve();
    await expect(running).rejects.toThrow('draft changed');
    expect(service.snapshot().customRunning).toBe(false);
    expect(service.snapshot().sessions[0].customRun).toBeUndefined();
  } finally {
    gate.resolve();
    await service.close();
  }
});

it('keeps the prior tests and custom input after execution errors and a restart', async () => {
  const { service, store, mcp } = await fixture();
  try {
    mcp.tools.push({ name: 'run_custom_case', inputSchema: { type: 'object' } });
    await service.startProblem(problem.id);
    await service.runTests(true);
    mcp.call.mockResolvedValueOnce({ output: '42', stdout: '', stderr: '', error: null });
    await service.runCustomCase('[1]');
    const before = service.snapshot().sessions[0];
    await service.saveCode(problem.id, '# changed');
    const report = testReport(before.attemptId, problem.id);
    report.tests[0].error = 'Compile error';
    mcp.call.mockResolvedValueOnce(report);
    await service.runTests(false);
    mcp.call.mockResolvedValueOnce({ output: '', stdout: '', stderr: '', error: 'Timeout' });
    await service.runCustomCase('[2]');
    const reopened = new LocalStore(store.root);
    await reopened.load();
    expect(reopened.workspace(reopened.scope()).sessions[0]).toMatchObject({
      code: '# changed',
      result: report,
      previousRun: {
        result: before.result,
        testedCode: code,
        testedRevision: before.testedRevision,
      },
      customRun: { input: '[2]', error: 'Timeout' },
      previousCustomRun: before.customRun,
      submitted: true,
    });
  } finally {
    await service.close();
  }
});

it('rejects canceled custom output and retains the last custom result', async () => {
  const { service, mcp } = await fixture();
  const gate = deferred();
  try {
    await service.startProblem(problem.id);
    await expect(service.runCustomCase('[]')).rejects.toThrow(/needs a local runner/);
    mcp.tools.push({ name: 'run_custom_case', inputSchema: { type: 'object' } });
    mcp.call.mockResolvedValueOnce({ output: '42', stdout: '', stderr: '', error: null });
    await service.runCustomCase('[1]');
    mcp.call.mockImplementationOnce(async () => {
      await gate.promise;
      return { output: '7', stdout: '', stderr: '', error: null };
    });
    const running = service.runCustomCase('[2]');
    expect(service.snapshot().customRunning).toBe(true);
    await service.saveCode(problem.id, '# edited during the run');
    service.cancelCustomCase();
    gate.resolve();
    await expect(running).rejects.toThrow('Custom run canceled');
    expect(service.snapshot().sessions[0]).toMatchObject({
      code: '# edited during the run',
      customRun: { code, input: '[1]', output: '42' },
    });
    expect(service.snapshot().customRunning).toBe(false);
    expect(service.snapshot().busy).toBe(false);
  } finally {
    gate.resolve();
    await service.close();
  }
});

it.each(['get_hint', 'run_tests'])(
  'a late %s result cannot change a stopped chat',
  async (name) => {
    const requested = deferred();
    const release = deferred();
    const finished = deferred();
    const complete = vi.fn<Model['complete']>(async () => ({
      text: '',
      calls: [{ id: 'request', name, args: {} }],
    }));
    const { service, mcp, events } = await fixture({ complete });
    try {
      if (name === 'run_tests') mcp.tools.push({ name, inputSchema: { type: 'object' } });
      await service.updateSettings({ ...defaultSettings, provider: 'ollama' });
      await service.startProblem(problem.id);
      const original = mcp.call.getMockImplementation()!;
      mcp.call.mockImplementation(async (tool, args) => {
        if (tool !== name) return original(tool, args);
        requested.resolve();
        await release.promise;
        const result = await original(tool, args);
        finished.resolve();
        return result;
      });
      const pending = service.chat('Help with this input');
      await requested.promise;
      service.cancelChat(service.snapshot().chatId!);
      release.resolve();
      await Promise.all([pending, finished.promise]);
      await new Promise((resolve) => setImmediate(resolve));
      const session = service.snapshot().sessions[0]!;
      expect(session.hintDepth).toBe(0);
      expect(session.result).toBeNull();
      expect(session.chat.find((item) => item.role === 'tool')).toMatchObject({
        tool: name,
        status: 'error',
        text: 'Coach stopped before the tool returned.',
      });
      expect(session.chat.at(-1)?.text).toBe('Coach stopped.');
      expect(events.some((e) => e.type === 'chat' && e.item.status === 'done')).toBe(false);
      expect(complete).toHaveBeenCalledOnce();
    } finally {
      release.resolve();
      await service.close();
    }
  },
);

it('replaces the fixed Supabase questions and preserves a provider reply and earlier history', async () => {
  const { service, mcp } = await fixture();
  try {
    await service.startProblem(problem.id);
    const original = mcp.call.getMockImplementation()!;
    let reply =
      '1. What are the time and space costs of your solution?\n2. Which changed constraint would change your approach?';
    mcp.call.mockImplementation(async (name, args) => {
      const result = await original(name, args);
      return name === 'submit_solution'
        ? { ...(result as object), followup_questions: reply }
        : result;
    });
    await service.runTests(true);
    const first = service.snapshot().sessions[0];
    expect(first.chat.at(-1)?.text).toBe('How does your code arrive at 2 for the input [2]?');
    await service.runTests(false);
    expect(service.snapshot().sessions[0].passingRuns).toBe(1);
    reply =
      '1. What are the time and space costs of your solution?\n2. Does searching the sorted input change either cost?';
    await service.runTests(true);
    const second = service.snapshot().sessions[0];
    expect(second.passingRuns).toBe(2);
    expect(second.chat[0]).toEqual(first.chat[0]);
    expect(second.chat.at(-1)?.text).toBe(reply);
    expect(second.result).toEqual(first.result);
  } finally {
    await service.close();
  }
});
