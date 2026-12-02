import { expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pasteAccountDraft } from '../e2e/account-fixture';
import { expectBundledCatalog } from '../e2e/bundled-python';
import { launch } from '../e2e/desktop';

test('an offline learner predicts a failed case and tests the same case after a restart', async () => {
  if (!process.env.INTERVIEW_DESKTOP_EXECUTABLE) {
    throw new Error('Set INTERVIEW_DESKTOP_EXECUTABLE to the packaged build you want to test.');
  }
  const directory = await mkdtemp(join(tmpdir(), 'interview-manual-coach-'));
  const prediction = 'My loop stopped at -1 and 4 and missed the last pair.';
  let app = await launch(directory, '', undefined, 'bundled');
  try {
    let page = await app.firstWindow();
    await expectBundledCatalog(page);
    const offline = page.getByRole('button', { name: 'Practice offline', exact: true });
    if (await offline.isVisible()) await offline.click();
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Search problems' }).fill('0002-peak-signal-window');
    await page
      .locator('.problem-card')
      .filter({ hasText: 'Maximum Sum of Consecutive Readings' })
      .click();
    await pasteAccountDraft(page, 'def peak_signal_window(signals, size): return 3\n');
    await page.getByRole('button', { name: 'Run tests', exact: true }).click();
    const trace = page.getByRole('button', { name: 'Trace failed case' });
    await expect(trace).toBeVisible({ timeout: 45_000 });
    const first = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
    expect(first.result?.tests[0]).toMatchObject({
      input: [[2, -1, 4, 3], 2],
      expected: 7,
      actual: 3,
      passed: false,
    });
    await trace.click();
    await page.getByLabel('Which adjacent pair did your loop inspect last?').fill(prediction);
    await page.getByRole('button', { name: 'Save prediction' }).click();
    await expect(page.getByText('Your prediction: ' + prediction, { exact: true })).toBeVisible();
    await app.close();
    app = await launch(directory, '', undefined, 'bundled');
    page = await app.firstWindow();
    await expectBundledCatalog(page);
    await expect(page.getByText('Your prediction: ' + prediction, { exact: true })).toBeVisible();
    const fix =
      'def peak_signal_window(signals, size):\n    return max(sum(signals[i:i+size]) for i in range(len(signals)-size+1))\n';
    await pasteAccountDraft(page, fix);
    await expect(page.getByRole('button', { name: 'Trace failed case' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Run tests', exact: true }).click();
    const comparison = page.getByRole('region', { name: 'Trace a test case' });
    await expect(comparison).toContainText('Case 1 now passes.', { timeout: 45_000 });
    await expect(comparison).toContainText(prediction);
    const after = (await page.evaluate(() => window.interview.snapshot())).sessions[0];
    expect(after.attemptId).toBe(first.attemptId);
    expect(after.result?.tests[0]).toMatchObject({
      input: [[2, -1, 4, 3], 2],
      expected: 7,
      actual: 7,
      passed: true,
    });
    expect(after.result?.all_passed).toBe(true);
    expect(after.code).toBe(fix);
    expect(after.submitted).toBe(false);
    await test
      .info()
      .attach('offline-prediction-result', {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
