import { expect, test } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LocalStore } from '../../src/main/storage';
import { connectionEvidence } from '../connection-evidence';
import { launch } from './desktop';
import { observeWindowsClose } from './windows-close';

type StartupFixture = {
  attempts: number;
  spawns: number;
  dialogs: Electron.MessageBoxOptions[];
  respond?: (response: number) => void;
};
type FixtureHost = typeof globalThis & { startupFixture: StartupFixture };

function processPresence(pid: number | undefined) {
  if (!Number.isSafeInteger(pid) || !pid || pid < 1) return { pid, state: 'unknown' };
  try {
    process.kill(pid, 0);
    return { pid, state: 'present' };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return {
      pid,
      state: code === 'ESRCH' ? 'absent' : 'unknown',
      reason:
        code === 'ESRCH'
          ? 'not-found'
          : code === 'EPERM' || code === 'EACCES'
            ? 'permission'
            : 'probe-failed',
    };
  }
}

for (const [action, failedLoads] of [
  ['automatic retry', 1],
  ['repeated automatic retry', 2],
  ['retry', 3],
  ['close', 3],
  ['window-close', 3],
] as const) {
  test(`a document load failure permits ${action} and preserves saved data`, async () => {
    test.skip(!!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Source bootstrap injects a load error.');
    const directory = await mkdtemp(join(tmpdir(), 'interview-startup-recovery-'));
    const data = join(directory, 'data');
    const store = new LocalStore(data);
    await store.load();
    store.state.settings.model = 'saved-model-choice';
    await store.persist();
    const saved = await readFile(join(data, 'workspace.json'), 'utf8');
    const automatic = action.endsWith('automatic retry');
    const nativeClose =
      process.platform === 'win32' && (action === 'close' || action === 'window-close');
    const closePath = join(directory, 'close-request.json');
    const entry = join(directory, 'entry.cjs');
    const lifecyclePath = join(directory, 'startup-lifecycle.jsonl');
    await writeFile(
      entry,
      `
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const electron = require('electron');
const childProcess = require('node:child_process');
const evidenceStart = process.hrtime.bigint();
let evidenceCount = 0;
function record(event, values = {}) {
  if (evidenceCount++ >= 32) return;
  try {
    fs.appendFileSync(${JSON.stringify(lifecyclePath)}, JSON.stringify({
      event, elapsedMs: Number((process.hrtime.bigint() - evidenceStart) / 1000000n), ...values
    }) + '\\n');
  } catch {}
}
record('bootstrap', { pid: process.pid });
for (const event of ['before-quit', 'will-quit']) electron.app.on(event, () => record(event));
electron.app.on('quit', (_event, code) => record('quit', { code }));
electron.app.on('browser-window-created', (_event, window) => {
  window.once('closed', () => record('window-closed'));
});
process.once('exit', code => record('process-exit', { code }));
const state = globalThis.startupFixture = { attempts: 0, spawns: 0, dialogs: [] };
const originalSpawn = childProcess.spawn;
childProcess.spawn = (...args) => { state.spawns++; return originalSpawn(...args); };
const originalFetch = electron.net.fetch.bind(electron.net);
electron.net.fetch = (url, options) => {
  if (String(url).endsWith('/renderer/index.html'))
    return Promise.reject(new Error('Fixture file transport cannot serve the startup document'));
  return originalFetch(url, options);
};
const register = electron.protocol.handle.bind(electron.protocol);
let firstNavigation;
electron.protocol.handle = (scheme, handle) => register(scheme, (request) => {
  if (request.url === 'interview://workbench/index.html') {
    firstNavigation ??= performance.now();
    if (++state.attempts <= ${failedLoads} || performance.now() - firstNavigation < 75)
      throw Object.assign(new TypeError('Fixture initial document load failure'), { code: 'ERR_INVALID_STATE' });
  }
  return handle(request);
});
electron.dialog.showMessageBox = async (_window, options) => {
  state.dialogs.push(options);
  ${
    nativeClose
      ? `
    setImmediate(() => {
      fs.writeFileSync(${JSON.stringify(closePath)}, JSON.stringify({
        requestedAt: Date.now(), dialogs: state.dialogs, attempts: state.attempts, spawns: state.spawns
      }));
      ${action === 'window-close' ? '_window.close();' : 'state.respond(1);'}
    });`
      : ''
  }
  return new Promise(resolve => { state.respond = response => {
    record('dialog-response', { response });
    resolve({ response, checkboxChecked: false });
  }; });
};
const original = ${JSON.stringify(resolve('dist/main/index.cjs'))};
const loaded = new Module(original, module);
loaded.filename = original;
loaded.paths = Module._nodeModulePaths(path.dirname(original));
loaded._compile(fs.readFileSync(original, 'utf8'), original);
`,
    );
    if (nativeClose) {
      const { request, nativeExitMs } = await observeWindowsClose(data, entry, closePath);
      expect(request).toMatchObject({
        attempts: failedLoads,
        spawns: 0,
        dialogs: [
          expect.objectContaining({
            title: 'Cannot load the workspace page',
            buttons: ['Retry', 'Close'],
            defaultId: 0,
            cancelId: 1,
          }),
        ],
      });
      expect(await readFile(join(data, 'workspace.json'), 'utf8')).toBe(saved);
      console.log(JSON.stringify({ action, nativeExitMs }));
      return;
    }
    const app = await launch(data, '', entry);
    try {
      if (!automatic) {
        await expect
          .poll(() => app.evaluate(() => (globalThis as FixtureHost).startupFixture.dialogs))
          .toEqual([
            expect.objectContaining({
              title: 'Cannot load the workspace page',
              buttons: ['Retry', 'Close'],
              defaultId: 0,
              cancelId: 1,
            }),
          ]);
        expect(await readFile(join(data, 'workspace.json'), 'utf8')).toBe(saved);
        expect(await app.evaluate(() => (globalThis as FixtureHost).startupFixture.spawns)).toBe(0);
        expect(await app.evaluate(() => (globalThis as FixtureHost).startupFixture.attempts)).toBe(
          failedLoads,
        );
      }
      if (action === 'retry' || automatic) {
        if (action === 'retry')
          await app.evaluate(() => (globalThis as FixtureHost).startupFixture.respond!(0));
        const page = await app.firstWindow();
        await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
        expect(await app.evaluate(() => (globalThis as FixtureHost).startupFixture.attempts)).toBe(
          failedLoads + 1,
        );
        if (automatic)
          expect(
            await app.evaluate(() => (globalThis as FixtureHost).startupFixture.dialogs),
          ).toEqual([]);
        if (action === 'repeated automatic retry') {
          const evidence = await connectionEvidence(app);
          expect(evidence?.entries).toContainEqual(
            expect.objectContaining({
              event: 'startup-main-error',
              type: 'TypeError',
              code: 'ERR_INVALID_STATE',
            }),
          );
        }
        expect(await app.evaluate(() => (globalThis as FixtureHost).startupFixture.spawns)).toBe(1);
        const snapshot = await page.evaluate(() => window.interview.snapshot());
        expect(snapshot.settings.model).toBe('saved-model-choice');
        await app.close();
      } else {
        const exited = app.waitForEvent('close', { timeout: 5000 });
        await app.evaluate(({ BrowserWindow }, action) => {
          if (action === 'window-close') BrowserWindow.getAllWindows()[0].close();
          else (globalThis as FixtureHost).startupFixture.respond!(1);
        }, action);
        await exited;
        expect(await readFile(join(data, 'workspace.json'), 'utf8')).toBe(saved);
      }
    } catch (error) {
      // Capture before forced cleanup. The lifecycle file survives a closed inspector.
      try {
        const lifecycle = (await readFile(lifecyclePath, 'utf8'))
          .trim()
          .split('\n')
          .filter(Boolean)
          .slice(0, 32)
          .map((line) => JSON.parse(line) as { event: string; pid?: number });
        const launcher = app.process();
        const snapshot = {
          lifecycle,
          electron: processPresence(lifecycle.find((entry) => entry.event === 'bootstrap')?.pid),
          launcher: {
            ...processPresence(launcher.pid),
            exitCode: launcher.exitCode,
            signalCode: launcher.signalCode,
            stdout: {
              destroyed: launcher.stdout?.destroyed,
              ended: launcher.stdout?.readableEnded,
            },
            stderr: {
              destroyed: launcher.stderr?.destroyed,
              ended: launcher.stderr?.readableEnded,
            },
          },
        };
        await test.info().attach('startup-failure-processes', {
          body: JSON.stringify(snapshot, null, 2),
          contentType: 'application/json',
        });
        const connection = await Promise.race([
          connectionEvidence(app).catch(() => undefined),
          new Promise<undefined>((resolve) => setTimeout(resolve, 1000)),
        ]);
        if (connection)
          await test.info().attach('startup-failure-connection', {
            body: JSON.stringify(connection, null, 2),
            contentType: 'application/json',
          });
      } catch {
        // Diagnostic failure must not replace the original test failure.
      }
      throw error;
    } finally {
      // A failing startup assertion must not leave its isolated Electron process alive.
      await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
      await app.close().catch(() => {});
    }
  });
}

test('the first navigation can construct a request without reading the performance global', async () => {
  test.skip(!!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Requires a source bootstrap.');
  const data = await mkdtemp(join(tmpdir(), 'interview-protocol-bootstrap-'));
  const entry = join(data, 'entry.cjs');
  await writeFile(
    entry,
    `
const { protocol } = require('electron');
const register = protocol.handle.bind(protocol);
protocol.handle = (scheme, handler) => {
  if (scheme !== 'interview') return register(scheme, handler);
  const original = globalThis.performance;
  const registered = register(scheme, request => {
    // Electron has constructed the Request. Restore the global before the app handles it.
    globalThis.performance = original;
    return handler(request);
  });
  globalThis.performance = undefined;
  return registered;
};
require(${JSON.stringify(resolve('dist/main/index.cjs'))});
`,
  );
  const app = await launch(data, '', entry);
  try {
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    const evidence = await connectionEvidence(app);
    expect(evidence?.entries.filter((entry) => entry.event === 'document-load-failed')).toEqual([]);
  } finally {
    await app.close();
  }
});
