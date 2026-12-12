import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { languages } from '../../src/shared/languages';
import { launch } from './desktop';

test('all languages retain syntax colors, keyboard navigation and separate drafts', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'iw-keyboard-')));
  try {
    await app.context().setOffline(true);
    const page = await app.firstWindow();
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
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    const select = page.getByRole('combobox', { name: 'Solution language' });
    for (const [id, [label, extension]] of Object.entries(languages)) {
      await select.selectOption(id);
      const input = page.getByRole('textbox', { name: label + ' solution editor' });
      await input.press('ControlOrMeta+a');
      const indent = id === 'go' ? '\t' : '    ';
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
      if (id !== 'python') {
        await expect(page.getByRole('button', { name: 'Run tests', exact: true })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeDisabled();
      }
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
      await expect(input).not.toBeFocused();
    }
    await select.selectOption('python');
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('return 7 # Python');
  } finally {
    await app.close();
  }
});
