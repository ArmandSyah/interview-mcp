import { expect, test, type Page } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { languages } from '../../src/shared/languages';
import { launch } from './desktop';
import { expectBundledCatalog } from './bundled-python';

const packaged = Boolean(process.env.INTERVIEW_DESKTOP_EXECUTABLE);

async function openOfflineEditor(page: Page) {
  if (packaged) await expectBundledCatalog(page);
  else
    await expect(page.locator('.statusbar')).toContainText(
      /MCP connected · 5 problems|Practicing offline/,
      { timeout: 20_000 },
    );
  if (!(await page.evaluate(() => window.interview.snapshot())).settings.offlineMode) {
    await page.getByRole('button', { name: 'Practice offline', exact: true }).click();
  }
  await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('textbox', { name: 'Search problems' }).fill('Merge Nearby Delivery Holds');
  await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
}

test('all languages retain syntax colors, keyboard navigation and separate drafts', async () => {
  const data = await mkdtemp(join(tmpdir(), 'iw-keyboard-'));
  const app = await launch(data, '', undefined, packaged ? 'bundled' : 'examples');
  try {
    await app.context().setOffline(true);
    const page = await app.firstWindow();
    await openOfflineEditor(page);
    const select = page.getByRole('combobox', { name: 'Solution language' });
    for (const [id, [label, extension]] of Object.entries(languages)) {
      await select.selectOption(id);
      const input = page.getByRole('textbox', { name: label + ' solution editor' });
      await input.press('ControlOrMeta+a');
      const indent = id === 'go' ? '\t' : '    ';
      const suggestions = page.locator('.monaco-editor .suggest-widget');
      await page.keyboard.insertText('ret');
      await input.press('Control+Space');
      await expect(suggestions.getByText('return', { exact: true }).first()).toBeVisible();
      await input.press('Tab');
      await expect(input).toBeFocused();
      await expect(input).toHaveValue('ret' + (id === 'go' ? '\t' : ' '));
      await input.press('ControlOrMeta+a');
      await page.keyboard.insertText(indent + 'ret');
      await input.press('Control+Space');
      await expect(suggestions.getByText('return', { exact: true }).first()).toBeVisible();
      await input.press('Shift+Tab');
      await expect(input).toHaveValue('ret');
      await input.press('ControlOrMeta+a');
      await page.keyboard.insertText('accumulatedWindow\naccumu');
      await input.press('Control+Space');
      await expect(
        suggestions.getByText('accumulatedWindow', { exact: true }).first(),
      ).toBeVisible();
      await input.press('Enter');
      await expect(page.locator('.monaco-editor .view-line').nth(1)).toHaveText(
        'accumulatedWindow',
      );
      await input.press('ControlOrMeta+a');
      const opener = id === 'python' ? 'if True:' : 'if (true) {';
      await input.evaluate((element, code) => {
        const data = new DataTransfer();
        data.setData('text/plain', code);
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      }, opener);
      await input.press('Enter');
      const text = 'return 7 ' + (id === 'python' ? '#' : '//') + ' ' + label;
      await page.keyboard.insertText(text);
      const lines = page.locator('.monaco-editor .view-lines');
      await expect(lines).toContainText(text);
      const colors = () =>
        lines
          .locator('.view-line span span')
          .evaluateAll((spans) => new Set(spans.map((el) => getComputedStyle(el).color)).size);
      await expect.poll(colors).toBeGreaterThanOrEqual(3);
      await lines.locator('.view-line').first().click();
      await input.press('ControlOrMeta+a');
      await expect.poll(colors).toBeGreaterThanOrEqual(3);
      await input.press('Tab');
      await expect(input).toBeFocused();
      await input.press('ControlOrMeta+s');
      const saved = () =>
        page.evaluate(
          async (language) =>
            (await window.interview.snapshot()).sessions.find(
              (s) => (s.language ?? 'python') === language,
            )?.code,
          id,
        );
      const block = opener + '\n' + indent + text;
      const indented = indent + opener + '\n' + indent + indent + text;
      await expect.poll(saved).toBe(indented);
      await input.press('Shift+Tab');
      await input.press('ControlOrMeta+s');
      await expect.poll(saved).toBe(block);
      await input.press('ControlOrMeta+z');
      await input.press('ControlOrMeta+s');
      await expect.poll(saved).toBe(indented);
      await input.press('ControlOrMeta+z');
      await input.press('ControlOrMeta+s');
      await expect.poll(saved).toBe(block);
      const runnable = packaged && id === 'python';
      if (runnable) {
        await expect(page.locator('#runner-note')).toContainText('Bundled Python');
        await expect(page.getByRole('button', { name: 'Run tests', exact: true })).toBeEnabled();
        await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeEnabled();
      } else {
        await expect(page.locator('#runner-note')).toContainText('edit and save');
        await expect(page.getByRole('button', { name: 'Run tests', exact: true })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeDisabled();
      }
      await page.getByRole('button', { name: 'CUSTOM INPUT', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Run custom input' })).toBeEnabled({
        enabled: runnable,
      });
      await input.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
      await input.press('Shift+ArrowLeft');
      await page.getByRole('button', { name: 'problem.md', exact: true }).click();
      await expect(input).toHaveCount(0);
      await page.getByRole('button', { name: 'solution.' + extension, exact: true }).click();
      await input.focus();
      await expect
        .poll(() =>
          input.evaluate((el: HTMLTextAreaElement) =>
            el.value.slice(el.selectionStart, el.selectionEnd),
          ),
        )
        .toBe(text.slice(-1));
      await input.press('Escape');
      await input.press('Shift+Tab');
      await expect(
        page.getByRole('button', { name: runnable ? 'Submit' : 'Hint', exact: true }),
      ).toBeFocused();
    }
    await select.selectOption('python');
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('return 7 # Python');
  } finally {
    await app.close();
  }
});

test('completion replaces the entire word and undo restores the typo in every language', async () => {
  const app = await launch(
    await mkdtemp(join(tmpdir(), 'iw-completion-')),
    '',
    undefined,
    packaged ? 'bundled' : 'examples',
  );
  try {
    await app.context().setOffline(true);
    const page = await app.firstWindow();
    await openOfflineEditor(page);
    const select = page.getByRole('combobox', { name: 'Solution language' });
    const suggestions = page.locator('.monaco-editor .suggest-widget');
    for (const [id, [label]] of Object.entries(languages)) {
      await select.selectOption(id);
      const input = page.getByRole('textbox', { name: label + ' solution editor' });
      for (const [initial, left, suggestion, expected] of [
        ['retun', 1, 'return', 'return'],
        [
          'accumulatedWindow\naccumulatedWindw()',
          3,
          'accumulatedWindow',
          'accumulatedWindow\naccumulatedWindow()',
        ],
      ] as const) {
        await input.press('ControlOrMeta+a');
        await page.keyboard.insertText(initial);
        for (let i = 0; i < left; i++) await input.press('ArrowLeft');
        await input.press('Control+Space');
        await expect(suggestions.getByText(suggestion, { exact: true }).first()).toBeVisible();
        await input.press('Enter');
        await expect(input).toHaveValue(expected);
        await input.press('ControlOrMeta+z');
        await expect(input).toHaveValue(initial);
      }
    }
  } finally {
    await app.close();
  }
});

function luminance(rgb: string) {
  const channels = rgb.match(/\d+/g);
  if (!channels || channels.length < 3)
    throw new Error('Expected an RGB color, received ' + JSON.stringify(rgb));
  const [r, g, b] = channels.map((value) => {
    const channel = Number(value) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function verifyPalette(page: Page, label: string, theme: string) {
  const input = page.getByRole('textbox', { name: label + ' solution editor' });
  const lines = page.locator('.monaco-editor .view-lines');
  const keyword = lines.getByText('return', { exact: true }).first();
  await keyword.click();
  await input.press('Home');
  const caret = page.locator('.monaco-editor .cursor').first();
  await expect
    .poll(
      async () => {
        const [word, cursor] = await Promise.all([keyword.boundingBox(), caret.boundingBox()]);
        return word && cursor
          ? Math.max(Math.abs(word.x - cursor.x), Math.abs(word.y - cursor.y))
          : Infinity;
      },
      { message: label + ' caret aligned with first token in ' + theme },
    )
    .toBeLessThan(3);
  // Monaco can replace token spans between Playwright calls. Read the nodes and
  // their styles together and use the same sample for the contrast check.
  const palette = () =>
    page.getByTestId('code-editor').evaluate((editor) => {
      const spans = editor.querySelectorAll('.view-lines .view-line span span');
      const background = editor.querySelector('.monaco-editor-background');
      return {
        colors: Array.from(spans)
          .filter((el) => /^(return|trace|7|"value"|#|\/\/)/.test(el.textContent!.trim()))
          .map((el) => getComputedStyle(el).color),
        background: background ? getComputedStyle(background).backgroundColor : '',
      };
    });
  let normal: string[] = [];
  let background = '';
  await expect
    .poll(
      async () => {
        ({ colors: normal, background } = await palette());
        return new Set(normal).size;
      },
      { message: label + ' token colors in ' + theme },
    )
    .toBe(5);
  const b = luminance(background);
  for (const token of normal) {
    const a = luminance(token);
    expect(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      label + ' ' + token + ' on ' + background,
    ).toBeGreaterThanOrEqual(4.5);
  }
  await input.press('Control+a');
  await expect(page.locator('.monaco-editor .selected-text').first()).toBeVisible();
  await expect.poll(async () => (await palette()).colors).toEqual(normal);
  await page.getByRole('combobox', { name: 'Solution language' }).focus();
  await expect.poll(async () => (await palette()).colors).toEqual(normal);
  return normal;
}

test('packaged offline editor preserves every draft, palette, caret and export', async () => {
  // The offline script starts a private X server. Never overwrite the desktop user's clipboard.
  test.skip(!process.env.INTERVIEW_OFFLINE_DISPLAY, 'Requires the isolated Linux display');
  test.setTimeout(120_000);
  const data = await mkdtemp(join(tmpdir(), 'iw-offline-drafts-'));
  let app = await launch(data, '', undefined, 'bundled');
  try {
    let page = await app.firstWindow();
    await openOfflineEditor(page);
    const select = () => page.getByRole('combobox', { name: 'Solution language' });
    const drafts: Record<string, string> = {};
    const lightColors: Record<string, string[]> = {};
    for (const theme of ['light', 'dark']) {
      await page.getByRole('button', { name: 'Open settings' }).click();
      await page.getByLabel('Color theme').selectOption(theme);
      await page.getByRole('button', { name: 'Close settings' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-color-theme', theme);
      for (const [id, [label]] of Object.entries(languages)) {
        await test.step(label + ' in ' + theme, async () => {
          await select().selectOption(id);
          const input = page.getByRole('textbox', { name: label + ' solution editor' });
          if (theme === 'light') {
            const indent = id === 'go' ? '\t' : '    ';
            const comment = (id === 'python' ? '# ' : '// ') + label;
            drafts[id] = comment + '\n' + indent + 'return trace("value", 7)';
            await input.press('Control+a');
            await input.press('Backspace');
            await input.press('Tab');
            await input.pressSequentially('ret');
            await expect(input).toHaveValue(indent + 'ret');
            await input.press('Control+Space');
            await page
              .locator('.suggest-widget')
              .getByText('return', { exact: true })
              .first()
              .waitFor();
            await input.press('Enter');
            await expect(input).toHaveValue(indent + 'return');
            await input.press('Control+a');
            await input.pressSequentially(')');
            await expect(page.locator('.squiggly-error').first()).toBeVisible();
            await input.press('Control+a');
            await app.evaluate(({ clipboard }, code) => clipboard.writeText(code), drafts[id]);
            await input.press('Control+v');
            // Leave this edit to autosave. Do not use the Save command.
            await expect
              .poll(async () =>
                page.evaluate(
                  async (lang) =>
                    (await window.interview.snapshot()).sessions.find(
                      (s) => (s.language ?? 'python') === lang,
                    )?.code,
                  id,
                ),
              )
              .toBe(drafts[id]);
            lightColors[id] = await verifyPalette(page, label, theme);
          } else {
            await expect(page.locator('.view-lines')).toContainText(label);
            await input.focus();
            await expect
              .poll(() =>
                input.evaluate((el: HTMLTextAreaElement) =>
                  el.value.slice(el.selectionStart, el.selectionEnd),
                ),
              )
              .toBe(drafts[id]);
            expect(await verifyPalette(page, label, theme)).not.toEqual(lightColors[id]);
          }
          await test.info().attach('offline-editor-' + id + '-' + theme, {
            body: await page.screenshot(),
            contentType: 'image/png',
          });
        });
      }
    }
    await app.close();
    app = await launch(data, '', undefined, 'bundled');
    page = await app.firstWindow();
    await expectBundledCatalog(page);
    await expect(page.locator('html')).toHaveAttribute('data-color-theme', 'dark');
    for (const [id, [label, extension]] of Object.entries(languages)) {
      await select().selectOption(id);
      await expect(page.getByRole('textbox', { name: label + ' solution editor' })).toBeVisible();
      await expect(page.locator('.view-lines')).toContainText(label);
      const output = join(data, 'export.' + extension);
      // Only replace the OS file picker. The app still writes the user's solution.
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, output);
      await page.getByRole('button', { name: 'Export solution' }).click();
      await expect
        .poll(() => readFile(output, 'utf8').catch(() => null), {
          message: label + ' restored export',
        })
        .toBe(drafts[id]);
    }
  } finally {
    await app.close();
  }
});
