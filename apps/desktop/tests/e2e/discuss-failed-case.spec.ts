import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';
import { accountServer, connectAccount, pasteAccountDraft } from './account-fixture';
import { controlledCoach } from './chat-fixture';
import { testReport } from '../test-report-fixture';

test('discuss the current failed case without sending the composer draft', async () => {
  let passed = false;
  const account = await accountServer(async (_name, args) => {
    const report = testReport(String(args.attempt_id), 'fixture-account', passed);
    report.tests[0].actual = passed ? 2 : 5;
    return report;
  });
  const coach = await controlledCoach();
  const app = await launch(await mkdtemp(join(tmpdir(), 'interview-discuss-failure-')));
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('button', { name: 'Open settings' })).toBeEnabled({
      timeout: 20_000,
    });
    await connectAccount(page, account.url, 'fixture-alice');
    await page.getByRole('button', { name: /Account fixture/ }).click();
    const discuss = page.getByRole('button', { name: 'Discuss failed case' });
    await page.getByRole('button', { name: 'Run tests', exact: true }).click();
    await expect(page.getByText('0 of 1 tests passed')).toBeVisible();
    await expect(discuss).toHaveCount(0);
    await page.getByRole('button', { name: 'Open settings' }).click();
    await page.getByLabel('Provider').selectOption('ollama');
    await page.getByLabel('Ollama URL').fill(coach.url);
    await page.getByRole('button', { name: 'Save & connect' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const composer = page.getByRole('textbox', { name: 'Message the coach', exact: true });
    await composer.fill('Unsent personal question');
    await discuss.click();
    await expect.poll(() => coach.requests.length).toBe(1);
    expect(coach.requests[0].messages.at(-1)?.content).toContain(
      'Case 1: wrong answer. {"input":[2],"expected":2,"actual":5}',
    );
    expect(JSON.stringify(coach.requests[0].messages)).not.toContain('Unsent personal question');
    await expect(discuss).toBeDisabled();
    coach.finish(0, 'What result did you predict?');
    await expect(discuss).toBeEnabled();
    await expect(composer).toHaveValue('Unsent personal question');
    await pasteAccountDraft(page, '# edited after the failed run\n');
    await expect(discuss).toHaveCount(0);
    passed = true;
    await page.getByRole('button', { name: 'Run tests', exact: true }).click();
    await expect(page.getByText('1 of 1 tests passed')).toBeVisible();
    await expect(discuss).toHaveCount(0);
  } finally {
    await app.close().catch(() => {});
    await account.close();
    await coach.close();
  }
});
