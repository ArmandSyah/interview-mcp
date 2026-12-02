import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountServer, connectAccount } from './account-fixture';
import { launchFullDesignWorkspace as launch } from './desktop';
import { gateIpc } from './ipc-gate';

for (const view of ['coding', 'design'] as const) {
  test(`offline mode waits for the open ${view} draft and preserves it after a save error`, async () => {
    const data = await mkdtemp(join(tmpdir(), 'interview-offline-draft-'));
    const server = await accountServer(undefined, { design: true });
    const app = await launch(data);
    let gate: Awaited<ReturnType<typeof gateIpc>> | undefined;
    try {
      const page = await app.firstWindow();
      await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
      await connectAccount(page, server.url, 'fixture-alice');
      const original = await page.evaluate(() => window.interview.snapshot());
      const enter = page.getByRole('button', { name: 'Practice offline', exact: true });
      const text = 'Preserve this draft when the connection changes';
      if (view === 'design') {
        await page.getByRole('button', { name: 'System design', exact: true }).click();
        await page
          .getByRole('button', { name: /Account design fixture/ })
          .first()
          .click();
        const notes = page.getByRole('textbox', { name: 'Requirements', exact: true });
        await expect(notes).toBeEnabled();
        gate = await gateIpc(app, 'design-save');
        await notes.fill(text);
      } else {
        await page
          .getByRole('button', { name: /Account fixture/ })
          .first()
          .click();
        const editor = page.getByRole('textbox', { name: 'Python solution editor' });
        await editor.focus();
        gate = await gateIpc(app, 'save');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.insertText(text);
      }
      await enter.click();
      await expect(enter).toBeDisabled();
      await expect.poll(gate.calls).toHaveLength(1);
      expect((await page.evaluate(() => window.interview.snapshot())).settings.offlineMode).toBe(
        false,
      );
      await gate.release(0, 'Draft write failed in the test');
      await expect(
        page.getByRole('alert').filter({ hasText: 'Draft write failed in the test' }),
      ).toBeVisible();
      await expect(enter).toBeEnabled();
      await gate.restore();
      gate = undefined;
      await enter.click();
      const leave = page.getByRole('button', {
        name: 'Return to previous connection',
        exact: true,
      });
      await expect(leave).toBeEnabled({ timeout: 20_000 });
      expect((await page.evaluate(() => window.interview.snapshot())).workspaceId).not.toBe(
        original.workspaceId,
      );
      await leave.click();
      await expect(enter).toBeEnabled();
      const restored = await page.evaluate(() => window.interview.snapshot());
      expect(restored.workspaceId).toBe(original.workspaceId);
      if (view === 'design') {
        await expect(page.getByRole('textbox', { name: 'Requirements', exact: true })).toHaveValue(
          text,
        );
      } else {
        expect(
          restored.sessions.find((session) => session.problem.id === 'fixture-account')?.code,
        ).toBe(text);
      }
    } finally {
      await gate?.restore();
      await app.close();
      await server.close();
    }
  });
}
