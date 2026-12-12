import { test, expect } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';

test('a guided design stores the answer, comparison, selected stage and diagram across restart', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-guided-stages-'));
  let app = await launch(data);
  try {
    let page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a Ticket Reservation Service/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Scope', exact: true })).toBeVisible();
    await expect(
      page.locator('.guided-design').getByText(/bank confirms the charge after the hold expires/),
    ).toBeVisible();
    await page
      .getByRole('textbox', { name: 'Scope answer' })
      .fill('Reserve a seat once for one buyer.');
    await page.getByRole('button', { name: 'Compare answer' }).click();
    await expect(page.getByRole('heading', { name: 'Compare your reasoning' })).toBeVisible();
    await test.info().attach('Guided interview after comparison', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    await page.getByRole('button', { name: 'Next step' }).click();
    await expect(page.getByRole('heading', { name: 'Data', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Request path', exact: true }).click();
    await page.getByRole('button', { name: 'Add starter diagram' }).click();
    await page
      .getByRole('textbox', { name: 'Request path answer' })
      .fill('Reserve the seat before payment.');
    await page.getByRole('button', { name: 'Checkpoint', exact: true }).click();
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(page.getByRole('textbox', { name: 'Request path answer' })).toHaveValue(
      'Reserve the seat before payment.',
      { timeout: 30000 },
    );
    await expect(page.getByRole('button', { name: 'Add starter diagram' })).toHaveCount(0);
    await page
      .getByRole('textbox', { name: 'Request path answer' })
      .fill('A later draft without the hold.');
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Design checkpoint history' })
      .getByRole('button', { name: 'Restore' })
      .first()
      .click();
    await expect(page.getByRole('textbox', { name: 'Request path answer' })).toHaveValue(
      'Reserve the seat before payment.',
    );
    await page.getByRole('button', { name: 'Scope', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Scope answer' })).toHaveValue(
      'Reserve a seat once for one buyer.',
    );
    await expect(page.getByRole('heading', { name: 'Compare your reasoning' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Interview stages' })
      .getByRole('button', { name: 'Review', exact: true })
      .click();
    const prediction = page.getByRole('group', { name: 'Check a prediction' });
    await prediction.getByRole('button', { name: 'Agree', exact: true }).click();
    const firstVerdict = await prediction.locator('strong').innerText();
    await prediction.getByRole('button', { name: 'Disagree', exact: true }).click();
    await expect(prediction.locator('strong')).not.toHaveText(firstVerdict);
    await expect(prediction.getByRole('button', { name: 'Disagree', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Full workspace' }).click();
    await expect(page.getByRole('textbox', { name: 'Requirements', exact: true })).toHaveValue(
      'Reserve a seat once for one buyer.',
    );
    await page.getByRole('combobox', { name: 'Practice mode' }).selectOption('mock');
    await expect(page.getByRole('button', { name: 'One curated hint' })).toBeDisabled();
    await page.getByRole('combobox', { name: 'Practice mode' }).selectOption('guided');
    await page.getByRole('button', { name: 'Guided steps' }).click();
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(
      page
        .getByRole('group', { name: 'Check a prediction' })
        .getByRole('button', { name: 'Disagree', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  } finally {
    await app.close().catch(() => {});
  }
});

test('the rate limiter interview displays its saved shared-limit scenario and a checked prediction', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-guided-rate-limiter-'));
  const app = await launch(data);
  try {
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design an API Rate Limiter/ })
      .first()
      .click();
    const stages = page.getByRole('navigation', { name: 'Interview stages' });
    await stages.getByRole('button', { name: 'Review', exact: true }).click();
    const question = page.getByRole('group', { name: 'Check a prediction' });
    await question.getByRole('button', { name: 'Agree', exact: true }).click();
    await expect(question.locator('strong')).toHaveText(
      /That follows from this scenario|Reconsider this prediction/,
    );
    await test.info().attach('Rate limiter prediction', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  } finally {
    await app.close().catch(() => {});
  }
});
