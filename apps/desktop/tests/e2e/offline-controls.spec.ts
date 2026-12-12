import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchFullDesignWorkspace as launch } from './desktop';
import { gateIpc } from './ipc-gate';

test('offline practice keeps drafts, hints, appearance, and backups available', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'interview-offline-controls-')));
  let runs: Awaited<ReturnType<typeof gateIpc>> | undefined;
  try {
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    // Delay the switch reply after the server has sent its offline snapshot.
    const change = await gateIpc(app, 'offline-mode', 'response');
    try {
      await page.getByRole('button', { name: 'Practice offline', exact: true }).click();
      await expect.poll(change.calls, { timeout: 20_000 }).toHaveLength(1);
      await expect(page.getByText('Return to previous connection', { exact: true })).toBeVisible();
      await expect(page.locator('.workbench[inert]')).toBeVisible();
      await expect(page.locator('.statusbar')).toContainText('Switching connection…');
    } finally {
      await change.restore();
    }
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    await expect(page.locator('.workbench[inert]')).toHaveCount(0);
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    const run = page.getByRole('button', { name: 'Run tests', exact: true });
    if (process.env.INTERVIEW_DESKTOP_EXECUTABLE) {
      await expect(run).toHaveAccessibleDescription(/Bundled Python/);
      await expect(run).toBeEnabled();
    } else {
      await expect(run).toHaveAccessibleDescription(/Install the desktop download/);
      await expect(run).toBeDisabled();
    }
    await page.getByLabel('Solution language').selectOption('cpp');
    const editor = page.getByRole('textbox', { name: 'C++ solution editor' });
    await expect(editor).toBeVisible();
    await expect(run).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeDisabled();
    await expect(run).toHaveAccessibleDescription(/runs Python tests offline/);
    await expect(page.getByRole('button', { name: 'Hint', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'AI review' })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Message the coach' })).toHaveCount(0);
    await expect(page.getByText('Use ChatGPT or Claude', { exact: true })).toHaveCount(0);
    await editor.focus();
    await page.keyboard.press('ControlOrMeta+a');
    const draft = '// An offline C++ draft';
    await page.keyboard.insertText(draft);
    runs = await gateIpc(app, 'run');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect
      .poll(
        async () =>
          (await page.evaluate(() => window.interview.snapshot())).sessions.find(
            (item) => item.language === 'cpp',
          )?.code,
      )
      .toBe(draft);
    expect(await runs.calls()).toEqual([]);
    await runs.restore();
    runs = undefined;
    await page.getByRole('button', { name: 'Open settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Workbench settings' });
    await expect(dialog.getByLabel('Color theme')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Export practice backup' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Install pack & license' })).toBeVisible();
    await expect(dialog.getByLabel('Provider', { exact: true })).toHaveCount(0);
    await expect(dialog.getByLabel('Connection', { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Check for signed updates' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a URL Shortener/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Hints', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Design hints' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Message the design coach' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'AI review' })).toHaveCount(0);
    await expect(page.getByText('Use ChatGPT or Claude', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'One curated hint' }).click();
    await expect
      .poll(async () => {
        const snapshot = await page.evaluate(() => window.interview.snapshot());
        return snapshot.designSessions.find((item) => item.id === snapshot.activeDesignSessionId)
          ?.chat.length;
      })
      .toBe(1);
    await expect(page.getByRole('button', { name: 'Review', exact: true }).last()).toBeEnabled();
  } finally {
    await runs?.restore();
    await app.close();
  }
});
