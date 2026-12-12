import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';
import { pasteAccountDraft } from './account-fixture';

test('read a complete question beside the editor and recover the same draft at minimum width', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'interview-question-panel-')));
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 660));
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    const panel = page.getByRole('article', { name: 'Merge Nearby Delivery Holds' });
    await expect(panel.getByRole('heading', { name: 'Constraints' })).toBeAttached();
    await expect(panel.getByRole('heading', { name: 'Examples' })).toBeAttached();
    const editor = page.getByTestId('code-editor');
    const left = await panel.boundingBox();
    const right = await editor.boundingBox();
    if (!left || !right) throw new Error('The question and editor must both be visible');
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(right.width).toBeGreaterThan(310);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1040,
    );
    const divider = await page.getByRole('separator', { name: 'Resize coach panel' }).boundingBox();
    if (!divider) throw new Error('The coach resize control must be visible');
    await page.mouse.move(divider.x + divider.width / 2, divider.y + 20);
    await page.mouse.down();
    await page.mouse.move(0, divider.y + 20);
    await page.mouse.up();
    await expect.poll(async () => (await editor.boundingBox())?.width ?? 0).toBeGreaterThan(310);
    const submit = await page.getByRole('button', { name: 'Submit', exact: true }).boundingBox();
    const coach = await page.locator('.coach-panel').boundingBox();
    if (!submit || !coach) throw new Error('The submit button and coach must be visible');
    expect(submit.x + submit.width).toBeLessThanOrEqual(coach.x);
    await panel.focus();
    await page.keyboard.press('End');
    await expect.poll(() => panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

    await pasteAccountDraft(page, '# kept after reading\n');
    const hide = page.getByRole('button', { name: 'Hide question' });
    await hide.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Show question' }).click();
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'problem.md', exact: true }).click();
    await expect(page.getByRole('article', { name: 'Merge Nearby Delivery Holds' })).toHaveCount(1);
    await expect(page.locator('.editor-area .problem-description')).toBeVisible();
    await page.getByRole('button', { name: 'solution.py', exact: true }).click();
    await expect(page.locator('.monaco-editor .view-lines')).toContainText('# kept after reading');
    await expect(panel).toBeVisible();
  } finally {
    await app.close();
  }
});

test('question, editor, and coach remain usable at laptop and desktop sizes', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'interview-reader-width-')));
  try {
    const page = await app.firstWindow();
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await expect(page.getByTestId('code-editor')).toBeVisible();
    await expect(page.locator('.question-reader .markdown')).toHaveCSS('font-size', '16px');
    await expect(page.locator('.toolbar-actions .primary')).toHaveCSS('font-size', '14px');
    for (const [width, height] of [
      [1366, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
      const layout = await page.evaluate(() => {
        const bounds = (name: string) => document.querySelector(name)!.getBoundingClientRect();
        return {
          question: bounds('.question-reader').width,
          editor: bounds('.editor-column').width,
          height: bounds('.editor-area').height,
          submit: bounds('.toolbar-actions .primary').height,
          overlaps: bounds('.toolbar-actions .primary').right > bounds('.coach-panel').left,
          clipped: [
            '.question-reader .problem-description',
            '.toolbar-actions',
            '.results-tabs',
            '.topbar',
            '.coach-heading',
          ].filter((name) => {
            const el = document.querySelector(name)!;
            return el.scrollWidth > el.clientWidth + 1;
          }),
        };
      });
      const context = `${width} × ${height} with question and coach open`;
      expect(layout.question, context).toBeGreaterThanOrEqual(340);
      expect(layout.editor, context).toBeGreaterThanOrEqual(550);
      expect(layout.height, context).toBeGreaterThanOrEqual(225);
      expect(layout.submit, context).toBeGreaterThanOrEqual(36);
      expect(layout.overlaps, context).toBe(false);
      expect(layout.clipped, context).toEqual([]);
    }
  } finally {
    await app.close();
  }
});

test('wording reports copy only the current question ID and section', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'iw-wording-report-')));
  try {
    const page = await app.firstWindow();
    const copies = () => app.evaluate(() => Reflect.get(globalThis, 'reports') as string[]);
    await app.evaluate(({ clipboard }) => {
      const reports: string[] = [];
      Object.assign(globalThis, { reports });
      clipboard.writeText = async (text) => {
        reports.push(text);
      };
    });
    const flag = async (section: string, report: string) => {
      const previous = await copies();
      await page.getByText('Flag unclear wording', { exact: true }).click();
      await page.getByLabel('Unclear section').selectOption(section);
      await expect(page.getByLabel('Report to copy')).toHaveValue(report);
      expect(await copies()).toEqual(previous);
      await page.getByRole('button', { name: 'Copy report' }).click();
      await expect.poll(copies).toEqual([...previous, report]);
    };
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await pasteAccountDraft(page, '# private code\n');
    await flag(
      'Worked examples',
      '0015-delivery-hold-clusters · Unclear wording · Worked examples',
    );
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a Ticket Reservation Service/ })
      .first()
      .click();
    await page.getByRole('textbox', { name: 'Scope answer' }).fill('Private design');
    await flag('Requirements', 'design-ticket-reservations · Unclear wording · Requirements');
  } finally {
    await app.close();
  }
});
