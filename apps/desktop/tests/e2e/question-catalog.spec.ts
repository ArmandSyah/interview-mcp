import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';

test('question library filters without starting attempts and reopens the same saved session', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'interview-question-library-')));
  try {
    const page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    const browse = page.getByRole('button', { name: 'Browse questions' });
    const dialog = page.getByRole('dialog', { name: 'Question library' });
    const search = dialog.getByRole('textbox', { name: 'Search the question library' });
    const title = 'Merge Nearby Delivery Holds';
    const choose = dialog.getByRole('button', { name: title, exact: true });
    await browse.focus();
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();
    await expect(dialog.getByRole('status')).toHaveText('5 questions');
    await expect(dialog.getByRole('option', { name: 'Easy (0)' })).toHaveJSProperty(
      'disabled',
      true,
    );
    await expect(dialog.getByRole('option', { name: 'Medium (5)' })).toHaveJSProperty(
      'disabled',
      false,
    );
    await page.keyboard.type('sliding window');
    await expect(dialog.getByRole('status')).toHaveText('1 question');
    await expect(
      dialog.getByRole('button', { name: 'Longest Lesson Run With a Limit per Category' }),
    ).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('combobox', { name: 'Topic', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    const difficulty = dialog.getByRole('combobox', { name: 'Difficulty', exact: true });
    await expect(difficulty).toBeFocused();
    // Native select popups use different arrow and commit gestures on each operating system.
    await difficulty.selectOption('medium');
    await expect(difficulty).toHaveValue('medium');
    await search.fill('  0015-delivery  ');
    await dialog.getByLabel('Topic', { exact: true }).selectOption('interval-merge');
    await expect(dialog.getByRole('status')).toHaveText('1 question');
    await dialog.getByLabel('Practice status').selectOption('Submitted');
    await expect(dialog.getByText('No questions match these filters.')).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Practice status' }).focus();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Clear filters' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(search).toBeFocused();
    await expect(dialog.getByRole('status')).toHaveText('5 questions');
    await page.keyboard.press('Escape');
    await expect(browse).toBeFocused();
    expect(
      await page.evaluate(async () => (await window.interview.snapshot()).sessions.length),
    ).toBe(0);
    await browse.click();
    await choose.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('code-editor')).toBeVisible();
    const attempt = await page.evaluate(
      async () => (await window.interview.snapshot()).sessions[0].attemptId,
    );
    await browse.click();
    await dialog.getByLabel('Practice status').selectOption('In progress');
    await expect(dialog.getByRole('status')).toHaveText('1 question');
    await choose.click();
    await expect(dialog).toHaveCount(0);
    expect(
      await page.evaluate(async () =>
        (await window.interview.snapshot()).sessions.map((s) => s.attemptId),
      ),
    ).toEqual([attempt]);
  } finally {
    await app.close();
  }
});
