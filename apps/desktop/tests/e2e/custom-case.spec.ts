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

test('the desktop sidecar runs and reruns saved inputs in every language without saving a grade', async () => {
  test.skip(
    !!process.env.INTERVIEW_DESKTOP_EXECUTABLE,
    'Source test uses a loopback Piston fixture.',
  );
  const data = await mkdtemp(join(tmpdir(), 'iw-custom-'));
  const requests: { language: string; files: { content: string }[] }[] = [];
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
    const line = payload.files[0].content.split('\n').indexOf('fixture_error') + 1;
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
        expect(requests.at(-1)?.files[0].content).toMatch(/123L?, 456/);
        const editable = page.getByLabel('Function arguments as a JSON array');
        await editable.fill('[[[999,1000]],1]');
        const count = requests.length;
        await page.getByRole('button', { name: 'Rerun saved input' }).click();
        await expect.poll(() => requests.length).toBe(count + 1);
        await expect(page.getByRole('button', { name: 'Run custom input' })).toBeEnabled();
        await expect(marker).toHaveCount(0);
        await expect(editable).toHaveValue('[[[999,1000]],1]');
        expect(requests.at(-1)?.language).toBe(id);
        expect(requests.at(-1)?.files[0].content).toMatch(/123L?, 456/);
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

test('the installed Python sandbox links a runtime error, then reruns the same input offline', async () => {
  test.skip(!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Requires the installed Python runtime');
  const app = await launch(await mkdtemp(join(tmpdir(), 'iw-custom-offline-')));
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
    const corrected = 'def merge_delivery_holds(holds, grace_days):\n    return holds';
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
  } finally {
    await app.close();
  }
});
