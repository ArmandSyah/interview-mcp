import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { variants } from '../../../../shared/coaching/catalog';
import { libraryIds as ids, bundledIds, connectedStatus } from '../published-catalog';
import { launch } from './desktop';

test('the default coding library opens its first and last questions and retains both drafts', async () => {
  const defaultCount = ids.length - variants.size;
  expect(bundledIds.length).toBeGreaterThan(1);
  expect(new Set(ids).size).toBe(ids.length);
  const data = await mkdtemp(join(tmpdir(), 'interview-published-catalog-'));
  let app = await launch(data, '', undefined, 'bundled');
  try {
    let page = await app.firstWindow();
    await expect(page.getByText(connectedStatus)).toBeVisible({ timeout: 20_000 });
    const problems = await page.evaluate(async () => (await window.interview.snapshot()).problems);
    expect(problems.map((problem) => problem.id).sort()).toEqual(ids);
    await expect(page.locator('.problem-card')).toHaveCount(defaultCount);
    await page.getByRole('button', { name: 'Show variants', exact: true }).click();
    await expect(page.locator('.problem-card')).toHaveCount(ids.length);
    const titleOf = (id: string) => {
      const { title, tier } = problems.find((problem) => problem.id === id)!;
      return title + (tier === 'pro' ? ' · Pro' : '');
    };
    const notes = await page
      .locator('.problem-list .variant-note')
      .evaluateAll((items) =>
        items.map((note) => [
          note.previousElementSibling?.querySelector('.problem-title')?.textContent,
          note.textContent,
        ]),
      );
    expect(notes).toHaveLength(variants.size);
    for (const [id, { primary, difference }] of variants) {
      expect(notes).toContainEqual([titleOf(id), `Variant of ${titleOf(primary)}. ${difference}`]);
    }
    await page.getByRole('button', { name: 'Hide variants', exact: true }).click();
    const variantId = '0012-training-mix-segment';
    const primary = variants.get(variantId)!.primary;
    const search = page.getByRole('textbox', { name: 'Search problems' });
    await search.fill(variantId);
    await expect(page.locator('.problem-card')).toHaveCount(1);
    await page.getByRole('button', { name: `Open main question ${titleOf(primary)}` }).click();
    await expect(page.getByRole('article', { name: titleOf(primary), exact: true })).toBeVisible();
    await search.clear();
    const drafts = [];
    for (const id of [bundledIds[0], bundledIds.at(-1)!]) {
      const title = problems.find((problem) => problem.id === id)!.title;
      await page.getByRole('button', { name: 'Browse questions' }).click();
      const library = page.getByRole('dialog', { name: 'Question library' });
      await expect(library.getByRole('status')).toHaveText(`${defaultCount} questions`);
      if (id === bundledIds[0]) {
        await library.getByRole('button', { name: 'Show variants' }).click();
        await expect(library.getByRole('status')).toHaveText(`${ids.length} questions`);
        const links = await library
          .getByRole('button', { name: /Open main question/ })
          .evaluateAll((buttons) =>
            buttons.map((button) => [
              button.closest('tr')!.querySelector('button')!.textContent,
              button.parentElement!.textContent,
            ]),
          );
        expect(links).toHaveLength(variants.size);
        for (const [id, { primary, difference }] of variants) {
          expect(links).toContainEqual([
            titleOf(id),
            `Variant of ${titleOf(primary)}. ${difference}`,
          ]);
        }
      }
      await library.getByRole('textbox', { name: 'Search the question library' }).fill(id);
      await expect(library.getByRole('status')).toHaveText('1 question');
      await library.getByRole('button', { name: title, exact: true }).click();
      await expect(page.getByRole('article', { name: title, exact: true })).toBeVisible();
      if (id === '0001-category-burst-window') {
        const figure = page.getByRole('img', { name: /Positions 1 through 4/ });
        await expect(figure).toBeVisible();
        await expect
          .poll(() => figure.evaluate((el: HTMLImageElement) => el.naturalWidth))
          .toBeGreaterThan(0);
      }
      const code = `# Draft for ${id}\n`;
      const editor = page.getByRole('textbox', { name: 'Python solution editor' });
      await editor.press('ControlOrMeta+a');
      await page.keyboard.insertText(code);
      await expect
        .poll(async () => {
          const state = await page.evaluate(() => window.interview.snapshot());
          return state.sessions.find((session) => session.problem.id === id)?.code;
        })
        .toBe(code);
      drafts.push([id, code]);
    }
    await app.close();
    app = await launch(data, '', undefined, 'bundled');
    page = await app.firstWindow();
    await expect(page.getByText(connectedStatus)).toBeVisible({ timeout: 20_000 });
    const restored = await page.evaluate(() => window.interview.snapshot());
    expect(restored.sessions.map((session) => [session.problem.id, session.code]).sort()).toEqual(
      drafts,
    );
  } finally {
    await app.close();
  }
});
