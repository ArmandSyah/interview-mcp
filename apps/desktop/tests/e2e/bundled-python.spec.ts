import { expect, test } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchFullDesignWorkspace as launch } from './desktop';
import { expectBundledCatalog, gradeBundledPython } from './bundled-python';

test.beforeEach(() => {
  test.skip(!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Requires the installed Python runtime');
  test.setTimeout(120_000);
});

test('a fresh installed app grades Python, shows an authored hint and reopens the submission offline', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-offline-python-'));
  let app = await launch(data, '', undefined, 'bundled');
  try {
    await app.context().setOffline(true);
    let page = await app.firstWindow();
    await expectBundledCatalog(page);
    if (!(await app.evaluate(({ net }) => net.isOnline()))) {
      await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    }
    const code = await gradeBundledPython(page);
    const { attemptId, chat } = (await page.evaluate(() => window.interview.snapshot()))
      .sessions[0];
    expect(chat.at(-1)?.text).toContain('IDs 2 and 1 both score 95');

    await app.close();
    app = await launch(data, '', undefined, 'bundled');
    await app.context().setOffline(true);
    page = await app.firstWindow();
    await expectBundledCatalog(page);
    const { sessions } = await page.evaluate(() => window.interview.snapshot());
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      attemptId,
      code,
      problem: { id: '0008-alert-leaderboard' },
      submitted: true,
      hintDepth: 1,
      result: { tests_total: 6, tests_passed: 6, all_passed: true },
    });
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.locator('.chat-message.assistant').last()).toContainText('With k = 5', {
      timeout: 45_000,
    });
    await expect(page.getByText(/With k = 5, ID 10 scores/)).toHaveCount(1);
    const repeated = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
    expect(repeated.chat.slice(0, chat.length)).toEqual(chat);
    expect(repeated).toMatchObject({
      attemptId,
      code,
      submitted: true,
      passingRuns: 2,
      hintDepth: 1,
      result: { tests_total: 6, tests_passed: 6, all_passed: true },
    });
    if (process.env.COACH_SCREENSHOT) await page.screenshot({ path: process.env.COACH_SCREENSHOT });
  } finally {
    await app.close();
  }
});

test('explicit offline practice keeps a design checkpoint and restores the prior connection', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-offline-design-'));
  let app = await launch(data, '', undefined, 'bundled');
  try {
    await app.context().setOffline(true);
    let page = await app.firstWindow();
    await expectBundledCatalog(page);
    const leave = page.getByRole('button', { name: 'Return to previous connection', exact: true });
    if (await leave.isVisible()) await leave.click();
    const enter = page.getByRole('button', { name: 'Practice offline', exact: true });
    await expect(enter).toBeEnabled();
    await expect
      .poll(async () => (await page.evaluate(() => window.interview.snapshot())).busy)
      .toBe(false);
    const settings = await page.evaluate(async () => {
      const { settings } = await window.interview.snapshot();
      await window.interview.updateSettings({
        provider: settings.provider,
        model: 'saved-model-preference',
        ollamaUrl: settings.ollamaUrl,
        corpusPath: settings.corpusPath,
        pistonUrl: settings.pistonUrl,
        managedSandbox: settings.managedSandbox,
        connection: settings.connection,
        mcpUrl: settings.mcpUrl,
      });
      return (await window.interview.snapshot()).settings;
    });
    expect(settings.model).toBe('saved-model-preference');
    await enter.click();
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    expect((await page.evaluate(() => window.interview.snapshot())).settings).toMatchObject({
      offlineMode: true,
      provider: 'disabled',
      managedSandbox: false,
    });
    expect((await page.evaluate(() => window.interview.snapshot())).settings.model).not.toBe(
      settings.model,
    );
    await gradeBundledPython(page);
    await test.info().attach('offline-python-results', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a URL Shortener/ })
      .first()
      .click();
    await expect(page.getByTestId('design-canvas').locator('.excalidraw')).toBeVisible();
    const note = 'Keep each short link unique.';
    const edited = 'Keep each short link unique. Record the expiry date.';
    await page.getByLabel('Requirements', { exact: true }).fill(note);
    await page.getByRole('button', { name: '+ Service', exact: true }).click();
    await page.getByRole('button', { name: 'Checkpoint', exact: true }).click();
    await expect
      .poll(
        async () =>
          (await page.evaluate(() => window.interview.snapshot())).designSessions[0]
            ?.latestCheckpointId,
      )
      .toBeTruthy();
    const session = (await page.evaluate(() => window.interview.snapshot())).designSessions[0];
    const saved = await page.evaluate((id) => window.interview.loadDesignDraft(id), session.id);
    const elements = saved.scene.elements.filter((element) => !element.isDeleted);
    expect(elements.some((element) => element.type === 'text' && element.text === 'Service')).toBe(
      true,
    );
    await page.getByLabel('Requirements', { exact: true }).fill(edited);
    await expect
      .poll(
        async () =>
          (await page.evaluate((id) => window.interview.loadDesignDraft(id), session.id)).notes
            .requirements,
      )
      .toBe(edited);

    await app.close();
    expect(JSON.parse(await readFile(join(data, 'workspace.json'), 'utf8')).offlineMode).toBe(true);
    app = await launch(data, '', undefined, 'bundled');
    await app.context().setOffline(true);
    page = await app.firstWindow();
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Requirements', { exact: true })).toHaveValue(edited);
    const reopened = await page.evaluate(() => window.interview.snapshot());
    expect(reopened.activeDesignSessionId).toBe(session.id);
    expect(reopened.designSessions[0].latestCheckpointId).toBe(session.latestCheckpointId);
    const draft = await page.evaluate((id) => window.interview.loadDesignDraft(id), session.id);
    expect(draft.scene.elements.filter((element) => !element.isDeleted)).toEqual(elements);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await page
      .locator('.design-history-item')
      .filter({ hasText: 'Checkpoint' })
      .getByRole('button', { name: 'Restore', exact: true })
      .click();
    await expect(page.getByLabel('Requirements', { exact: true })).toHaveValue(note);
    await test.info().attach('offline-design-checkpoint', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.getByRole('button', { name: 'Return to previous connection', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Practice offline', exact: true })).toBeVisible();
    expect((await page.evaluate(() => window.interview.snapshot())).settings).toMatchObject({
      offlineMode: false,
      connection: settings.connection,
      provider: settings.provider,
      model: settings.model,
      ollamaUrl: settings.ollamaUrl,
      mcpUrl: settings.mcpUrl,
    });
  } finally {
    await app.close();
  }
});
