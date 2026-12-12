import { expect, test, type ElectronApplication } from '@playwright/test';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { connectedStatus } from '../published-catalog';
import { launchFullDesignWorkspace as launch } from '../e2e/desktop';
import { expectBundledCatalog, gradeBundledPython } from '../e2e/bundled-python';
import { pasteAccountDraft } from '../e2e/account-fixture';

const execute = promisify(execFile);

test('the Windows installer preserves practice after removal and reinstallation', async () => {
  expect(process.platform, 'NSIS installation is available only on Windows').toBe('win32');
  expect(process.env.GITHUB_ACTIONS, 'Use a temporary GitHub runner').toBe('true');
  expect(process.env.RUNNER_ENVIRONMENT, 'A GitHub-hosted runner is necessary').toBe(
    'github-hosted',
  );
  const installer = process.env.INTERVIEW_DESKTOP_INSTALLER;
  expect(installer, 'Select the generated NSIS executable').toBeTruthy();
  expect(process.env.APPDATA, 'Windows must supply its application-data directory').toBeTruthy();
  const root = await mkdtemp(join(tmpdir(), 'interview-nsis-'));
  const destination = join(root, 'Interview Workbench');
  const data = join(root, 'Practice data');
  await mkdir(data);
  const setup = join(root, 'setup.exe');
  await copyFile(installer!, setup);
  const executable = join(destination, 'Interview Workbench.exe');
  const uninstaller = join(destination, 'Uninstall Interview Workbench.exe');
  const markers: string[] = [];
  for (const name of ['Interview Workbench', 'interview-workbench']) {
    const folder = join(process.env.APPDATA!, name);
    expect(
      existsSync(folder),
      `The disposable profile must have no previous data at ${folder}`,
    ).toBe(false);
    await mkdir(folder);
    const marker = join(folder, 'installer-retention-probe.txt');
    await writeFile(marker, 'Keep application data after removal.');
    markers.push(marker);
  }
  async function nsis(action: 'install' | 'uninstall') {
    await execute(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-File',
        resolve('scripts/windows-installer-action.ps1'),
        '-Action',
        action,
        '-Executable',
        action === 'install' ? setup : uninstaller,
        '-Destination',
        destination,
        '-TestRoot',
        root,
      ],
      { timeout: 90_000, windowsHide: true },
    );
  }
  const firewallId = randomUUID();
  async function firewall(action: 'Block' | 'Remove') {
    await execute(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        resolve('scripts/windows-offline-test.ps1'),
        '-Action',
        action,
        '-TestId',
        firewallId,
        '-Destination',
        destination,
      ],
      { timeout: 45_000, windowsHide: true },
    );
  }
  async function launchOffline() {
    const searchPath = process.env.PATH;
    try {
      // Only Windows system programs are on PATH during first launch and after reinstall.
      process.env.PATH = join(process.env.SystemRoot!, 'System32');
      return await launch(data, '', undefined, 'bundled');
    } finally {
      process.env.PATH = searchPath;
    }
  }
  async function retained() {
    for (const marker of markers)
      expect(await readFile(marker, 'utf8'), `Removal must retain ${marker}`).toBe(
        'Keep application data after removal.',
      );
  }
  let app: ElectronApplication | undefined;
  let needsCleanup = false;
  let firewallStarted = false;
  const previousExecutable = process.env.INTERVIEW_DESKTOP_EXECUTABLE;
  const previousPython = process.env.INTERVIEW_DESKTOP_PYTHON;
  process.env.INTERVIEW_DESKTOP_EXECUTABLE = executable;
  process.env.INTERVIEW_DESKTOP_PYTHON = join(root, 'host-python-must-not-be-used.exe');
  try {
    needsCleanup = true;
    await nsis('install');
    expect((await stat(executable)).isFile()).toBe(true);
    firewallStarted = true;
    await firewall('Block');
    app = await launchOffline();
    let page = await app.firstWindow();
    await expectBundledCatalog(page);
    const runtime = await app.evaluate(({ app, net }) => ({
      systemOnline: net.isOnline(),
      packaged: app.isPackaged,
      architecture: process.arch,
      resources: process.resourcesPath,
    }));
    expect(runtime).toMatchObject({ packaged: true, architecture: 'x64' });
    expect(relative(destination, runtime.resources)).toBe('resources');
    expect((await page.evaluate(() => window.interview.snapshot())).settings).toMatchObject({
      provider: 'disabled',
      offlineMode: !runtime.systemOnline,
    });
    await app.context().setOffline(true);
    const code = await gradeBundledPython(page);
    if (runtime.systemOnline) {
      await page.getByRole('button', { name: 'Practice offline', exact: true }).click();
    }
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a URL Shortener/ })
      .first()
      .click();
    const notes = 'Keep this design requirement after installer removal and reinstallation.';
    await page.getByRole('textbox', { name: 'Requirements', exact: true }).fill(notes);
    await page.getByRole('button', { name: '+ Client', exact: true }).click();
    const selected = await page.evaluate(() => window.interview.snapshot());
    const draftPath = join(
      data,
      'design',
      selected.workspaceId,
      selected.activeDesignSessionId!,
      'draft.json',
    );
    await app.close();
    app = undefined;
    const workspace = await readFile(join(data, 'workspace.json'));
    const draft = await readFile(draftPath);
    await nsis('uninstall');
    needsCleanup = false;
    await expect
      .poll(() => existsSync(executable), { message: 'Uninstall must remove the app executable' })
      .toBe(false);
    expect(await readFile(join(data, 'workspace.json'))).toEqual(workspace);
    expect(await readFile(draftPath)).toEqual(draft);
    await retained();

    needsCleanup = true;
    await nsis('install');
    expect(await readFile(join(data, 'workspace.json'))).toEqual(workspace);
    expect(await readFile(draftPath)).toEqual(draft);
    await firewall('Block');
    app = await launchOffline();
    await app.context().setOffline(true);
    page = await app.firstWindow();
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('textbox', { name: 'Requirements', exact: true })).toHaveValue(
      notes,
      { timeout: 20_000 },
    );
    const restored = await page.evaluate(
      (id) => window.interview.loadDesignDraft(id),
      selected.activeDesignSessionId!,
    );
    const savedDraft = JSON.parse(draft.toString());
    expect(restored.notes).toEqual(savedDraft.notes);
    expect(restored.scene.elements).toEqual(savedDraft.scene.elements);
    await page.getByRole('button', { name: 'Coding', exact: true }).click();
    await expect(page.getByTestId('code-editor')).toBeVisible();
    expect((await page.evaluate(() => window.interview.snapshot())).sessions[0]).toMatchObject({
      code,
      submitted: true,
    });
    await pasteAccountDraft(page, code + '# Run again after reinstallation.\n');
    expect((await page.evaluate(() => window.interview.snapshot())).sessions[0].resultStale).toBe(
      true,
    );
    await page.getByRole('button', { name: 'Run tests', exact: true }).click();
    await expect
      .poll(
        async () => {
          const state = await page.evaluate(() => window.interview.snapshot());
          return (
            !state.busy && !state.sessions[0].resultStale && state.sessions[0].result?.all_passed
          );
        },
        { timeout: 45_000 },
      )
      .toBe(true);
    await expect(page.getByText('6 of 6 tests passed')).toBeVisible();
    await page.getByRole('button', { name: 'Return to previous connection', exact: true }).click();
    await expect(page.getByText(connectedStatus)).toBeVisible({ timeout: 20_000 });
    await app.close();
    app = undefined;
    await nsis('uninstall');
    needsCleanup = false;
    await expect.poll(() => existsSync(executable)).toBe(false);
    await retained();
  } finally {
    await app?.close().catch(() => {});
    if (needsCleanup && existsSync(uninstaller))
      await nsis('uninstall').catch(async (error) => {
        await test.info().attach('installer-cleanup-error', {
          body: String(error),
          contentType: 'text/plain',
        });
      });
    if (firewallStarted) await firewall('Remove');
    if (previousExecutable === undefined) delete process.env.INTERVIEW_DESKTOP_EXECUTABLE;
    else process.env.INTERVIEW_DESKTOP_EXECUTABLE = previousExecutable;
    if (previousPython === undefined) delete process.env.INTERVIEW_DESKTOP_PYTHON;
    else process.env.INTERVIEW_DESKTOP_PYTHON = previousPython;
  }
});
