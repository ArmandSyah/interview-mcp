import { expect, type Page } from '@playwright/test';
import { pasteAccountDraft } from './account-fixture';

export async function gradeBundledPython(page: Page) {
  await expect(page.getByText('MCP connected · 370 problems')).toBeVisible({ timeout: 20_000 });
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
