import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import question from '../../../../problems/examples/0012-training-mix-segment.json' with { type: 'json' };
import { isLanguage, languages, type Language } from '../../src/shared/languages';
import { expectBundledCatalog } from '../e2e/bundled-python';
import { launch } from '../e2e/desktop';

// Use the same three statements in every guest. Only the local variable changes.
const drafts: Record<Language, string> = {
  python: `def longest_balanced_training_segment(lessons, max_per_category):
    total = max_per_category
    total = total + 2
    return total`,
  cpp: `#include <string>
#include <vector>
long long longest_balanced_training_segment(std::vector<std::string> lessons, long long max_per_category) {
    long long total = max_per_category;
    total = total + 2;
    return total;
}`,
  go: `func longest_balanced_training_segment(lessons []string, max_per_category int) int {
    total := max_per_category
    total = total + 2
    return total
}`,
  java: `class Solution {
    public static long longest_balanced_training_segment(String[] lessons, long max_per_category) {
        long total = max_per_category;
        total = total + 2;
        return total;
    }
}`,
  csharp: `class Solution {
    public static long longest_balanced_training_segment(string[] lessons, long max_per_category) {
        long total = max_per_category;
        total = total + 2;
        return total;
    }
}`,
  rust: `fn longest_balanced_training_segment(lessons: Vec<String>, max_per_category: i64) -> i64 {
    let mut total = max_per_category;
    total = total + 2;
    return total;
}`,
  javascript: `function longest_balanced_training_segment(lessons, max_per_category) {
    let total = max_per_category;
    total = total + 2;
    return total;
}`,
  typescript: `function longest_balanced_training_segment(lessons: string[], max_per_category: number): number {
    let total = max_per_category;
    total = total + 2;
    return total;
}`,
};

const selection = process.env.INTERVIEW_DESKTOP_TEST_SANDBOX_LANGUAGES;
const selected = selection && selection !== 'all' ? selection.split(',') : Object.keys(languages);
const packaged = Boolean(process.env.INTERVIEW_DESKTOP_EXECUTABLE);

for (const language of selected) {
  if (!isLanguage(language)) throw new Error('Unknown debugger language ' + language);
  const runner = packaged && language === 'python' ? 'bundled' : 'piston';
  test(`${language} records local values and highlights the selected line with ${runner}`, async () => {
    test.skip(process.env.INTERVIEW_TEST_REAL_PISTON_LANGUAGES !== '1', 'Requires local Piston.');
    const data = await mkdtemp(join(tmpdir(), 'iw-piston-debugger-'));
    const app = await launch(data, '', undefined, 'bundled');
    try {
      expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(packaged);
      const page = await app.firstWindow();
      await expectBundledCatalog(page);
      await page.getByRole('textbox', { name: 'Search problems' }).fill(question.id);
      await page.getByRole('button', { name: new RegExp(question.title) }).click();
      await page.getByRole('combobox', { name: 'Solution language' }).selectOption(language);
      const editor = page.getByRole('textbox', {
        name: languages[language][0] + ' solution editor',
      });
      await editor.press('ControlOrMeta+a');
      const code = drafts[language];
      await editor.evaluate((element, text) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      }, code);
      await page.getByRole('button', { name: 'CUSTOM INPUT' }).click();
      const input = page.getByLabel('Function arguments as a JSON array');
      const args = '[["sql","api","sql","sql","testing"],2]';
      await input.fill(args);
      const session = async () =>
        (await page.evaluate(() => window.interview.snapshot())).sessions.find(
          (item) => (item.language ?? 'python') === language,
        );
      await expect.poll(async () => (await session())?.code).toBe(code);
      expect(await page.evaluate(() => window.interview.snapshot())).toMatchObject({
        customRunner: runner,
        settings: {
          connection: 'local',
          managedSandbox: false,
          pistonUrl: 'http://127.0.0.1:2000',
        },
      });
      await page.getByRole('button', { name: 'Debug custom input' }).click();
      const recording = page.getByRole('region', { name: 'Recorded execution' });
      await expect(recording).toContainText('Return value 4', { timeout: 45_000 });
      const locals = recording.getByRole('table', { name: 'Local variables' });
      const total = locals
        .getByRole('row')
        .filter({ has: page.getByText('total', { exact: true }) });
      const first = code.split('\n').findIndex((line) => line.includes('total')) + 1;
      const highlight = page.locator('.monaco-editor .debug-current-line');
      async function checkLine(line: number) {
        await expect(recording).toContainText('Line ' + line);
        const number = page
          .locator('.monaco-editor .line-numbers')
          .filter({ hasText: new RegExp('^' + line + '$') });
        await expect(highlight).toBeVisible();
        await expect
          .poll(async () => {
            const [mark, gutter] = await Promise.all([
              highlight.boundingBox(),
              number.boundingBox(),
            ]);
            return mark && gutter ? Math.abs(mark.y - gutter.y) : Infinity;
          })
          .toBeLessThan(2);
      }
      await checkLine(first);
      await expect(total).toHaveCount(0);
      await recording.getByRole('button', { name: 'Step forward' }).click();
      await checkLine(first + 1);
      await expect(total.getByRole('cell')).toHaveText('2');
      await recording.getByRole('button', { name: 'Step back' }).click();
      await checkLine(first);
      await expect(total).toHaveCount(0);
      await recording.getByRole('spinbutton', { name: 'Breakpoint line' }).fill(String(first + 2));
      await recording.getByRole('button', { name: 'Continue to breakpoint' }).click();
      await checkLine(first + 2);
      await expect(total.getByRole('cell')).toHaveText('4');
      await recording.getByRole('button', { name: 'Close debugger' }).click();
      await expect(highlight).toHaveCount(0);
      await expect(recording).toHaveCount(0);
      await expect(input).toHaveValue(args);
      const after = await session();
      expect(after).toMatchObject({ code, result: null, submitted: false });
      expect(after?.customRun).toBeUndefined();
    } finally {
      await app.close();
    }
  });
}
