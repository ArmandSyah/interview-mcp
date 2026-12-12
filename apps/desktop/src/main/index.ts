import { excerptLimit, providerChatUrl } from '../../../../site/practice/provider-chat.mjs';
import { isLanguage, languages, sessionKey, solutionFile } from '../shared/languages';
import {
  app,
  clipboard,
  nativeTheme,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  safeStorage,
  screen,
  shell,
} from 'electron';
import { join, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chmod, mkdir, open, readFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createOnlineInterviews } from './online-interview';
import { LocalStore } from './storage';
import { McpConnection } from './mcp';
import { WorkbenchService, reflectionDraftSchema } from './service';
import { findLocalCoach } from './providers';
import trust from '../../../../server/distribution/trust.json';
import { ReleaseUpdates } from './updates';
import { activeProfile, recoverDrafts } from './update-recovery';
import { ManagedSandbox } from './sandbox';
import { writeExport } from './export-file';

// Initialize Node's Fetch API in the main process before the first protocol callback.
// Loading it inside that callback can fail when Undici reads performance.markResourceTiming.
const documentHeaders = new Headers({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
});
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'interview',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
if (process.env.INTERVIEW_DESKTOP_DATA_DIR)
  app.setPath('userData', resolve(process.env.INTERVIEW_DESKTOP_DATA_DIR));
const locked = app.requestSingleInstanceLock();
if (!locked) app.quit();
else {
  const profile = activeProfile(app.getPath('userData'));
  if (profile !== app.getPath('userData')) app.setPath('userData', profile);
}
let window: BrowserWindow | null = null;
let service: WorkbenchService;
let closing = false;
let closeRequested = false;
let draftFlushed = false;
let finalizingClose = false;
let closeCommit: Promise<void> | null = null;
let initialization: Promise<void> = Promise.resolve();
const startupController = new AbortController();
let rendererLoaded = false;
const pendingRequests = new Set<Promise<unknown>>();
const cancelDialogs = new Set<() => void>();
const devUrl = process.env.INTERVIEW_DESKTOP_DEV_URL;

async function dialogDecision<T>(show: () => Promise<T>): Promise<T | null> {
  if (closeRequested) return null;
  let cancel!: () => void;
  const cancelled = new Promise<null>((resolve) => {
    cancel = () => resolve(null);
  });
  cancelDialogs.add(cancel);
  try {
    const result = await Promise.race([cancelled, show()]);
    return closeRequested ? null : result;
  } finally {
    cancelDialogs.delete(cancel);
  }
}

app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
async function finishQuit() {
  if (closing) return;
  closing = true;
  try {
    await initialization;
    await service?.close({ save: !draftFlushed });
  } finally {
    app.quit();
  }
}
app.on('window-all-closed', () => {
  void finishQuit();
});
app.on('before-quit', (event) => {
  if (closing || !service) return;
  event.preventDefault();
  if (window && !window.isDestroyed()) window.close();
  else void finishQuit();
});

void app.whenReady().then(async () => {
  if (!locked) return;
  const root = app.isPackaged ? process.resourcesPath : resolve(__dirname, '../../../..');
  const renderer = resolve(__dirname, '../renderer');
  protocol.handle('interview', async (request) => {
    const url = new URL(request.url);
    const path = resolve(renderer, `.${decodeURIComponent(url.pathname)}`);
    if (url.hostname !== 'workbench' || relative(renderer, path).startsWith('..'))
      return new Response('Not found', { status: 404 });
    if (url.pathname === '/index.html')
      return new Response(await readFile(path, 'utf8'), { headers: documentHeaders });
    return net.fetch(pathToFileURL(path).toString());
  });
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({
    width: Math.min(1480, workArea.width),
    height: Math.min(920, workArea.height),
    minWidth: Math.min(1040, workArea.width),
    minHeight: Math.min(660, workArea.height),
    title: 'Interview Workbench',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#181818' : '#f8f8f8',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'Workbench', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { role: 'togglefullscreen' },
          ...(!app.isPackaged ? [{ role: 'toggleDevTools' as const }] : []),
        ],
      },
    ]),
  );
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (
      !url.startsWith('interview://workbench/') &&
      !(devUrl && new URL(url).origin === new URL(devUrl).origin)
    )
      event.preventDefault();
  });
  window.on('close', (event) => {
    if (draftFlushed || !service || !rendererLoaded) return;
    event.preventDefault();
    closeRequested = true;
    startupController.abort();
    for (const cancel of cancelDialogs) cancel();
    updates.cancelPending();
    service.cancelCustomCase();
    service.cancelSandboxSetup();
    window?.webContents.send('workbench:event', { type: 'flush-before-close' });
  });
  const vault = {
    available: () =>
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: (value: string) => safeStorage.encryptString(value).toString('base64'),
    decrypt: (value: string) => safeStorage.decryptString(Buffer.from(value, 'base64')),
  };
  const store = new LocalStore(app.getPath('userData'));
  const updates = new ReleaseUpdates(store.root, app.getVersion(), trust.releasePublicKey);
  const sandbox = new ManagedSandbox(
    store.root,
    app.isPackaged
      ? join(process.resourcesPath, 'sandbox', 'compose.sandbox.yml')
      : join(root, 'apps/desktop/resources/compose.sandbox.yml'),
    {
      emit: (status) => {
        if (window && !window.isDestroyed())
          window.webContents.send('workbench:event', { type: 'sandbox', status });
      },
    },
  );
  const backend = app.isPackaged
    ? join(
        process.resourcesPath,
        'backend',
        process.platform === 'win32' ? 'interview-mcp.exe' : 'interview-mcp',
      )
    : undefined;
  service = new WorkbenchService(
    store,
    new McpConnection(root, store.root, backend),
    vault,
    (event) => {
      if (window && !window.isDestroyed()) window.webContents.send('workbench:event', event);
    },
    undefined,
    sandbox,
  );
  const onlineInterview = createOnlineInterviews(store.root, vault, (url) =>
    shell.openExternal(url),
  );
  const onlineChannels = new Set([
    'online-identity',
    'online-sign-in',
    'online-sign-up',
    'online-sign-out',
    'online-browser-sign-in',
    'online-request',
    'update-check',
    'update-download',
    'update-install',
    'open-pro-question',
    'open-provider-chat',
    'checkout',
    'sandbox-enable',
  ]);
  let onlineRequests = 0;
  let changingOfflineMode = false;
  function handler(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(`workbench:${channel}`, async (event, ...args: unknown[]) => {
      const senderUrl = event.senderFrame?.url;
      if (
        !window ||
        event.sender !== window.webContents ||
        !senderUrl ||
        !(
          senderUrl.startsWith('interview://workbench/') ||
          (devUrl && new URL(senderUrl).origin === new URL(devUrl).origin)
        )
      )
        throw new Error('Untrusted IPC sender');
      if (finalizingClose && !['close-ready', 'cancel', 'snapshot'].includes(channel))
        throw new Error('The window is closing.');
      if (
        closeRequested &&
        [
          'chat',
          'grade',
          'sandbox-inspect',
          'sandbox-enable',
          'sandbox-stop',
          'run',
          'run-custom-case',
          'settings',
          'offline-mode',
          'update-check',
          'update-download',
          'update-install',
        ].includes(channel)
      )
        throw new Error('The window is closing.');
      const online = onlineChannels.has(channel);
      if (online) {
        if (!store.isLoaded || changingOfflineMode)
          throw new Error('Wait for the workspace to open.');
        service.requireOnline();
        onlineRequests++;
      }
      if (channel === 'offline-mode') {
        if (onlineRequests || changingOfflineMode)
          throw new Error('Wait for the current operation to finish.');
        changingOfflineMode = true;
      }
      const operation = Promise.resolve().then(() => action(...args));
      if (['close-ready', 'cancel', 'snapshot'].includes(channel)) return operation;
      pendingRequests.add(operation);
      try {
        return await operation;
      } finally {
        pendingRequests.delete(operation);
        if (online) onlineRequests--;
        if (channel === 'offline-mode') changingOfflineMode = false;
      }
    });
  }
  const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/);
  handler('online-configuration', onlineInterview.configuration);
  handler('online-identity', onlineInterview.identity);
  handler('online-sign-up', onlineInterview.signUp);
  handler('online-sign-in', onlineInterview.signIn);
  handler('online-sign-out', onlineInterview.signOut);
  handler('online-browser-sign-in', onlineInterview.browserSignIn);
  handler('online-browser-cancel', onlineInterview.cancelBrowserSignIn);
  handler('online-request', onlineInterview.request);
  handler('snapshot', () => {
    if (closeRequested) window?.webContents.send('workbench:event', { type: 'flush-before-close' });
    return service.snapshot();
  });
  handler('practice-queue', () => service.practiceQueue());
  handler('practice-add', (kind, id, days) =>
    service.addPracticeReview(
      z.enum(['coding', 'design']).parse(kind),
      z.string().max(100).parse(id),
      z.number().int().min(0).max(365).parse(days),
    ),
  );
  handler('practice-reschedule', (id, days, version) =>
    service.reschedulePracticeReview(
      z.string().uuid().parse(id),
      z.number().int().min(0).max(365).parse(days),
      z.number().int().min(0).parse(version),
    ),
  );
  handler('practice-pause', (id, paused, version) =>
    service.pausePracticeReview(
      z.string().uuid().parse(id),
      z.boolean().parse(paused),
      z.number().int().min(0).parse(version),
    ),
  );
  handler('practice-history', (id) => service.practiceReflections(z.string().uuid().parse(id)));
  handler('practice-draft-load', (id) => service.loadReflectionDraft(z.string().uuid().parse(id)));
  handler('practice-draft-save', (id, draft) =>
    service.saveReflectionDraft(z.string().uuid().parse(id), reflectionDraftSchema.parse(draft)),
  );
  handler('practice-reflect', (input) =>
    service.recordPracticeReflection(
      reflectionDraftSchema.extend({ item_id: z.string().uuid() }).parse(input),
    ),
  );
  handler('runner-info', () => service.runnerInfo());
  handler('sandbox-info', () => service.sandboxInfo());
  handler('sandbox-inspect', () => service.inspectSandbox());
  handler('sandbox-stop', () => service.stopSandbox());
  handler('sandbox-enable', async () => {
    if (service.snapshot().busy) throw new Error('Wait for the current operation');
    if (!service.settings().managedSandbox) {
      const result = await dialogDecision(() =>
        dialog.showMessageBox(window!, {
          type: 'warning',
          title: 'Enable local code execution?',
          message: 'Piston needs a privileged Docker container on your computer.',
          detail:
            'Use only your own trusted workstation or an isolated local Docker VM. The app downloads a pinned image and Python runtime, binds port 2000 to loopback, and disables networking for solutions. It manages only its own container, stops it when idle or on exit, and keeps runtime data. Existing sandboxes are reused without changes. No model is installed and no paid service is provisioned.',
          buttons: ['Keep practicing without execution', 'Enable local execution'],
          defaultId: 0,
          cancelId: 0,
        }),
      );
      if (result?.response !== 1) return null;
    }
    if (closeRequested || finalizingClose) throw new Error('The window is closing.');
    return service.enableSandbox();
  });
  handler('license-notices', async () => {
    const fonts = await readFile(
      app.isPackaged
        ? join(renderer, 'third-party/notices.txt')
        : join(root, 'apps/desktop/licenses/notices.txt'),
      'utf8',
    );
    const additional = await Promise.all(
      ['PROJECT-LICENSE.txt', 'dependency-notices.txt'].map((name) =>
        readFile(join(renderer, 'third-party', name), 'utf8').catch(() => ''),
      ),
    );
    return [fonts, ...additional].join('\n\n');
  });
  handler('update-info', () => updates.info());
  handler('update-check', (channel) => updates.check(z.enum(['stable', 'beta']).parse(channel)));
  handler('update-download', () => updates.download());
  handler('update-install', async () => {
    if (service.snapshot().busy)
      throw new Error('Finish or stop the current practice operation first');
    await updates.openInstaller(
      async () => {
        const confirmation = await dialogDecision(() =>
          dialog.showMessageBox(window!, {
            type: 'question',
            title: 'Open verified installer?',
            message:
              'Your practice data will be backed up first. The installer may close this app. Open it now?',
            buttons: ['Keep practicing', 'Back up & open installer'],
            defaultId: 0,
            cancelId: 0,
          }),
        );
        if (confirmation?.response !== 1) return false;
        if (closeRequested || finalizingClose) throw new Error('The window is closing.');
        const backup = await service.exportWorkspace();
        const directory = join(store.root, 'backups');
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const file = await open(
          join(directory, 'pre-update-' + randomUUID() + '.json'),
          'wx',
          0o600,
        );
        try {
          await file.writeFile(backup, 'utf8');
          await file.sync();
        } finally {
          await file.close();
        }
        return true;
      },
      async (installer) => {
        if (installer.endsWith('.AppImage')) await chmod(installer, 0o700);
        if (closeRequested || finalizingClose) throw new Error('The window is closing.');
        if (service.snapshot().busy)
          throw new Error('Finish or stop the current practice operation first');
        const error = await shell.openPath(installer);
        if (error) throw new Error(error);
      },
    );
  });
  handler('export-workspace', async () => {
    const data = await service.exportWorkspace();
    const result = await dialogDecision(() =>
      dialog.showSaveDialog(window!, {
        title: 'Export practice backup (without credentials)',
        defaultPath: 'interview-practice-backup.json',
        filters: [{ name: 'Practice backup', extensions: ['json'] }],
      }),
    );
    if (!result || result.canceled || !result.filePath) return null;
    await writeExport(result.filePath, data);
    return result.filePath;
  });
  handler('distribution-info', () => ({
    contentSigningConfigured: !!trust.contentPublicKey,
    checkoutConfigured: !!trust.checkoutUrl,
  }));
  handler('copy-coach-excerpt', (text) => {
    if (typeof text !== 'string' || !text.length || text.length > excerptLimit)
      throw new Error('Invalid coaching excerpt');
    return clipboard.writeText(text);
  });
  handler('open-pro-question', (id) => {
    if (typeof id !== 'string') throw new Error('Invalid question ID');
    const { problems, designProblems } = service.snapshot();
    const design = designProblems.some((q) => q.id === id && q.tier === 'pro');
    if (!design && !problems.some((q) => q.id === id && q.tier === 'pro'))
      throw new Error('Select a Pro question from the library.');
    const url = new URL('https://armandsyah.github.io/interview-mcp/practice/');
    if (design) url.pathname += 'design/';
    url.hash = encodeURIComponent(id);
    return shell.openExternal(url.href);
  });
  handler('open-provider-chat', (provider) => shell.openExternal(providerChatUrl(provider)));
  handler('checkout', async () => {
    const url = new URL(trust.checkoutUrl);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !(
        url.hostname.endsWith('.lemonsqueezy.com') ||
        ['buy.stripe.com', 'checkout.stripe.com'].includes(url.hostname)
      )
    )
      throw new Error('A supported hosted checkout is not configured');
    await shell.openExternal(url.href);
  });
  handler('install-pack', async () => {
    if (!trust.contentPublicKey)
      throw new Error('Content signing is not configured in this preview build');
    if (service.snapshot().busy) throw new Error('Wait for the current operation');
    const result = await dialogDecision(() =>
      dialog.showOpenDialog(window!, {
        title: 'Select your signed content pack and license',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Signed JSON', extensions: ['json'] }],
      }),
    );
    if (!result || result.canceled) return;
    if (result.filePaths.length !== 2)
      throw new Error('Select exactly one signed pack file and its signed license file');
    const selected = [];
    for (const path of result.filePaths) {
      if ((await stat(path)).size > 24_000_000) throw new Error('Signed package is too large');
      const json = await readFile(path, 'utf8');
      const envelope = JSON.parse(json) as { payload?: unknown };
      if (typeof envelope.payload !== 'string') throw new Error('Not a signed package or license');
      const payload = JSON.parse(
        Buffer.from(envelope.payload, 'base64').toString('utf8'),
      ) as Record<string, unknown>;
      selected.push({ json, license: 'license_id' in payload });
    }
    const pack = selected.find((item) => !item.license),
      license = selected.find((item) => item.license);
    if (!pack || !license) throw new Error('Select one pack and one license');
    await service.installContentPack(pack.json, license.json);
  });
  handler('mode', (mode) => service.setMode(z.enum(['coding', 'design']).parse(mode)));
  handler('design-start', (value, fresh) =>
    service.startDesign(id.parse(value), z.boolean().parse(fresh)),
  );
  handler('design-activate', (value) => service.activateDesign(z.string().uuid().parse(value)));
  handler('design-library-load', (value) =>
    service.loadDesignLibrary(
      z
        .string()
        .regex(/^[a-f0-9]{24}$/)
        .parse(value),
    ),
  );
  handler('design-library-save', (value, library) =>
    service.saveDesignLibrary(
      z
        .string()
        .regex(/^[a-f0-9]{24}$/)
        .parse(value),
      library as Parameters<WorkbenchService['saveDesignLibrary']>[1],
    ),
  );
  handler('design-load', (value) => service.loadDesignDraft(z.string().uuid().parse(value)));
  handler('design-save', (value, draft) =>
    service.saveDesignDraft(
      z.string().uuid().parse(value),
      draft as Parameters<WorkbenchService['saveDesignDraft']>[1],
    ),
  );
  handler('design-checkpoint', (label) =>
    service.checkpointDesign(z.string().min(1).max(80).parse(label)),
  );
  handler('design-history', () => service.designCheckpoints());
  handler('design-restore', (value) =>
    service.restoreDesignCheckpoint(z.string().uuid().parse(value)),
  );
  handler('design-review', () => service.reviewDesign());
  handler('design-hint', () => service.designHint());
  handler('design-finish', () => service.finishDesign());
  handler('design-export', async (value, bytes) => {
    const format = z.enum(['excalidraw', 'workspace', 'png']).parse(value);
    let data: string | Uint8Array;
    if (format === 'png') {
      if (
        !(bytes instanceof Uint8Array) ||
        bytes.byteLength > 20_000_000 ||
        !Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      )
        throw new Error('Invalid PNG export');
      data = bytes;
    } else data = await service.designExport(format);
    const extension = format === 'workspace' ? 'json' : format;
    const result = await dialogDecision(() =>
      dialog.showSaveDialog(window!, {
        title: 'Export your design',
        defaultPath: `my-design.${extension}`,
        filters: [{ name: 'Design export', extensions: [extension] }],
      }),
    );
    if (!result || result.canceled || !result.filePath) return null;
    await writeExport(result.filePath, data);
    return result.filePath;
  });
  handler('offline-mode', (enabled) => service.setOfflineMode(z.boolean().parse(enabled)));
  handler('reconnect', () => service.reconnect());
  const sessionId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}(?::[a-z]+)?$/);
  handler('start', (value, language) =>
    service.startProblem(
      id.parse(value),
      z.string().refine(isLanguage).optional().parse(language) as
        keyof typeof languages | undefined,
    ),
  );
  handler('activate', (value) => service.activateProblem(sessionId.parse(value)));
  handler('save', (value, code) =>
    service.saveCode(sessionId.parse(value), z.string().max(100_000).parse(code)),
  );
  handler('record-prediction', (runId, answer) =>
    service.recordPrediction(
      z.string().uuid().parse(runId),
      z.string().max(2000).optional().parse(answer),
    ),
  );
  handler('save-custom-input', (workspaceId, attemptId, input) =>
    service.saveCustomInput(
      z
        .string()
        .regex(/^[a-f0-9]{24}$/)
        .parse(workspaceId),
      z.string().min(1).max(128).parse(attemptId),
      z.string().max(100_000).parse(input),
    ),
  );
  handler('run-custom-case', (input, trace) =>
    service.runCustomCase(
      z.string().max(100_000).parse(input),
      z.boolean().optional().parse(trace),
    ),
  );
  handler('cancel-custom-case', () => service.cancelCustomCase());
  handler('run', (submit) => service.runTests(z.boolean().parse(submit)));
  handler('hint', () => service.hint());
  handler('chat', (text) => service.chat(z.string().min(1).max(8000).parse(text)));
  handler('grade', () => service.grade());
  handler('cancel', (chatId) => service.cancelChat(z.string().uuid().optional().parse(chatId)));
  handler('approve', (value, allow) =>
    service.approve(z.string().uuid().parse(value), z.boolean().parse(allow)),
  );
  handler('settings', (settings) =>
    service.updateSettings(settings as Parameters<WorkbenchService['updateSettings']>[0]),
  );
  handler('clear-chat', () => service.clearChat());
  handler('close-ready', (saved) => {
    if (!closeRequested) return;
    if (!z.boolean().parse(saved)) {
      closeRequested = false;
      return;
    }
    if (closeCommit) return closeCommit;
    finalizingClose = true;
    onlineInterview.cancelBrowserSignIn();
    closeCommit = (async () => {
      try {
        await initialization;
        while (pendingRequests.size) await Promise.allSettled([...pendingRequests]);
        await service.prepareClose();
        draftFlushed = true;
        window?.close();
      } catch (error) {
        finalizingClose = false;
        closeRequested = false;
        throw error;
      } finally {
        closeCommit = null;
      }
    })();
    return closeCommit;
  });
  handler('corpus', async () => {
    const result = await dialogDecision(() =>
      dialog.showOpenDialog(window!, {
        title: 'Select exported runtime questions',
        properties: ['openDirectory'],
      }),
    );
    return !result || result.canceled ? null : result.filePaths[0];
  });
  handler('export', async () => {
    const snapshot = service.snapshot();
    const session = snapshot.sessions.find((item) => sessionKey(item) === snapshot.activeProblemId);
    if (!session) throw new Error('Open a problem first');
    const result = await dialogDecision(() =>
      dialog.showSaveDialog(window!, {
        title: 'Export your solution',
        defaultPath: `${session.problem.id}-${solutionFile(session.language)}`,
        filters: [
          {
            name: languages[session.language ?? 'python'][0],
            extensions: [languages[session.language ?? 'python'][1]],
          },
        ],
      }),
    );
    if (!result || result.canceled || !result.filePath) return null;
    await writeExport(result.filePath, session.code);
    return result.filePath;
  });
  let initialized!: () => void;
  initialization = new Promise<void>((resolve) => {
    initialized = resolve;
  });
  const startupRetryDelays = [100, 400];
  let automaticRetries = 0;
  try {
    while (!rendererLoaded && !window.isDestroyed()) {
      try {
        await window.loadURL(devUrl || 'interview://workbench/index.html');
        rendererLoaded = true;
      } catch (error) {
        if (window.isDestroyed() || closeRequested) return;
        // Chromium can reject consecutive local navigations during the first few frames.
        if (
          !devUrl &&
          automaticRetries < startupRetryDelays.length &&
          (error as NodeJS.ErrnoException).code === 'ERR_UNEXPECTED'
        ) {
          await delay(startupRetryDelays[automaticRetries++]);
          continue;
        }
        window.show();
        const startupWindow = window;
        let onClosed!: () => void;
        const closed = new Promise<null>((resolve) => {
          onClosed = () => resolve(null);
          startupWindow.once('closed', onClosed);
        });
        const result = await Promise.race([
          closed,
          dialog.showMessageBox(startupWindow, {
            type: 'error',
            title: 'Cannot load the workspace page',
            message: 'The workspace page did not load. Your saved data did not change.',
            buttons: ['Retry', 'Close'],
            defaultId: 0,
            cancelId: 1,
          }),
        ]).finally(() => startupWindow.removeListener('closed', onClosed));
        if (!result || window.isDestroyed()) return;
        if (result.response !== 0) {
          window.close();
          return;
        }
      }
    }
    if (window.isDestroyed()) return;
    window.show();
    await service.initialize(startupController.signal, findLocalCoach, !net.isOnline());
  } catch (error) {
    const choice = await dialogDecision(() =>
      dialog.showMessageBox(window!, {
        type: 'error',
        title: 'Cannot open workspace',
        ...(!store.isLoaded && {
          buttons: ['Close', 'Recover drafts from backup…'],
          defaultId: 0,
          cancelId: 0,
          detail:
            'Choose your own backup to start a separate offline profile on the next launch. Workbench restores code and designs as new attempts. Grades, chats and checkpoints stay in the backup.',
        }),
        message:
          error instanceof Error
            ? error.message
            : 'Startup failed. Your saved workspace was not overwritten.',
      }),
    );
    if (store.isLoaded || !choice) return;
    if (choice.response === 1) {
      const file = await dialogDecision(() =>
        dialog.showOpenDialog(window!, {
          title: 'Choose your Workbench backup',
          defaultPath: join(store.root, 'backups'),
          properties: ['openFile'],
          filters: [{ name: 'Workbench backup', extensions: ['json'] }],
        }),
      );
      if (file && !file.canceled && file.filePaths[0]) {
        let message: string;
        try {
          const result = await recoverDrafts(
            store.root,
            file.filePaths[0],
            root,
            backend,
            vault,
            startupController.signal,
          );
          message = result.destination
            ? `Reopen Workbench to use the new offline profile.
${result.destination}

Drafts recovered: ${result.restored}. Drafts unavailable in the local catalog: ${result.skipped}.
The original profile and backup did not change.`
            : 'This backup has no drafts or library items available offline. Your profile did not change.';
        } catch {
          message =
            'Cannot recover these drafts. Check your backup, free disk space and local installation. Your original profile and backup did not change.';
        }
        await dialogDecision(() =>
          dialog.showMessageBox(window!, {
            title: 'Draft recovery',
            message,
            buttons: ['Close'],
          }),
        );
      }
    }
    if (!closeRequested) window?.close();
  } finally {
    initialized();
  }
});
