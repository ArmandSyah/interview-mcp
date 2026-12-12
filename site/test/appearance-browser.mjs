import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.SITE_QA_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(base);
  const theme = () => page.locator('html').getAttribute('data-color-theme');
  assert.equal(await theme(), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.colorTheme === 'dark');
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  await dialog.getByLabel('Color theme').selectOption('hc-dark');
  await dialog.getByLabel('Editor font family').fill('monospace');
  await dialog.getByLabel('Editor font size (pixels)').fill('21');
  await dialog.getByRole('button', { name: 'Done' }).click();
  assert.equal(await theme(), 'hc-dark');
  await page.goto(new URL('practice/', base + '/').href);
  const firstQuestion = page.getByRole('table').getByRole('row').nth(1);
  await firstQuestion.waitFor();
  const difficulty = firstQuestion.getByRole('cell').nth(1);
  assert.equal(await difficulty.isVisible(), true);
  assert.match(await difficulty.innerText(), /^(easy|medium|hard)$/i);
  const font = await firstQuestion.evaluate(async row => {
    const faces = await document.fonts.load('600 1rem Roboto');
    return { count: faces.length, family: getComputedStyle(row).fontFamily.split(',')[0] };
  });
  assert.ok(font.count > 0);
  assert.equal(font.family, 'Roboto');
  await page.getByRole('link', { name: 'Merge Nearby Delivery Holds' }).click();
  const editor = page.locator('#editor .view-lines');
  assert.equal(await editor.evaluate(el => getComputedStyle(el).fontSize), '21px');
  assert.equal(await editor.evaluate(el => getComputedStyle(el).fontFamily.split(",")[0]), 'monospace');
  assert.equal(await page.locator('#editor .monaco-editor').first().evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.goto(new URL('practice/design/', base + '/').href);
  assert.equal(await theme(), 'hc-dark');
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await dialog.getByLabel('Color theme').selectOption('hc-light');
  assert.equal(await dialog.evaluate(el => getComputedStyle(el).color), 'rgb(0, 0, 0)');
  await dialog.getByRole('button', { name: 'Restore defaults' }).click();
  await page.keyboard.press('Escape');
  await page.reload();
  assert.equal(await theme(), 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.colorTheme === 'light');
  await context.close();
} finally {
  await browser.close();
}
