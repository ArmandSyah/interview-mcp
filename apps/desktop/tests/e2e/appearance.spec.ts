import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';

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
