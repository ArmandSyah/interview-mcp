import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalStore } from '../../src/main/storage';
import { languages, solutionFile } from '../../src/shared/languages';
import { pistonPackages } from '../../src/shared/piston-runtimes';
import { pasteAccountDraft } from './account-fixture';
import { launch } from './desktop';
import { gateIpc } from './ipc-gate';

type Program = { language: string; files: { name?: string; content: string }[] };
function draftSource(request: Program) {
  // TypeScript custom runs send the source map helper before the solution.
  return request.files.length === 1
    ? request.files[0].content
    : request.files.find((file) => file.name === 'file0.code')!.content;
}

async function localPistonFixture() {
  test.skip(
    !!process.env.INTERVIEW_DESKTOP_EXECUTABLE,
    'Source test uses a loopback Piston fixture.',
  );
  const data = await mkdtemp(join(tmpdir(), 'iw-custom-'));
  const requests: Program[] = [];
  const server = createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/api/v2/runtimes') {
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify(
          Object.entries(pistonPackages).map(([language, pkg]) => ({
            language,
            version: pkg.version,
          })),
        ),
      );
      return;
    }
    let body = '';
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    requests.push(payload);
    const line = draftSource(payload).split('\n').indexOf('fixture_error') + 1;
    const location =
      payload.language === 'python'
        ? `File "solution.py", line ${line}, in solve`
        : `${solutionFile(payload.language)}:${line}:1`;
    response.setHeader('Content-Type', 'application/json');
    response.end(
      JSON.stringify({
        run: {
          code: line ? 1 : 0,
          stdout: payload.language + ' trace\n__INTERVIEW_MCP_RESULT__\n[[123, 456]]\n',
          stderr: line ? location + ' Fixture failure' : '',
          wall_time: 2,
        },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const store = new LocalStore(data);
    await store.load();
    store.state.settings.pistonUrl = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    await store.persist();
    return { server, requests, data };
  } catch (error) {
    server.close();
    throw error;
  }
}

test('the desktop sidecar runs and reruns saved inputs in every language without saving a grade', async () => {
  const { server, requests, data } = await localPistonFixture();
  try {
    const app = await launch(data);
    try {
      const page = await app.firstWindow();
      await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
      await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
      for (const [id, [label]] of Object.entries(languages)) {
        await page.getByRole('combobox', { name: 'Solution language' }).selectOption(id);
        const input = page.getByRole('textbox', { name: label + ' solution editor' });
        await input.press('ControlOrMeta+a');
        await page.keyboard.insertText('first_line\nfixture_error');
        await expect(page.locator('#runner-note')).toContainText('Local Piston · ' + label + ' ');
        await page.getByLabel('Function arguments as a JSON array').fill('[[[123,456]],9]');
        await page.getByRole('button', { name: 'Run custom input' }).click();
        await expect(page.locator('.custom-case .test-detail')).toContainText(id + ' trace');
        const marker = page.locator('.monaco-editor .squiggly-error');
        await expect(marker).toBeVisible();
        await input.press('ArrowUp');
        await input.press('F8');
        await expect(page.locator('.monaco-editor .zone-widget')).toContainText('Fixture failure');
        await expect(page.locator('.monaco-editor .active-line-number')).toHaveText('2');
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Go to line 2' }).click();
        await expect(input).toBeFocused();
        await input.press('ControlOrMeta+a');
        await page.keyboard.insertText('corrected_draft');
        await expect(marker).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Go to line 2' })).toHaveCount(0);
        expect(requests.at(-1)?.language).toBe(id);
        expect(draftSource(requests.at(-1)!)).toMatch(/123L?, 456/);
        const editable = page.getByLabel('Function arguments as a JSON array');
        await editable.fill('[[[999,1000]],1]');
        const count = requests.length;
        await page.getByRole('button', { name: 'Rerun saved input' }).click();
        await expect.poll(() => requests.length).toBe(count + 1);
        await expect(page.getByRole('button', { name: 'Run custom input' })).toBeEnabled();
        await expect(marker).toHaveCount(0);
        await expect(editable).toHaveValue('[[[999,1000]],1]');
        expect(requests.at(-1)?.language).toBe(id);
        expect(draftSource(requests.at(-1)!)).toMatch(/123L?, 456/);
        const snapshot = await page.evaluate(() => window.interview.snapshot());
        expect(snapshot.sessions.every((s) => s.result === null && !s.submitted)).toBe(true);
      }
      expect(requests).toHaveLength(16);
      const input = page.getByRole('textbox', { name: 'TypeScript solution editor' });
      await input.press('ControlOrMeta+a');
      await page.keyboard.insertText('// newer draft');
      await expect(page.getByText('This result belongs to an earlier draft.')).toBeVisible();
    } finally {
      await app.close();
    }
  } finally {
    server.close();
  }
});

test('rerunning a graded case preserves the separate argument draft in all eight languages', async () => {
  const { server, requests, data } = await localPistonFixture();
  const drafts = new Map<string, string>();
  let app: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    app = await launch(data);
    let page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    const editable = page.getByLabel('Function arguments as a JSON array');
    for (const [language, [label]] of Object.entries(languages)) {
      await page.getByRole('combobox', { name: 'Solution language' }).selectOption(language);
      await expect(page.locator('#runner-note')).toContainText('Local Piston · ' + label + ' ');
      await expect(editable).toHaveValue('');
      const draft = '[[[7, 8]], ' + drafts.size + ']';
      drafts.set(language, draft);
      await editable.fill(draft);
      await page.getByRole('button', { name: 'Run tests', exact: true }).click();
      const rerun = page
        .locator('.test-case.failed')
        .first()
        .getByRole('button', { name: 'Rerun this input' });
      await expect(rerun).toBeEnabled();
      const session = async () =>
        (await page.evaluate(() => window.interview.snapshot())).sessions.find(
          (s) => s.language === language,
        )!;
      const graded = await session();
      const failed = graded.result!.tests.find((t) => !t.passed)!;
      const count = requests.length;
      await rerun.click();
      await expect(editable).toHaveValue(draft);
      await expect(page.locator('.custom-case .test-detail')).toContainText(
        JSON.stringify(failed.input),
      );
      await expect(page.locator('.custom-case .test-detail')).toContainText(
        JSON.stringify(failed.expected),
      );
      expect(requests).toHaveLength(count + 1);
      expect(requests.at(-1)?.language).toBe(language);
      expect(await session()).toMatchObject({
        runId: graded.runId,
        result: graded.result,
        submitted: false,
        customRun: { input: JSON.stringify(failed.input), code: graded.code },
      });
    }
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    for (const [language, draft] of drafts) {
      await page.getByRole('combobox', { name: 'Solution language' }).selectOption(language);
      await expect(page.getByLabel('Function arguments as a JSON array')).toHaveValue(draft);
    }
  } finally {
    server.close();
    await app?.close();
  }
});

test('a newer unfinished argument edit survives an earlier save, navigation and restart', async () => {
  const data = await mkdtemp(join(tmpdir(), 'iw-input-save-'));
  let app = await launch(data);
  let gate: Awaited<ReturnType<typeof gateIpc>> | undefined;
  try {
    let page = await app.firstWindow();
    await expect(page.locator('.statusbar')).toContainText(
      /MCP connected · 5 problems|Practicing offline/,
      { timeout: 20_000 },
    );
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    const editable = page.getByLabel('Function arguments as a JSON array');
    gate = await gateIpc(app, 'save-custom-input');
    await editable.fill('[[[1,2]],1]');
    await expect.poll(() => gate!.calls()).toHaveLength(1);
    await page.getByRole('combobox', { name: 'Solution language' }).selectOption('rust');
    const latest = '[[[10, 20]], ';
    await editable.fill(latest);
    await gate.release(0);
    await expect.poll(() => gate!.calls()).toHaveLength(2);
    await expect(editable).toHaveValue(latest);
    await gate.restore();
    gate = undefined;
    await expect(page.getByRole('textbox', { name: 'Rust solution editor' })).toBeAttached();
    await expect(editable).toHaveValue('');
    await page.getByRole('combobox', { name: 'Solution language' }).selectOption('python');
    await expect(editable).toHaveValue(latest);
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(page.locator('.statusbar')).toContainText(
      /MCP connected · 5 problems|Practicing offline/,
      { timeout: 20_000 },
    );
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    await expect(page.getByLabel('Function arguments as a JSON array')).toHaveValue(latest);
  } finally {
    await gate?.restore();
    await app.close();
  }
});

test('the installed Python sandbox links a runtime error, then reruns the same input offline', async () => {
  test.skip(!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Requires the installed Python runtime');
  const directory = await mkdtemp(join(tmpdir(), 'iw-custom-offline-'));
  let app = await launch(directory);
  try {
    await app.context().setOffline(true);
    const page = await app.firstWindow();
    await expect(page.locator('.statusbar')).toContainText(
      /MCP connected · 5 problems|Practicing offline/,
      { timeout: 20_000 },
    );
    if (!(await page.evaluate(() => window.interview.snapshot())).settings.offlineMode) {
      await page.getByRole('button', { name: 'Practice offline', exact: true }).click();
    }
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    await expect(page.locator('.custom-case')).toContainText('Bundled Python');
    const editor = page.getByRole('textbox', { name: 'Python solution editor' });
    await pasteAccountDraft(page, 'def merge_delivery_holds(holds, grace_days):\n    return 1 / 0');
    const input = page.getByLabel('Function arguments as a JSON array');
    await input.fill('[[[123,456]],9]');
    const run = page.getByRole('button', { name: 'Run custom input' });
    await run.click();
    await expect(page.locator('.custom-case')).toContainText('ZeroDivisionError', {
      timeout: 20_000,
    });
    await page.getByRole('button', { name: 'Go to line 2' }).click();
    await expect(editor).toBeFocused();
    const corrected = [
      'def merge_delivery_holds(holds, grace_days):',
      '    end = holds[0][1]',
      '    end += grace_days',
      '    return holds if holds[0][0] <= end else []',
    ].join('\n');
    await pasteAccountDraft(page, corrected);
    await expect(page.getByText('This result belongs to an earlier draft.')).toBeVisible();
    await expect(input).toHaveValue('[[[123,456]],9]');
    await run.click();
    await expect(page.locator('.custom-case')).toContainText('Actual', { timeout: 20_000 });
    const saved = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
    expect(saved.customRun?.code).toBe(corrected);
    expect(JSON.parse(saved.customRun!.output)).toEqual([[123, 456]]);
    expect(saved.result).toBeNull();
    expect(saved.submitted).toBe(false);

    await test.step('Step through one offline run without changing the saved result', async () => {
      const debugInput = '[[[111,450]],15]';
      await input.fill(debugInput);
      const debug = await gateIpc(app, 'run-custom-case');
      try {
        await page.getByRole('button', { name: 'Debug custom input' }).click();
        await expect.poll(debug.calls).toEqual([[debugInput, true]]);
        await debug.release(0);
        const first = page.getByText(/\bStep 1 of \d+\b/);
        await expect(first).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText(/\bLine 2\b/)).toBeVisible();
        const locals = page.getByRole('table', { name: 'Local variables' });
        const end = locals.getByRole('row').filter({ has: page.getByText('end', { exact: true }) });
        await expect(locals).toBeVisible();
        await expect(end).toHaveCount(0);
        await page.getByRole('button', { name: 'Step forward' }).click();
        await expect(page.getByText(/\bLine 3\b/)).toBeVisible();
        await expect(end.getByRole('cell', { name: '450', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Step back' }).click();
        await expect(first).toBeVisible();
        await expect(end).toHaveCount(0);
        await page.getByRole('spinbutton', { name: 'Breakpoint line' }).fill('4');
        await page.getByRole('button', { name: 'Continue to breakpoint' }).click();
        await expect(page.getByText(/\bLine 4\b/)).toBeVisible();
        await expect(end.getByRole('cell', { name: '465', exact: true })).toBeVisible();
        const highlight = page.locator('.monaco-editor .debug-current-line');
        await expect(highlight).toBeVisible();
        if (process.env.DEBUGGER_SCREENSHOT) {
          await page.screenshot({ path: process.env.DEBUGGER_SCREENSHOT });
        }
        await page.getByRole('button', { name: 'Close debugger' }).click();
        await expect(highlight).toHaveCount(0);
        await expect(locals).toHaveCount(0);
        await expect(page.getByText(/\bStep \d+ of \d+\b/)).toHaveCount(0);
        expect(await debug.calls()).toHaveLength(1);
        await expect(input).toHaveValue(debugInput);
        const session = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
        expect(session.code).toBe(corrected);
        expect(session.customRun).toEqual(saved.customRun);
        expect(session.result).toBeNull();
        expect(session.submitted).toBe(false);
        expect(session.runId).toBe(saved.runId);
      } finally {
        await debug.restore();
      }
    });

    // A failed run on a new input must not relabel the last successful result.
    await pasteAccountDraft(page, 'def merge_delivery_holds(holds, grace_days):\n    return 1 / 0');
    await input.fill('[[[777,888]],2]');
    await run.click();
    const previous = page.getByText('Previous custom result', { exact: true });
    await expect(previous).toBeVisible({ timeout: 20_000 });
    await previous.click();
    const savedRun = page.locator('.custom-case > details');
    await expect(savedRun).toContainText('[[[123,456]],9]');
    await expect(savedRun).toContainText('[[123,456]]');
    await expect(savedRun).toContainText(corrected);
    await expect(savedRun.getByRole('button')).toHaveCount(0);
    await expect(page.locator('.custom-case > .test-detail')).toContainText('ZeroDivisionError');
    await expect(input).toHaveValue('[[[777,888]],2]');
    await pasteAccountDraft(page, corrected);
    await run.click();
    await expect(previous).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.custom-case')).toContainText('[[777,888]]');
    // A partially edited argument must survive closing the app without another run.
    const unfinished = '[[[777, 888]], ';
    await input.fill(unfinished);
    await app.close();
    app = await launch(directory);
    const reopened = await app.firstWindow();
    await expect(reopened.getByText('Practicing offline', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await reopened.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    await expect(reopened.getByRole('table', { name: 'Local variables' })).toHaveCount(0);
    await expect(reopened.getByLabel('Function arguments as a JSON array')).toHaveValue(unfinished);
    await expect(reopened.locator('.custom-case > .test-detail')).toContainText('[[[777,888]],2]');
    await expect(reopened.locator('.custom-case > .test-detail')).toContainText('[[777,888]]');
  } finally {
    await app.close();
  }
});

test('an online failure reruns locally with the current solution in all eight languages', async () => {
  const { server, requests, data } = await localPistonFixture();
  let app: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    app = await launch(data);
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('workbench:online-identity');
      ipcMain.handle('workbench:online-identity', () => 'test');
      ipcMain.removeHandler('workbench:online-request');
      ipcMain.handle('workbench:online-request', (_, { payload }) => {
        if (payload.action === 'list') return { sessions: [] };
        if (payload.action === 'capabilities') return { available: false, languages: [] };
        if (payload.action !== 'latest') throw Error('Unexpected request ' + payload.action);
        return {
          run: {
            status: 'finished',
            language: payload.language,
            problemId: payload.problemId,
            sourceDigest: 'a'.repeat(64),
            report: {
              passed: 0,
              total: 1,
              cases: [{ index: 0, input: [[[1, 2]], 3], status: 'wrong_answer' }],
            },
          },
        };
      });
    });
    const editable = page.getByLabel('Function arguments as a JSON array');
    for (const [language, [label]] of Object.entries(languages)) {
      await page.getByRole('combobox', { name: 'Solution language' }).selectOption(language);
      await expect(page.locator('#runner-note')).toContainText('Local Piston · ' + label + ' ');
      await editable.fill('[[[8, 9]], 2]');
      await page.getByRole('button', { name: 'Online interview', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Online interview' });
      await dialog.getByText(/earlier draft/).waitFor();
      await dialog.getByRole('button', { name: 'Rerun case 1 locally' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.custom-case .test-detail')).toContainText('[[[1,2]],3]');
      await expect(editable).toHaveValue('[[[8, 9]], 2]');
      const state = await page.evaluate(() => window.interview.snapshot());
      const session = state.sessions.find((s) => s.language === language)!;
      expect(session.customRun?.code).toBe(session.code);
      expect(session.result).toBeNull();
      expect(requests.at(-1)?.language).toBe(language);
    }
    expect(requests).toHaveLength(8);
  } finally {
    server.close();
    await app?.close();
  }
});
