import { demoClick, demoSelect, demoType } from '../../scripts/demo-input';
import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from '../e2e/desktop';
import { recordJourney } from './recorder';

test('queue reminders, reflection history, and draft recovery after restart', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-visual-queue-'));
  let app = await launch(data);
  const answer = 'I can explain the input contract before I write code.';
  const nextDraft = 'Next time, check the boundary cases without opening my notes.';
  let attemptId = '';
  let itemId = '';
  try {
    let page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    let dialog = page.getByRole('dialog', { name: 'Practice queue', exact: true });
    const cards = dialog.locator('.practice-queue-card');
    await recordJourney(
      page,
      'practice-queue',
      'AI off. Real local reminders and reflections.',
      async (step) => {
        await step(
          'Start a coding practice',
          'The local backend creates one coding attempt.',
          async () => {
            await demoClick(page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }));
            await expect(page.getByTestId('code-editor')).toBeVisible();
            const state = await page.evaluate(() => window.interview.snapshot());
            expect(state.sessions).toHaveLength(1);
            attemptId = state.sessions[0].attemptId;
          },
        );
        await step('Open the practice queue', 'The new workspace has no reminders.', async () => {
          await demoClick(page.getByRole('button', { name: 'Practice queue', exact: true }));
          await expect(dialog.getByLabel('Practice to revisit')).toBeEnabled();
          await expect(cards).toHaveCount(0);
          expect((await page.evaluate(() => window.interview.practiceQueue())).items).toEqual([]);
        });
        await step(
          'Check an invalid reminder delay',
          'A negative delay disables Add to queue.',
          async () => {
            await demoSelect(dialog.getByLabel('Practice to revisit'), `coding:${attemptId}`);
            const delayField = dialog.getByLabel('Reminder delay (days)');
            // Prefix the existing digit so the number field always has a complete value.
            await demoClick(delayField);
            await delayField.press('Home');
            await delayField.press('-');
            await expect(delayField).toHaveValue('-1');
            await expect(
              dialog.getByRole('button', { name: 'Add to queue', exact: true }),
            ).toBeDisabled();
          },
        );
        await step('Add a reminder for today', 'One reminder appears in Due now.', async () => {
          await demoType(dialog.getByLabel('Reminder delay (days)'), '0', true);
          await demoClick(dialog.getByRole('button', { name: 'Add to queue', exact: true }));
          await expect(cards).toHaveCount(1);
          await expect(cards).toContainText('Merge Nearby Delivery Holds');
          const queue = await page.evaluate(() => window.interview.practiceQueue());
          expect(queue.items).toHaveLength(1);
          expect(queue.items[0].source_id).toBe(attemptId);
          itemId = queue.items[0].id;
        });
        await step(
          'Filter for system design',
          'The coding reminder is hidden without being removed.',
          async () => {
            await demoSelect(dialog.getByLabel('Practice type'), 'design');
            await expect(cards).toHaveCount(0);
            expect(
              (await page.evaluate(() => window.interview.practiceQueue())).items,
            ).toHaveLength(1);
          },
        );
        await step('Show coding reminders', 'The same coding reminder returns.', async () => {
          await demoSelect(dialog.getByLabel('Practice type'), 'coding');
          await expect(cards).toHaveCount(1);
        });
        await step(
          'Pause the reminder',
          'The reminder leaves Due now and has a saved paused state.',
          async () => {
            await demoClick(dialog.getByRole('button', { name: 'Pause reminder', exact: true }));
            await expect(cards).toHaveCount(0);
            expect(
              (await page.evaluate(() => window.interview.practiceQueue())).items[0].paused,
            ).toBe(true);
          },
        );
        await step(
          'Inspect paused reminders',
          'The paused card offers Resume reminder.',
          async () => {
            await demoClick(dialog.getByRole('button', { name: 'Paused', exact: true }));
            await expect(
              dialog.getByRole('button', { name: 'Resume reminder', exact: true }),
            ).toBeVisible();
          },
        );
        await step('Resume the reminder', 'The saved reminder is active again.', async () => {
          await demoClick(dialog.getByRole('button', { name: 'Resume reminder', exact: true }));
          await expect(cards).toHaveCount(0);
          expect(
            (await page.evaluate(() => window.interview.practiceQueue())).items[0].paused,
          ).toBe(false);
          await demoClick(dialog.getByRole('button', { name: /^Due now/ }));
          await expect(cards).toHaveCount(1);
        });
        await step(
          'Move the reminder to tomorrow',
          'The reminder moves from Due now to Upcoming.',
          async () => {
            await demoType(dialog.getByLabel('Reminder delay (days)'), '1', true);
            await demoClick(dialog.getByRole('button', { name: 'Move reminder', exact: true }));
            await expect(cards).toHaveCount(0);
            await demoClick(dialog.getByRole('button', { name: 'Upcoming', exact: true }));
            await expect(cards).toHaveCount(1);
          },
        );
        await step(
          'Move the reminder back to today',
          'The reminder returns to Due now.',
          async () => {
            await demoType(dialog.getByLabel('Reminder delay (days)'), '0', true);
            await demoClick(dialog.getByRole('button', { name: 'Move reminder', exact: true }));
            await expect(cards).toHaveCount(0);
            await demoClick(dialog.getByRole('button', { name: /^Due now/ }));
            await expect(cards).toHaveCount(1);
          },
        );
        await step('Refresh the queue', 'Refresh retains the same saved reminder.', async () => {
          await demoClick(dialog.getByRole('button', { name: 'Refresh queue', exact: true }));
          await expect(
            dialog.getByRole('button', { name: 'Refresh queue', exact: true }),
          ).toBeEnabled();
          await expect(cards).toHaveCount(1);
          expect((await page.evaluate(() => window.interview.practiceQueue())).items[0].id).toBe(
            itemId,
          );
        });
        await step(
          'Open recall and reflection',
          'An empty recall answer cannot be submitted.',
          async () => {
            await demoClick(dialog.getByRole('button', { name: 'Recall & reflect', exact: true }));
            await expect(dialog.getByLabel('Your recall answer')).toHaveValue('');
            await expect(
              dialog.getByRole('button', { name: 'Save reflection & next review', exact: true }),
            ).toBeDisabled();
          },
        );
        await step('Write a recall answer', 'The answer is saved as a local draft.', async () => {
          await demoType(dialog.getByLabel('Your recall answer'), answer);
          await expect(dialog.getByText('Draft saved locally', { exact: true })).toBeVisible();
          await expect
            .poll(() => page.evaluate((id) => window.interview.loadReflectionDraft(id), itemId))
            .toMatchObject({ answer });
        });
        await step(
          'Record what needs practice',
          'The reflection contains a takeaway, next step, and self-rating.',
          async () => {
            await demoType(
              dialog.getByLabel('What needed help or surprised you?'),
              'Boundary cases need more practice.',
            );
            await demoType(
              dialog.getByLabel('Next independent step'),
              'Write a small counterexample first.',
            );
            await demoSelect(dialog.getByLabel('Your self-rating'), 'with_effort');
            await expect(
              dialog.getByRole('button', { name: 'Save reflection & next review', exact: true }),
            ).toBeEnabled();
          },
        );
        await step(
          'Save the reflection',
          'One reflection is stored and a future review is scheduled.',
          async () => {
            await demoClick(
              dialog.getByRole('button', { name: 'Save reflection & next review', exact: true }),
            );
            await expect(dialog.getByText(/Reflection saved\. Next reminder:/)).toBeVisible();
            const reflections = await page.evaluate(
              (id) => window.interview.practiceReflections(id),
              itemId,
            );
            expect(reflections).toHaveLength(1);
            expect(reflections[0]).toMatchObject({
              answer,
              self_rating: 'with_effort',
              takeaway: 'Boundary cases need more practice.',
              next_action: 'Write a small counterexample first.',
            });
            const queue = await page.evaluate(() => window.interview.practiceQueue());
            expect(queue.items[0].review_count).toBe(1);
            expect(Date.parse(queue.items[0].due_at)).toBeGreaterThan(Date.now());
            await expect(dialog.getByLabel('Your recall answer')).toHaveValue('');
          },
        );
        await step(
          'Read reflection history',
          'History shows the submitted answer exactly once.',
          async () => {
            await demoClick(dialog.locator('.practice-reflection-history summary'));
            await expect(dialog.locator('.practice-reflection-history article')).toHaveCount(1);
            await expect(dialog.locator('.practice-reflection-history article')).toContainText(
              answer,
            );
            await dialog
              .locator('.practice-reflection-history article p')
              .last()
              .scrollIntoViewIfNeeded();
          },
        );
        await step(
          'Start the next recall draft',
          'A new draft is saved without adding another reflection.',
          async () => {
            await demoType(dialog.getByLabel('Your recall answer'), nextDraft);
            await expect
              .poll(() => page.evaluate((id) => window.interview.loadReflectionDraft(id), itemId))
              .toMatchObject({ answer: nextDraft });
            expect(
              await page.evaluate((id) => window.interview.practiceReflections(id), itemId),
            ).toHaveLength(1);
          },
        );
        await step(
          'Open the saved practice',
          'The original coding attempt opens without creating another attempt.',
          async () => {
            await demoClick(
              dialog.getByRole('button', { name: 'Open saved practice', exact: true }),
            );
            await expect(dialog).toBeHidden();
            await expect(page.getByTestId('code-editor')).toBeVisible();
            const state = await page.evaluate(() => window.interview.snapshot());
            expect(state.sessions).toHaveLength(1);
            expect(state.sessions[0].attemptId).toBe(attemptId);
          },
        );
      },
    );
    await app.close();
    app = await launch(data);
    page = await app.firstWindow();
    await expect(page.getByText('MCP connected · 5 problems')).toBeVisible({ timeout: 20_000 });
    dialog = page.getByRole('dialog', { name: 'Practice queue', exact: true });
    await recordJourney(
      page,
      'queue-restart',
      'Real app restart. Same local workspace and saved data.',
      async (step) => {
        await step(
          'Inspect reminders after restart',
          'The scheduled coding reminder remains in Upcoming.',
          async () => {
            await demoClick(page.getByRole('button', { name: 'Practice queue', exact: true }));
            await expect(dialog.getByLabel('Practice to revisit')).toBeEnabled();
            await demoClick(dialog.getByRole('button', { name: 'Upcoming', exact: true }));
            await expect(dialog.locator('.practice-queue-card')).toHaveCount(1);
            await expect(dialog.locator('.practice-queue-card')).toContainText(
              'Merge Nearby Delivery Holds',
            );
          },
        );
        await step(
          'Recover the unfinished recall draft',
          'The exact unsent text survives the restart.',
          async () => {
            await demoClick(dialog.getByRole('button', { name: 'Recall & reflect', exact: true }));
            await expect(dialog.getByLabel('Your recall answer')).toHaveValue(nextDraft);
            await dialog.getByLabel('Your recall answer').scrollIntoViewIfNeeded();
          },
        );
        await step(
          'Verify saved history after restart',
          'The saved reflection remains separate from the unfinished draft.',
          async () => {
            await demoClick(dialog.locator('.practice-reflection-history summary'));
            await expect(dialog.locator('.practice-reflection-history article')).toHaveCount(1);
            await expect(dialog.locator('.practice-reflection-history article')).toContainText(
              answer,
            );
            await dialog
              .locator('.practice-reflection-history article p')
              .last()
              .scrollIntoViewIfNeeded();
            expect(
              await page.evaluate((id) => window.interview.practiceReflections(id), itemId),
            ).toHaveLength(1);
          },
        );
      },
    );
  } finally {
    await app.close().catch(() => {});
  }
});
