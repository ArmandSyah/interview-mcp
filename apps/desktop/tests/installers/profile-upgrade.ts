import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desktopEnvironment } from '../desktop-environment';
import { pasteAccountDraft } from '../e2e/account-fixture';
import { expectBundledCatalog } from '../e2e/bundled-python';

const solution =
  'from heapq import nsmallest\n\ndef top_alert_ids(alerts, k):\n    return [key for _, key in nsmallest(k, ((-score, key) for score, key in alerts))]\n';

export async function capturePractice(page: Page) {
  const state = await page.evaluate(() => window.interview.snapshot());
  expect(state.settings.offlineMode).toBe(true);
  expect(state.sessions).toHaveLength(1);
  expect(state.designSessions).toHaveLength(1);
  const { attemptId, code, result, submitted, draftRevision, testedRevision, resultStale } =
    state.sessions[0];
  expect(submitted).toBe(true);
  expect(result).toMatchObject({ all_passed: true, tests_passed: 6, tests_total: 6 });
  const { id, latestCheckpointId } = state.designSessions[0];
  expect(latestCheckpointId).toBeTruthy();
  const history = await page.evaluate(() => window.interview.designCheckpoints());
  const checkpoint = history.find((item) => item.id === latestCheckpointId);
  if (!checkpoint) throw new Error(`Missing checkpoint ${latestCheckpointId} for session ${id}`);
  expect(checkpoint.notes.requirements).toBe(requirement);
  expect(checkpoint.session_id).toBe(id);
  const { notes, scene } = await page.evaluate((key) => window.interview.loadDesignDraft(key), id);
  expect(scene.elements.length).toBeGreaterThan(0);
  return {
    attemptId,
    code,
    result,
    submitted,
    draftRevision,
    testedRevision,
    resultStale,
    id,
    checkpoint,
    notes,
    elements: scene.elements,
  };
}

const requirement = 'Each short link must resolve to its saved destination.';
const editedRequirement = requirement + ' A link expires after seven days.';

async function openRequirements(page: Page) {
  const full = page.getByRole('button', { name: 'Full workspace', exact: true });
  const field = page.getByRole('textbox', { name: 'Requirements', exact: true });
  await full.or(field).first().waitFor();
  if (await full.isVisible()) await full.click();
  return field;
}

export async function savePractice(page: Page, solution: string) {
  const draft = solution + '# Unsubmitted edit before the update.\n';
  await pasteAccountDraft(page, draft);
  await page.getByRole('button', { name: 'System design', exact: true }).click();
  await page
    .getByRole('button', { name: /Design a URL Shortener/ })
    .first()
    .click();
  const field = await openRequirements(page);
  await field.fill(requirement);
  await expect(page.getByTestId('design-canvas').locator('.excalidraw')).toBeVisible();
  await page.getByRole('button', { name: '+ Client', exact: true }).click();
  await page.getByRole('button', { name: 'Checkpoint', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await window.interview.snapshot()).designSessions[0]?.latestCheckpointId,
      ),
    )
    .toBeTruthy();

  await field.fill(editedRequirement);
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { activeDesignSessionId } = await window.interview.snapshot();
        return (await window.interview.loadDesignDraft(activeDesignSessionId!)).notes.requirements;
      }),
    )
    .toBe(editedRequirement);
  const saved = await capturePractice(page);
  expect(
    saved.elements.some((element) => element.type === 'text' && element.text === 'Client'),
  ).toBe(true);
  expect(saved.code).toBe(draft);
  expect(saved.resultStale).toBe(true);
  expect(saved.testedRevision).toBeTruthy();
  expect(saved.draftRevision).not.toBe(saved.testedRevision);
  return saved;
}

export async function restoreCheckpoint(
  page: Page,
  saved: Awaited<ReturnType<typeof capturePractice>>,
) {
  const field = await openRequirements(page);
  await expect(field).toHaveValue(saved.notes.requirements, { timeout: 20_000 });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page
    .locator('.design-history-item')
    .filter({ hasText: saved.checkpoint.label })
    .getByRole('button', { name: 'Restore', exact: true })
    .click();
  await expect(field).toHaveValue(saved.checkpoint.notes.requirements);
  const restored = await page.evaluate((key) => window.interview.loadDesignDraft(key), saved.id);
  expect(restored.notes).toEqual(saved.checkpoint.notes);
  expect(restored.scene.elements).toEqual(saved.elements);
  const history = await page.evaluate(() => window.interview.designCheckpoints());
  expect(history).toContainEqual(
    expect.objectContaining({ label: 'Before restore', notes: saved.notes }),
  );
}

export async function checkProfileUpgrade() {
  const previous = process.env.INTERVIEW_DESKTOP_PREVIOUS_EXECUTABLE!;
  const candidate = process.env.INTERVIEW_DESKTOP_EXECUTABLE!;
  expect(previous).toBeTruthy();
  expect(candidate).toBeTruthy();
  const data = await mkdtemp(join(tmpdir(), 'workbench-upgrade-'));
  const env = {
    ...desktopEnvironment(data, '', process.env, 'bundled'),
    HOME: data,
    INTERVIEW_DESKTOP_PYTHON: join(data, 'no-system-python'),
  };

  async function open<T>(executablePath: string, run: (page: Page, version: string) => Promise<T>) {
    const app = await electron.launch({
      executablePath,
      args: process.platform === 'linux' ? ['--ozone-platform=x11'] : [],
      env,
    });
    try {
      const { version, packaged } = await app.evaluate(({ app }) => ({
        version: app.getVersion(),
        packaged: app.isPackaged,
      }));
      expect(packaged).toBe(true);
      await app.context().setOffline(true);
      const page = await app.firstWindow();
      await page.waitForLoadState('domcontentloaded');
      await expect
        .poll(() => page.evaluate(async () => (await window.interview.snapshot()).connection), {
          timeout: 20_000,
        })
        .toBe('connected');
      return await run(page, version);
    } finally {
      await app.close();
    }
  }

  const original = await open(previous, async (page, version) => {
    const enter = page.getByRole('button', { name: 'Practice offline', exact: true });
    if (await enter.isVisible()) await enter.click();
    await expect(page.getByText('Practicing offline', { exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'Search problems' }).fill('0008');
    await page.locator('.problem-card').click();
    await pasteAccountDraft(page, solution);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText('6 of 6 tests passed')).toBeVisible({ timeout: 45_000 });

    const saved = await savePractice(page, solution);
    return { version, saved };
  });

  const upgraded = await open(candidate, async (page, version) => {
    expect(version).not.toBe(original.version);
    await expectBundledCatalog(page);
    expect(await capturePractice(page)).toEqual(original.saved);
    await page.getByRole('button', { name: 'Coding', exact: true }).click();
    const edit = original.saved.code + '# Edited after upgrade.\n';
    await pasteAccountDraft(page, edit);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const state = await window.interview.snapshot();
            return !state.busy && !state.sessions[0].resultStale && state.sessions[0].submitted;
          }),
        { timeout: 45_000 },
      )
      .toBe(true);
    const saved = await capturePractice(page);
    expect(saved.code).toBe(edit);
    expect((await page.evaluate(() => window.interview.snapshot())).sessions[0].testedCode).toBe(
      edit,
    );
    expect(saved.attemptId).toBe(original.saved.attemptId);
    expect(saved.testedRevision).toBe(saved.draftRevision);
    expect(saved.testedRevision).not.toBe(original.saved.testedRevision);
    return { version, saved };
  });

  await open(previous, async (page, version) => {
    expect(version).toBe(original.version);
    expect(await capturePractice(page)).toEqual(upgraded.saved);
    await expect(page.getByText('6 of 6 tests passed')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('rollback-grade.png') });
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await restoreCheckpoint(page, upgraded.saved);
    console.log('Offline package versions', original.version, upgraded.version, version);
  });
}
