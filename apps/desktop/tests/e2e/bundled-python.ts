import { expect, type Page } from '@playwright/test';
import alerts from '../../../../problems/catalog/0008-alert-leaderboard.json' with { type: 'json' };
import { connectedStatus, libraryIds } from '../published-catalog';
import { pasteAccountDraft } from './account-fixture';

export async function expectBundledCatalog(page: Page) {
  await expect
    .poll(
      async () => {
        const state = await page.evaluate(() => window.interview.snapshot());
        return [state.connection, state.problems.map((p) => p.id).sort()];
      },
      { timeout: 20_000 },
    )
    .toEqual(['connected', libraryIds]);
  await expect(page.locator('.statusbar')).toContainText(
    new RegExp(connectedStatus + '|Practicing offline'),
  );
}

export async function gradeBundledPython(page: Page) {
  await expectBundledCatalog(page);
  expect((await page.evaluate(() => window.interview.snapshot())).settings).toMatchObject({
    provider: 'disabled',
    connection: 'local',
    managedSandbox: false,
  });
  const title = await page.evaluate(
    async () =>
      (await window.interview.snapshot()).problems.find(
        (item) => item.id === '0008-alert-leaderboard',
      )?.title,
  );
  expect(title).toBeTruthy();
  await page.getByRole('textbox', { name: 'Search problems' }).fill(title!);
  await page.locator('.problem-card').filter({ hasText: title! }).click();
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator('.chat-message.assistant').last()).toContainText(
    alerts.fallback_hints[0],
  );
  // This answer passes the public example. Five other cases must fail.
  await pasteAccountDraft(page, 'def top_alert_ids(alerts, k): return [1, 2]\n');
  await page.getByRole('button', { name: 'Run tests', exact: true }).click();
  await expect(page.getByText('1 of 6 tests passed')).toBeVisible({ timeout: 45_000 });
  const failed = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
  expect(failed.submitted).toBe(false);
  expect(failed.result?.tests.every((item) => item.error === null)).toBe(true);
  const code =
    'from heapq import nsmallest\n\ndef top_alert_ids(alerts, k):\n    return [key for _, key in nsmallest(k, ((-score, key) for score, key in alerts))]\n';
  await pasteAccountDraft(page, code);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText('6 of 6 tests passed')).toBeVisible({ timeout: 45_000 });
  const completed = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
  expect(completed.submitted).toBe(true);
  expect(completed.result?.tests).toHaveLength(6);
  return code;
}
