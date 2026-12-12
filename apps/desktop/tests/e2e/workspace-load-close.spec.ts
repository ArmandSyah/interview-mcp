import { expect, test } from '@playwright/test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { emptyDesignDraft } from '../../src/shared/design';
import { LocalStore } from '../../src/main/storage';
import { launch } from './desktop';
import { observeWindowsClose } from './windows-close';

type LoadFailureHost = typeof globalThis & {
  workspaceLoadFailure: { dialogs: Electron.MessageBoxOptions[]; spawns: number };
};

for (const failure of ['invalid JSON', 'invalid settings']) {
  test(`native close preserves ${failure} while the startup error is unanswered`, async () => {
    test.skip(
      !!process.env.INTERVIEW_DESKTOP_EXECUTABLE,
      'The source fixture holds the error dialog.',
    );
    const data = await mkdtemp(join(tmpdir(), 'interview-workspace-load-close-'));
    const store = new LocalStore(data);
    await store.load();
    await store.persist();
    const path = join(data, 'workspace.json');
    const saved =
      failure === 'invalid JSON'
        ? '{"version": 2, "unfinished":'
        : JSON.stringify({
            ...store.state,
            settings: { ...store.state.settings, managedSandbox: 'invalid' },
          });
    await writeFile(path, saved);
    const entry = join(data, 'load-error-entry.cjs');
    const closePath = join(data, 'close-request.json');
    await writeFile(
      entry,
      `
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const electron = require('electron');
const childProcess = require('node:child_process');
const state = globalThis.workspaceLoadFailure = { dialogs: [], spawns: 0 };
const spawn = childProcess.spawn;
childProcess.spawn = (...args) => { state.spawns++; return spawn(...args); };
electron.dialog.showMessageBox = (_parent, options) => {
  state.dialogs.push(options);
  ${
    process.platform === 'win32'
      ? `
    setImmediate(() => {
      fs.writeFileSync(${JSON.stringify(closePath)}, JSON.stringify({ ...state, requestedAt: Date.now() }));
      _parent.close();
    });`
      : ''
  }
  return new Promise(() => {});
};
const original = ${JSON.stringify(resolve('dist/main/index.cjs'))};
const loaded = new Module(original, module);
loaded.filename = original;
loaded.paths = Module._nodeModulePaths(path.dirname(original));
loaded._compile(fs.readFileSync(original, 'utf8'), original);
`,
    );
    const expectedDialogs = [
      expect.objectContaining({
        title: 'Cannot open workspace',
        message: expect.stringContaining('not been overwritten'),
      }),
    ];
    if (process.platform === 'win32') {
      const { request, nativeExitMs } = await observeWindowsClose(data, entry, closePath);
      expect(request.dialogs).toEqual(expectedDialogs);
      expect(request.spawns).toBe(0);
      expect(await readFile(path, 'utf8')).toBe(saved);
      console.log(JSON.stringify({ failure, nativeExitMs }));
      return;
    }
    const app = await launch(data, '', entry);
    try {
      await expect
        .poll(() =>
          app.evaluate(() => (globalThis as LoadFailureHost).workspaceLoadFailure.dialogs),
        )
        .toEqual(expectedDialogs);
      expect(
        await app.evaluate(() => (globalThis as LoadFailureHost).workspaceLoadFailure.spawns),
      ).toBe(0);
      let closed = false;
      app.on('close', () => {
        closed = true;
      });
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
      await expect
        .poll(() => closed, {
          timeout: 5000,
          message: `${failure}: close must not require an error-dialog response`,
        })
        .toBe(true);
      expect(await readFile(path, 'utf8')).toBe(saved);
    } finally {
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      await app.close().catch(() => {});
    }
  });
}

test('a damaged profile recovers an exported solution and design as fresh offline attempts', async () => {
  test.skip(
    Boolean(process.env.INTERVIEW_DESKTOP_EXECUTABLE),
    'The fixture controls native dialogs before startup.',
  );
  const root = await mkdtemp(join(tmpdir(), 'interview-recover-'));
  const backups = join(root, 'backups');
  await mkdir(backups);
  const file = join(backups, 'pre-update-test.json');
  const code = '# my unsent solution\nraise RuntimeError("Never run on recovery")';
  const customInput = '[[[7, 9]], ';
  const design = emptyDesignDraft();
  design.notes.requirements = 'My saved requirements';
  const original = await launch(root);
  try {
    const page = await original.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await original.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, file);
    await page.evaluate(
      async ({ code, design, customInput }) => {
        const api = window.interview;
        const { problems, designProblems } = await api.snapshot();
        await api.startProblem(problems[0].id, 'python');
        await api.saveCode(problems[0].id, code);
        const { workspaceId, sessions } = await api.snapshot();
        await api.saveCustomInput(workspaceId, sessions[0].attemptId, customInput);
        await api.startDesign(designProblems[0].id);
        await api.saveDesignDraft((await api.snapshot()).activeDesignSessionId!, design);
        await api.checkpointDesign('Keep history in the backup');
        await api.setMode('coding');
        await api.exportWorkspace();
      },
      { code, design, customInput },
    );
  } finally {
    await original.close();
  }
  const backup = await readFile(file, 'utf8');
  const saved = JSON.parse(backup);
  expect(saved.workspace.sessions[0].code).toBe(code);
  expect(saved.workspace.sessions[0].customInput).toBe(customInput);
  expect(saved.designs[0].checkpoints).toHaveLength(1);
  const path = join(root, 'workspace.json');
  const damaged = '{"credentials":{"apiKey":"original-vault-entry"},';
  await writeFile(path, damaged);
  const entry = join(root, 'recover-entry.cjs');
  await writeFile(
    entry,
    `
const {dialog}=require('electron');
dialog.showMessageBox=async (_parent,options)=>{
  if (options.title === 'Cannot open workspace') return {response:options.buttons.indexOf('Recover drafts from backup…')};
  globalThis.recoveryMessage=options.message;
  return new Promise(()=>{});
};
dialog.showOpenDialog=async () => ({canceled:false,filePaths:[${JSON.stringify(file)}]});
require(${JSON.stringify(resolve('dist/main/index.cjs'))});
`,
  );
  const recovery = await launch(root, '', entry);
  try {
    await expect
      .poll(
        () =>
          recovery.evaluate(
            () => (globalThis as typeof globalThis & { recoveryMessage?: string }).recoveryMessage,
          ),
        { timeout: 20_000 },
      )
      .toContain('Drafts recovered: 2');
  } finally {
    await recovery.close();
  }
  const recovered = await launch(root);
  try {
    const page = await recovered.firstWindow();
    await expect
      .poll(() => page.evaluate(async () => (await window.interview.snapshot()).connection), {
        timeout: 20_000,
      })
      .toBe('connected');
    const snapshot = await page.evaluate(() => window.interview.snapshot());
    expect(snapshot.settings).toMatchObject({
      offlineMode: true,
      hasApiKey: false,
      hasMcpKey: false,
    });
    expect(snapshot.sessions).toHaveLength(1);
    expect(snapshot.sessions[0]).toMatchObject({
      code,
      customInput,
      result: null,
      submitted: false,
    });
    expect(snapshot.sessions[0].attemptId).not.toBe(saved.workspace.sessions[0].attemptId);
    expect(snapshot.activeProblemId).toBe(saved.workspace.activeProblemId);
    expect(snapshot.mode).toBe('coding');
    expect(snapshot.activeDesignSessionId).not.toBe(saved.designs[0].sessionId);
    const loaded = await page.evaluate(async (id) => {
      await window.interview.activateDesign(id);
      return window.interview.loadDesignDraft(id);
    }, snapshot.activeDesignSessionId!);
    expect(loaded.notes.requirements).toBe(design.notes.requirements);
    expect(await page.evaluate(() => window.interview.designCheckpoints())).toEqual([]);
  } finally {
    await recovered.close();
  }
  expect(await readFile(path, 'utf8')).toBe(damaged);
  expect(await readFile(file, 'utf8')).toBe(backup);
  const copy = JSON.parse(
    await readFile(join(root, 'Recovered workspace', 'workspace.json'), 'utf8'),
  );
  expect(copy.credentials).toEqual({});
  expect(copy.accountScopes).toBeUndefined();
});
