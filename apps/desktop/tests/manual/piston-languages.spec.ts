import { expect, test, type Page } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import question from '../../../../problems/examples/0012-training-mix-segment.json' with { type: 'json' };
import replacements from '../../../../tests/fixtures/piston-return-cap.json' with { type: 'json' };
import { languages, type Language } from '../../src/shared/languages';
import { launch } from '../e2e/desktop';

const cases = question.test_cases.python;
const expected = cases.map(({ input, expected }, index) => ({
  index,
  input,
  expected,
  actual: input[1],
  passed: input[1] === expected,
  error: null,
}));
const passed = expected.filter((row) => row.passed).length;
const failed = expected.find((row) => !row.passed)!;

async function current(page: Page, language: Language) {
  return page.evaluate(async (language) => {
    const state = await window.interview.snapshot();
    if (state.error) throw new Error(state.error);
    return state.sessions.find((s) => (s.language ?? 'python') === language);
  }, language);
}

for (const language of Object.keys(languages) as Language[]) {
  test(`${language} runs the diagnostic, retries a case, submits and reopens through local Piston`, async () => {
    test.skip(
      process.env.INTERVIEW_TEST_REAL_PISTON_LANGUAGES !== '1',
      'Requires local Piston with all eight runtimes.',
    );
    expect(
      process.env.INTERVIEW_DESKTOP_EXECUTABLE,
      'Run the source build so Python also uses Piston',
    ).toBeFalsy();
    const directory = await mkdtemp(join(tmpdir(), 'iw-piston-language-'));
    let app = await launch(directory);
    try {
      const page = await app.firstWindow();
      await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: new RegExp(question.title) }).click();
      await page.getByRole('combobox', { name: 'Solution language' }).selectOption(language);
      const editor = page.getByRole('textbox', {
        name: languages[language][0] + ' solution editor',
      });
      await expect(editor).toBeVisible();
      expect(await page.evaluate(() => window.interview.snapshot())).toMatchObject({
        customRunner: 'piston',
        settings: {
          connection: 'local',
          managedSandbox: false,
          pistonUrl: 'http://127.0.0.1:2000',
        },
      });
      const starter = (await current(page, language))!.code;
      const [placeholder, statement] = replacements[language];
      expect(starter.split(placeholder)).toHaveLength(2);
      const code = starter.replace(placeholder, statement);
      await editor.press('ControlOrMeta+a');
      await editor.evaluate((element, text) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      }, code);
      await page.getByRole('button', { name: 'Run tests', exact: true }).click();
      await expect
        .poll(async () => (await current(page, language))?.runId, { timeout: 60_000 })
        .toBeTruthy();
      const run = (await current(page, language))!;
      const check = {
        code,
        testedCode: code,
        submitted: false,
        resultStale: false,
        result: {
          tests_total: cases.length,
          tests_passed: passed,
          all_passed: false,
          tests: expected,
        },
      };
      expect(run).toMatchObject(check);
      await expect(page.getByText(`${passed} of ${cases.length} tests passed`)).toBeVisible();
      await page
        .locator('.test-case.failed')
        .first()
        .getByRole('button', { name: 'Rerun this input' })
        .click();
      await expect
        .poll(async () => (await current(page, language))?.customRun, { timeout: 30_000 })
        .toMatchObject({
          code,
          input: JSON.stringify(failed.input),
          output: JSON.stringify(failed.actual),
          error: null,
        });
      await expect(page.locator('.custom-case .test-detail')).toContainText('Expected');
      expect((await current(page, language))?.runId).toBe(run.runId);
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
      await expect
        .poll(async () => (await current(page, language))?.runId, { timeout: 60_000 })
        .not.toBe(run.runId);
      const submitted = (await current(page, language))!;
      expect(submitted).toMatchObject(check);
      await expect(page.getByText(`${passed} of ${cases.length} tests passed`)).toBeVisible();
      await app.close();
      app = await launch(directory);
      const reopened = await app.firstWindow();
      await expect(reopened.getByText('MCP connected · 5 problems')).toBeVisible({
        timeout: 20_000,
      });
      await expect(reopened.getByText(`${passed} of ${cases.length} tests passed`)).toBeVisible();
      expect(await current(reopened, language)).toMatchObject({
        ...check,
        runId: submitted.runId,
        customRun: submitted.customRun,
      });
    } finally {
      await app.close();
    }
  });
}
