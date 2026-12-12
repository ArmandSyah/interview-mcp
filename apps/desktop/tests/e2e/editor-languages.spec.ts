import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { languages } from '../../src/shared/languages';
import { launch } from './desktop';

test('all languages retain syntax colors, keyboard navigation and separate drafts', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'iw-keyboard-')));
  try {
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    const select = page.getByRole('combobox', { name: 'Solution language' });
    for (const [id, [label]] of Object.entries(languages)) {
      await select.selectOption(id);
      const input = page.getByRole('textbox', { name: label + ' solution editor' });
      await input.press('ControlOrMeta+a');
      const text = 'return 7 ' + (id === 'python' ? '#' : '//') + ' ' + label;
      await page.keyboard.insertText(text);
      const lines = page.locator('.monaco-editor .view-lines');
      await expect(lines).toContainText(text);
      const colors = () =>
        lines
          .locator('.view-line span span')
          .evaluateAll((spans) => new Set(spans.map((el) => getComputedStyle(el).color)).size);
      await expect.poll(colors).toBeGreaterThanOrEqual(3);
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
      await expect.poll(saved).toBe((id === 'go' ? '\t' : '    ') + text);
      await input.press('Shift+Tab');
      await input.press('ControlOrMeta+s');
      await expect.poll(saved).toBe(text);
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
