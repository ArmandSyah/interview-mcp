import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { launch } from '../e2e/desktop';
import { pasteAccountDraft } from '../e2e/account-fixture';

const execute = promisify(execFile);
const question = '0002-peak-signal-window';
const title = 'Maximum Sum of Consecutive Readings';
const solution =
  'def peak_signal_window(signals, size):\n' +
  '    return max(sum(signals[i:i + size]) for i in range(len(signals) - size + 1))\n';
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('two Windows installers preserve the saved question and refresh its worked examples', async ({}, info) => {
  expect(process.platform).toBe('win32');
  expect(process.env.RUNNER_ENVIRONMENT).toBe('github-hosted');
  const root = await mkdtemp(join(tmpdir(), 'interview-nsis-upgrade-'));
  const installation = join(root, 'Interview Workbench');
  const data = join(root, 'Practice data');
  await mkdir(data);
  process.env.INTERVIEW_DESKTOP_EXECUTABLE = join(installation, 'Interview Workbench.exe');
  process.env.INTERVIEW_DESKTOP_PYTHON = join(root, 'no-external-python.exe');
  const archive = join(installation, 'resources', 'app.asar');

  async function install(directory: string, commit: string, run: string) {
    const meta = JSON.parse(await readFile(join(directory, 'build-info.json'), 'utf8'));
    expect(meta).toMatchObject({
      sourceCommit: commit,
      workflowRun: run,
      architecture: 'x64',
      platform: 'windows',
    });
    if (run === '46656781487')
      expect(meta.sha256).toBe('2174cabf505b4041adfdcd43d756904c54d48fb67fdf709e4be6d3f4c8398d1b');
    expect(meta.installer).toBe(basename(meta.installer));
    const executable = join(root, run + '-setup.exe');
    await copyFile(join(directory, meta.installer), executable);
    expect(digest(await readFile(executable))).toBe(meta.sha256);
    await execute(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        resolve('scripts/windows-installer-action.ps1'),
        '-Action',
        'install',
        '-Executable',
        executable,
        '-Destination',
        installation,
        '-TestRoot',
        root,
      ],
      { timeout: 90_000 },
    );
    return {
      commit,
      run,
      version: meta.version,
      installerSHA256: meta.sha256,
      archiveSHA256: digest(await readFile(archive)),
    };
  }

  let app: ElectronApplication | undefined;
  let page: Page | undefined;
  async function open() {
    app = await launch(data, '', undefined, 'bundled');
    const runtime = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      resources: process.resourcesPath,
    }));
    expect(runtime.packaged).toBe(true);
    expect(relative(installation, runtime.resources)).toBe('resources');
    const window = await app.firstWindow();
    await expect(window.getByText('MCP connected · 370 problems')).toBeVisible({ timeout: 45_000 });
    page = window;
    return window;
  }
  const snapshot = (window: Page) => window.evaluate(() => window.interview.snapshot());
  async function screenshot(window: Page, name: string) {
    await window.waitForTimeout(3000);
    await window.screenshot({ path: info.outputPath(name + '.png') });
  }
  async function run(window: Page) {
    await window.getByRole('button', { name: 'Run tests', exact: true }).click();
    await expect
      .poll(
        async () => {
          const state = await snapshot(window);
          return (
            !state.busy &&
            !state.sessions[0]?.examplesUpdated &&
            state.sessions[0]?.result?.tests_passed
          );
        },
        { timeout: 50_000 },
      )
      .toBe(6);
    await expect(window.getByText('6 of 6 tests passed')).toBeVisible();
  }

  try {
    const previous = await install(
      process.env.PREVIOUS_INSTALL!,
      // This PR merge and head 3637aac have the same complete Git tree.
      '94e3501f2d111142ef5a4dd31682721c28c3e40a',
      '46656781487',
    );
    let window = await open();
    expect((await snapshot(window)).sessions).toHaveLength(0);
    await window.getByRole('textbox', { name: 'Search problems' }).fill(title);
    await window.locator('.problem-card').filter({ hasText: title }).click();
    await pasteAccountDraft(window, solution);
    await run(window);
    const original = (await snapshot(window)).sessions[0];
    expect(original.problem.id).toBe(question);
    expect(original.code).toBe(solution);
    expect(original.result?.tests).toHaveLength(6);
    expect(original.description).not.toContain('### Example 2');
    await screenshot(window, '01-before-upgrade');
    await app!.close();
    app = undefined;
    const updated = await install(
      process.env.UPDATED_INSTALL!,
      '07fb0e35d99f58357a4ca8d0fed3420cfa975b3c',
      '46674924767',
    );
    expect(updated.archiveSHA256).not.toBe(previous.archiveSHA256);
    window = await open();
    const loaded = await snapshot(window);
    expect(loaded.activeProblemId).toBe(question);
    expect(loaded.sessions).toHaveLength(1);
    const restored = loaded.sessions[0];
    expect(restored).toMatchObject({
      attemptId: original.attemptId,
      code: solution,
      result: original.result,
      submitted: original.submitted,
      hintDepth: original.hintDepth,
      updatedAt: original.updatedAt,
      examplesUpdated: true,
    });
    const reader = window.getByRole('article', { name: title });
    await expect(
      reader.getByText('The worked examples have changed.', { exact: false }),
    ).toBeVisible();
    await screenshot(window, '02-after-upgrade');
    await window.getByRole('button', { name: 'problem.md', exact: true }).click();
    const document = window.locator('article.problem-description').last();
    const headings = document.getByRole('heading', { name: /^Example [0-9]+$/ });
    await expect(headings).toHaveText(['Example 1', 'Example 2', 'Example 3']);
    await document
      .getByRole('heading', { name: 'Examples', exact: true })
      .evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await screenshot(window, '03-expanded-examples');
    await window.getByRole('button', { name: 'solution.py', exact: true }).click();
    await run(window);
    await expect(
      window.getByText('The worked examples have changed.', { exact: false }),
    ).toHaveCount(0);
    const rerun = (await snapshot(window)).sessions[0];
    expect(rerun.attemptId).toBe(original.attemptId);
    expect(rerun.code).toBe(solution);
    expect(rerun.result?.tests).toHaveLength(6);
    await screenshot(window, '04-after-rerun');
    await app!.close();
    app = undefined;
    window = await open();
    const reopened = (await snapshot(window)).sessions[0];
    expect(reopened.code).toBe(solution);
    expect(reopened.attemptId).toBe(original.attemptId);
    expect(reopened.examplesUpdated).toBeFalsy();
    expect(reopened.result?.tests_passed).toBe(6);
    const evidence = {
      previous: {
        ...previous,
        pullRequestHead: '3637aacd3967b553ec55f1006189fb055ff6d354',
        sourceTree: 'a6b5f817103f47b3664f530366fcc01f44a663d2',
      },
      updated,
      question,
      attemptId: original.attemptId,
      retainedGrades: restored.result?.tests.length,
      workedExamples: 3,
      rerunPassed: rerun.result?.tests_passed,
      noticeClearedOnRestart: true,
    };
    await writeFile(info.outputPath('upgrade.json'), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence));
  } catch (error) {
    await page
      ?.screenshot({ path: info.outputPath('failure.png'), timeout: 4_000 })
      .catch(() => {});
    throw error;
  } finally {
    await app?.close().catch(() => {});
  }
});
