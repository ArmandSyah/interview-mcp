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
  await page.goto(new URL('practice/#0002-peak-signal-window/python', base + '/').href);
  await page.locator('#editor .monaco-editor').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[1366, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({width, height});
    const layout = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      return {
        question: rect('.brief').width,
        editor: rect('#editor').width,
        font: getComputedStyle(document.querySelector('.brief p')).fontSize,
        overlaps: rect('.brief').right > rect('#editor').left,
        controls: ['#run', '#download', '#submit-code'].map(selector => {
          const box = rect(selector);
          return box.height >= 40 && box.bottom <= innerHeight && box.right <= innerWidth;
        }),
        clipped: ['.brief', '.toolbar', '.editor-foot', '.bar'].filter(selector => {
          const el = document.querySelector(selector);
          return el.scrollWidth > el.clientWidth + 1;
        }),
      };
    });
    const context = `${width} × ${height} with question open`;
    assert.equal(layout.font, '16px', context);
    assert.equal(layout.overlaps, false, context);
    assert.ok(layout.editor >= 720, 'Insufficient editing space at ' + width);
    assert.ok(layout.question >= 400, 'Insufficient reading space at ' + width);
    assert.deepEqual(layout.controls, [true, true, true], context);
    assert.deepEqual(layout.clipped, [], context);
  }
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme});
    await page.waitForFunction(name => document.documentElement.dataset.colorTheme === name, colorScheme);
    const contrast = await page.locator('#language').evaluate(field => {
      const style = getComputedStyle(field);
      function luminance(color) {
        const channels = color.match(/\d+/g).slice(0, 3).map(n => Number(n) / 255);
        const [r, g, b] = channels.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const edge = luminance(style.borderColor);
      return [style.backgroundColor, getComputedStyle(field.closest('.panel')).backgroundColor].map(color => {
        const background = luminance(color);
        return (Math.max(edge, background) + 0.05) / (Math.min(edge, background) + 0.05);
      });
    });
    assert.ok(contrast.every(value => value >= 3), colorScheme + ' field contrast was ' + contrast);
  }
  await context.close();
} finally {
  await browser.close();
}
