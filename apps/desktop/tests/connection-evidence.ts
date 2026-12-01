import type { ChildProcess } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import type { ElectronApplication } from '@playwright/test';

type Entry = { elapsedMs: number; event: string; [key: string]: string | number | boolean };
type Evidence = { version: 1; truncated: boolean; entries: Entry[] };
type EvidenceProcess = NodeJS.Process & {
  workbenchConnectionEvidence?: Evidence;
  _getActiveHandles?: () => unknown[];
};

// Playwright executes this function in Electron. Keep its runtime dependencies inside it.
export function captureConnectionEvidence(
  { app, BrowserWindow }: Pick<typeof import('electron'), 'app' | 'BrowserWindow'>,
  runtime: NodeJS.Process = process,
  logger: Pick<Console, 'error'> = console,
) {
  const host = runtime as EvidenceProcess;
  if (host.workbenchConnectionEvidence) throw new Error('Connection observer already installed');
  const evidence: Evidence = { version: 1, truncated: false, entries: [] };
  host.workbenchConnectionEvidence = evidence;
  const start = runtime.hrtime.bigint();
  const childProcess = runtime.getBuiltinModule('child_process');
  const { errorMonitor } = runtime.getBuiltinModule('events');
  const path = runtime.getBuiltinModule('path');
  const seen = new WeakSet<ChildProcess>();
  let childNumber = 0;
  function record(event: string, values: Record<string, string | number | boolean> = {}) {
    if (evidence.entries.length >= 1000) {
      evidence.truncated = true;
      return;
    }
    evidence.entries.push({
      elapsedMs: Number((runtime.hrtime.bigint() - start) / 1_000_000n),
      event,
      ...values,
    });
  }
  // Electron's protocol adapter reports handler exceptions to the main console before returning -9.
  const originalError = logger.error;
  const errorTypes = [
    'Error',
    'TypeError',
    'RangeError',
    'URIError',
    'SyntaxError',
    'ReferenceError',
  ];
  const errorCodes = [
    'ENOENT',
    'EACCES',
    'EPERM',
    'EIO',
    'EMFILE',
    'ERR_INVALID_STATE',
    'ERR_INVALID_ARG_TYPE',
    'ERR_INVALID_ARG_VALUE',
  ];
  logger.error = function (...args) {
    const error = args[0];
    if (error instanceof Error) {
      const code = (error as NodeJS.ErrnoException).code;
      const frames = (error.stack || '')
        .split('\n')
        .filter((line) => line.trimStart().startsWith('at '));
      const knownSites: [string, RegExp][] = [
        ['Request', /^\s*at new Request \(/],
        ['Response', /^\s*at new Response \(/],
        ['Headers', /^\s*at new Headers \(/],
        ['URL', /^\s*at new URL \(/],
        ['Readable.fromWeb', /^\s*at Readable\.fromWeb \(/],
        ['Node HTTP', /\(node:internal\/deps\/undici\//],
        ['Node streams', /\(node:internal\/(?:web)?streams\//],
        ['Node file system', /\(node:internal\/fs\//],
        ['Electron protocol', /\(node:electron\/js2c\/browser_init:/],
      ];
      const sites = knownSites.filter(([, pattern]) => frames.some((line) => pattern.test(line)));
      record('startup-main-error', {
        ...(sites.length > 0 && { operations: sites.map(([name]) => name).join(', ') }),
        type: errorTypes.includes(error.name) ? error.name : 'OtherError',
        ...(typeof code === 'string' && errorCodes.includes(code) ? { code } : {}),
      });
    }
    return originalError.apply(this, args);
  };
  function observe(child: ChildProcess, existing: boolean, spawnStartedMs?: number) {
    if (seen.has(child)) return;
    const command = path.basename(child.spawnfile || '').toLowerCase();
    const isBackend = command === 'interview-mcp' || command === 'interview-mcp.exe';
    const isPython =
      /^python(?:\d+(?:\.\d+)?)?(?:\.exe)?$/.test(command) &&
      child.spawnargs.some(
        (value, index, args) => value === '-m' && args[index + 1] === 'server.desktop',
      );
    if (!isBackend && !isPython) return;
    seen.add(child);
    const childId = ++childNumber;
    record(existing ? 'child-observed-existing' : 'child-spawn-request', {
      childId,
      ...(child.pid === undefined ? {} : { processId: child.pid }),
      ...(spawnStartedMs === undefined ? {} : { elapsedMs: spawnStartedMs }),
    });
    child.once('spawn', () =>
      record('child-spawn', {
        childId,
        ...(child.pid === undefined ? {} : { processId: child.pid }),
      }),
    );
    (child as EventEmitter).once(errorMonitor, () => record('child-error', { childId }));
    child.once('exit', (code, signal) =>
      record('child-exit', { childId, code: code ?? -1, signaled: signal !== null }),
    );
    child.once('close', (code, signal) =>
      record('child-close', { childId, code: code ?? -1, signaled: signal !== null }),
    );
    child.stdin?.once('finish', () => record('stdin-finish', { childId }));
    let first = true;
    child.stdout?.on('data', (chunk: Buffer | string) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
      record(first ? 'stdout-first-data' : 'stdout-data', { childId, bytes });
      first = false;
    });
    let stderrChunks = 0;
    let stderrBytes = 0;
    child.stderr?.on('data', (chunk: Buffer | string) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
      stderrChunks++;
      stderrBytes += bytes;
      record(stderrChunks === 1 ? 'stderr-first-data' : 'stderr-data', {
        childId,
        bytes,
        chunks: stderrChunks,
        totalBytes: stderrBytes,
      });
    });
    if (child.stdin) {
      const originalWrite = child.stdin.write;
      child.stdin.write = function (
        this: NonNullable<ChildProcess['stdin']>,
        ...args: Parameters<typeof originalWrite>
      ) {
        // Never record arguments, result bodies, credentials, paths, or child log text.
        const chunk: unknown = args[0];
        const bytes =
          typeof chunk === 'string'
            ? Buffer.byteLength(chunk)
            : Buffer.isBuffer(chunk)
              ? chunk.length
              : 0;
        const values: Record<string, string | number | boolean> = { childId, bytes };
        if (bytes > 0 && bytes <= 4096) {
          try {
            const message = JSON.parse(String(chunk));
            if (typeof message.id === 'number' && Number.isFinite(message.id))
              values.requestId = message.id;
            if (
              ['initialize', 'notifications/initialized', 'tools/list', 'tools/call'].includes(
                message.method,
              )
            )
              values.method = message.method;
            if (
              message.method === 'tools/call' &&
              [
                'list_problems',
                'get_progress',
                'list_design_problems',
                'list_content_packs',
              ].includes(message.params?.name)
            )
              values.tool = message.params.name;
          } catch {
            // An incomplete or large message contributes only its byte count.
          }
        }
        record('stdin-write', values);
        return originalWrite.apply(this, args);
      } as typeof originalWrite;
    }
  }
  const originalSpawn = childProcess.spawn;
  childProcess.spawn = function (
    this: typeof childProcess,
    ...args: Parameters<typeof originalSpawn>
  ) {
    const startedMs = Number((runtime.hrtime.bigint() - start) / 1_000_000n);
    const child = originalSpawn.apply(this, args);
    observe(child, false, startedMs);
    return child;
  } as typeof originalSpawn;
  for (const handle of host._getActiveHandles?.() ?? [])
    if (handle instanceof childProcess.ChildProcess) observe(handle, true);

  const windows = new WeakSet<Electron.BrowserWindow>();
  function observeWindow(window: Electron.BrowserWindow) {
    if (windows.has(window)) return;
    windows.add(window);
    const contents = window.webContents;
    contents.on('did-start-loading', () => record('document-loading'));
    contents.on('dom-ready', () => record('document-ready'));
    contents.on('did-finish-load', () => record('document-loaded'));
    contents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) =>
      record('document-load-failed', { code, isMainFrame }),
    );
    const originalSend = contents.send;
    contents.send = function (channel: string, ...args: unknown[]) {
      if (channel === 'workbench:event') {
        const event = args[0] as { type?: unknown; snapshot?: Record<string, unknown> } | null;
        const snapshot = event?.type === 'snapshot' ? event.snapshot : undefined;
        if (snapshot) {
          logger.error = originalError;
          const connection = ['connecting', 'connected', 'disconnected'].includes(
            String(snapshot.connection),
          )
            ? String(snapshot.connection)
            : 'unknown';
          record('snapshot', {
            connection,
            busy: snapshot.busy === true,
            hasError: snapshot.error != null,
            problems: Array.isArray(snapshot.problems) ? snapshot.problems.length : 0,
            designProblems: Array.isArray(snapshot.designProblems)
              ? snapshot.designProblems.length
              : 0,
          });
        }
      }
      return originalSend.call(this, channel, ...args);
    };
  }
  app.on('browser-window-created', (_event, window) => observeWindow(window));
  for (const window of BrowserWindow.getAllWindows()) observeWindow(window);
  app.on('before-quit', () => record('app-before-quit'));
  app.on('will-quit', () => record('app-will-quit'));
  app.on('quit', (_event, exitCode) => record('app-quit', { exitCode }));
  record('observer-ready', { processId: runtime.pid });
}

export async function connectionEvidence(app: ElectronApplication): Promise<Evidence | undefined> {
  return app.evaluate(() => (process as EvidenceProcess).workbenchConnectionEvidence);
}
