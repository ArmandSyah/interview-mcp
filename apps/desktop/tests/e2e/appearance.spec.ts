import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';
import { pasteAccountDraft } from './account-fixture';

test('theme and typography update the open editor and survive restart', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-appearance-'));
  let app = await launch(data);
  try {
    let page = await app.firstWindow();
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await expect(page.getByTestId('code-editor')).toBeVisible();
    await page.getByRole('button', { name: 'Open settings' }).click();
    await page.getByLabel('Color theme').selectOption('hc-dark');
    await page.getByLabel('Editor font family').fill('monospace');
    await page.getByLabel('Editor font size (pixels)').fill('21');
    await page.getByLabel('Editor font size (pixels)').press('Tab');
    await page.getByRole('button', { name: 'Close settings' }).click();
    const checkEditor = async () => {
      await expect(page.locator('.monaco-editor')).toHaveClass(/hc-black/);
      await expect(page.locator('.monaco-editor .view-lines')).toHaveCSS('font-size', '21px');
      await expect(page.locator('.monaco-editor .view-lines')).toHaveCSS(
        'font-family',
        /monospace/,
      );
    };
    await checkEditor();
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await checkEditor();
    await page.getByRole('button', { name: 'Open settings' }).click();
    await page.getByRole('button', { name: 'Restore defaults' }).click();
    await expect(page.getByLabel('Color theme')).toHaveValue('system');
  } finally {
    await app.close();
  }
});

test('syntax colors follow the selected palette and keep the saved draft', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-syntax-colors-'));
  let app = await launch(data);
  try {
    let page = await app.firstWindow();
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    const code = 'def example(value: int):\n    # Saved palette test\n    return "result", 42\n';
    await pasteAccountDraft(page, code);
    const openSettings = () => page.getByRole('button', { name: 'Open settings' }).click();
    const closeSettings = () => page.getByRole('button', { name: 'Close settings' }).click();
    const checkColors = async () => {
      for (const [role, token] of [
        ['keyword', 'def'],
        ['function', 'example'],
        ['type', 'int'],
        ['comment', '# Saved palette test'],
        ['string', '"result"'],
        ['number', '42'],
      ]) {
        const expected = await page.evaluate((name) => {
          const probe = document.createElement('span');
          probe.style.color = getComputedStyle(document.documentElement)
            .getPropertyValue('--syntax-' + name)
            .trim();
          return probe.style.color;
        }, role);
        expect(expected).not.toBe('');
        await expect(
          page.locator('.view-lines').getByText(token, { exact: true }).first(),
        ).toHaveCSS('color', expected);
      }
    };
    await openSettings();
    await page.getByLabel('Color theme').selectOption('dark');
    await page.getByLabel('Syntax colors').selectOption('ocean');
    await closeSettings();
    await checkColors();
    await openSettings();
    await page.getByLabel('Syntax colors').selectOption('orchid');
    await closeSettings();
    await checkColors();
    await openSettings();
    await page.getByLabel('Color theme').selectOption('hc-light');
    await expect(page.getByLabel('Syntax colors')).toBeDisabled();
    await closeSettings();
    await checkColors();
    await openSettings();
    await page.getByLabel('Color theme').selectOption('dark');
    await expect(page.getByLabel('Syntax colors')).toHaveValue('orchid');
    await closeSettings();
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(page.locator('html')).toHaveAttribute('data-syntax-palette', 'orchid');
    await checkColors();
    const saved = await page.evaluate(() => window.interview.snapshot());
    expect(saved.sessions[0].code).toBe(code);
  } finally {
    await app.close();
  }
});
