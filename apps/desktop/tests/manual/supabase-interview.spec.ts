import {
  _electron as electron,
  expect,
  test as base,
  type ElectronApplication,
  type Page,
  type Locator,
} from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { desktopEnvironment } from '../desktop-environment';

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('Missing test configuration: ' + name);
  return value;
}

async function openInterview(page: Page) {
  await page.getByRole('button', { name: 'Online interview', exact: true }).click();
  return page.getByRole('dialog', { name: 'Online interview' });
}

async function signIn(panel: Locator) {
  await panel.getByLabel('Email', { exact: true }).fill(setting('IWB_E2E_EMAIL'));
  await panel.getByLabel('Password', { exact: true }).fill(setting('IWB_E2E_PASSWORD'));
  await panel.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Refresh interviews' })).toBeVisible();
}

const localDebrief =
  process.env.IWB_E2E_LOCAL_LIMITS === '1' && process.env.IWB_E2E_DEBRIEF === '1';
const mock = process.env.IWB_E2E_LOCAL_LIMITS === '1' && process.env.IWB_E2E_MOCK === '1';

async function checkLocalLimits(panel: Locator, refresh = false, remaining?: number) {
  if (process.env.IWB_E2E_LOCAL_LIMITS !== '1') return;
  const plan = panel.locator('[data-plan]');
  if (refresh) {
    const previous = await plan.elementHandle();
    await plan.getByRole('button', { name: 'Refresh limits' }).click();
    await previous.waitForElementState('hidden');
  }
  await expect(
    plan.getByText(localDebrief ? 'Pro plan' : 'Free plan', { exact: true }),
  ).toBeVisible();
  if (remaining === undefined) {
    await expect(plan.getByText(/Hosted runs remaining/)).toHaveCount(0);
  } else {
    await expect(plan.getByText(`Hosted runs remaining ${remaining} of 100.`)).toBeVisible();
  }
  await expect(
    plan.getByText(
      localDebrief ? /Coach reviews remaining/ : 'Coach reviews are unavailable on this plan.',
    ),
  ).toBeVisible();
}

async function answer(panel: Locator, value: string, interrupted = false) {
  const input = panel.getByRole('textbox', { name: 'Your answer', exact: true });
  await input.fill(value);
  await expect(input).toHaveValue(value);
  await panel.getByRole('button', { name: 'Share answer', exact: true }).click();
  if (interrupted) {
    await expect(panel.locator('.online-status')).toContainText('interrupted_reply');
    await expect(input).toHaveValue(value);
    await panel.getByRole('button', { name: 'Share answer', exact: true }).click();
  }
  await expect(panel.locator('.online-event').filter({ hasText: value }).first()).toBeVisible();
}

async function checkMockExport(page: Page, panel: Locator, turns: number[] = []) {
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Export interview', exact: true }).click();
  const path = await (await download).path();
  const { interview } = JSON.parse(await readFile(path, 'utf8'));
  expect(interview.mode).toBe('mock');
  expect(interview.status).toBe(turns.length ? 'finished' : 'active');
  expect(interview.events).toHaveLength(turns.length ? 6 : 4);
  for (const entry of interview.events) {
    expect(entry.feedback).toBeUndefined();
    if (entry.action !== 'finish') expect(entry.summary).toBeUndefined();
  }
  if (!turns.length) {
    await expect(panel.getByRole('heading', { name: /feedback|Interview summary/i })).toHaveCount(
      0,
    );
    return;
  }
  const feedback = interview.events.at(-1).summary.deferredFeedback;
  expect(feedback.map((item: { evidenceSeq: number }) => item.evidenceSeq)).toEqual(turns);
  const summary = panel.locator('.online-event').last();
  for (const item of feedback) {
    await expect(summary).toContainText(item.observation);
    await expect(summary).toContainText(item.question);
    await expect(
      summary.getByRole('heading', { name: new RegExp('Turn ' + item.evidenceSeq + '$') }),
    ).toHaveCount(1);
  }
}

const coding = '0002-peak-signal-window';
const design = 'design-request-admission';

async function expectSameHistory(source: Locator, destination: Locator) {
  const events = await source.locator('.online-event').allTextContents();
  expect(events.length).toBeGreaterThan(0);
  await expect(destination.locator('.online-event')).toHaveText(events);
}

const test = base.extend<{ desktop: ElectronApplication; website: URL }>({
  website: async ({}, use) => {
    const website = new URL(setting('IWB_E2E_SITE_URL'));
    if (!website.pathname.endsWith('/')) website.pathname += '/';
    await use(website);
  },
  desktop: async ({}, use) => {
    const data = await mkdtemp(join(tmpdir(), 'interview-online-'));
    const executable = process.env.INTERVIEW_DESKTOP_EXECUTABLE;
    const desktop = await electron.launch({
      ...(executable ? { executablePath: executable } : {}),
      args: [
        ...(executable ? [] : [resolve('.')]),
        ...(process.platform === 'linux' ? ['--ozone-platform=x11'] : []),
      ],
      env: {
        ...desktopEnvironment(data, '', process.env, 'bundled'),
        ...(process.env.INTERVIEW_SUPABASE_URL || process.env.INTERVIEW_SUPABASE_PUBLISHABLE_KEY
          ? {
              INTERVIEW_SUPABASE_URL: setting('INTERVIEW_SUPABASE_URL'),
              INTERVIEW_SUPABASE_PUBLISHABLE_KEY: setting('INTERVIEW_SUPABASE_PUBLISHABLE_KEY'),
            }
          : {}),
      },
    });
    try {
      await use(desktop);
    } finally {
      await desktop.close();
      await rm(data, { recursive: true, force: true });
    }
  },
});

test.describe('Online interviews across devices', () => {
  test('a candidate grades two drafts and resumes a coding interview', async ({
    page,
    website,
    desktop,
  }) => {
    const language = process.env.IWB_E2E_LANGUAGE ?? 'python';
    const supplied = process.env.IWB_E2E_DRAFTS;
    const localJudge = process.env.IWB_E2E_LOCAL_LIMITS === '1' && supplied !== undefined;
    // Each case can use up to 55 seconds of software emulation, plus startup.
    if (localJudge) test.setTimeout(14 * 60_000);
    // The local runner supplies the two drafts from services/code_judge/smoke.py.
    if (!supplied && language !== 'python') throw new Error('Set IWB_E2E_DRAFTS for ' + language);
    const drafts = supplied
      ? JSON.parse(supplied)
      : [
          'def peak_signal_window(signals, size):\n    return 3\n',
          'def peak_signal_window(signals, size):\n    total = best = sum(signals[:size])\n    for i in range(size, len(signals)):\n        total += signals[i] - signals[i-size]\n        best = max(best, total)\n    return best\n',
        ];
    expect(drafts, 'IWB_E2E_DRAFTS must contain the incorrect and correct drafts').toEqual([
      expect.any(String),
      expect.any(String),
    ]);
    const [wrong, correct] = drafts;
    await page.goto(new URL(`practice/#${coding}/${language}`, website).href);
    await expect(page.locator('#language')).toHaveValue(language);
    const editor = page.locator('#editor textarea.inputarea');
    const paste = async (code: string) => {
      await editor.press('ControlOrMeta+a');
      await editor.evaluate((element, text) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      }, code);
    };
    await paste(wrong);
    let panel = await openInterview(page);
    await signIn(panel);
    await checkLocalLimits(panel, false, 100);
    const run = panel.locator('[data-online-run]');
    let nextStart = 0;
    const grade = async (mode: 'examples' | 'submit', source: string) => {
      // Both the client and the database require five seconds between starts.
      if (Date.now() < nextStart) await delay(nextStart - Date.now());
      const [response] = await Promise.all([
        page.waitForResponse(
          (reply) =>
            reply.url() === website.origin + '/api/code-runs' &&
            reply.request().method() === 'POST',
          { timeout: 55_000 },
        ),
        run.getByRole('button', { name: 'Share code and run' }).click(),
      ]);
      nextStart = Date.now() + 5000;
      expect(response.request().postDataJSON()).toMatchObject({
        action: 'create',
        problemId: coding,
        language,
        source,
        mode,
      });
      expect([200, 202], `POST /api/code-runs for ${language} ${mode}`).toContain(
        response.status(),
      );
      // After 30 seconds the panel asks the candidate to refresh a pending run.
      const timeout = localJudge ? (mode === 'submit' ? 380_000 : 200_000) : 60_000;
      await expect
        .poll(
          async () => {
            if (await panel.getByText(/The run has not finished/).isVisible()) {
              await run.getByRole('button', { name: 'Refresh run' }).click();
            }
            return run.innerText();
          },
          { timeout, intervals: [500, 1000, 2000] },
        )
        .toMatch(mode === 'submit' ? /6 of 6 tests passed\./ : /Expected 7\s+Returned 3/);
    };
    await grade('examples', wrong);
    await expect(run.getByRole('button', { name: 'Share verified result with coach' })).toHaveCount(
      0,
    );
    await panel.getByLabel('Store my shared answers', { exact: false }).check();
    await panel.getByLabel('Allow code execution').check();
    if (mock) await panel.getByLabel('Interview mode').selectOption('mock');
    await panel.getByRole('button', { name: 'Start online interview' }).click();
    const prediction = 'I predict that my loop skipped the last adjacent pair.';
    await answer(panel, prediction, mock);
    await grade('examples', wrong);
    await panel.getByRole('button', { name: 'Share verified result with coach' }).click();
    await expect(
      panel
        .locator('.online-event')
        .filter({ has: page.getByRole('heading', { name: 'Verified judge result' }) })
        .first(),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Close', exact: true }).click();
    await paste(correct);
    panel = await openInterview(page);
    await panel
      .getByRole('button', { name: 'Resume Maximum Sum of Consecutive Readings', exact: true })
      .first()
      .click();
    // The lobby also has a run selector. Wait for the requested interview to open.
    await expect(
      panel.locator('.online-event').filter({ hasText: prediction }).first(),
    ).toBeVisible();
    await panel.getByLabel('Run mode').selectOption('submit');
    await expect(panel.getByLabel('Run mode')).toHaveValue('submit');
    await grade('submit', correct);
    await checkLocalLimits(panel, true, 97);
    await panel.getByRole('button', { name: 'Share verified result with coach' }).click();
    await expect(
      panel
        .locator('.online-event')
        .filter({ has: page.getByRole('heading', { name: 'Verified judge result' }) }),
    ).toHaveCount(2);
    const second = await desktop.firstWindow();
    const native = await openInterview(second);
    await signIn(native);
    await checkLocalLimits(native, true, 97);
    await native
      .getByRole('button', { name: 'Resume Maximum Sum of Consecutive Readings', exact: true })
      .first()
      .click();
    await expect(
      native.locator('.online-event').filter({ hasText: prediction }).first(),
    ).toBeVisible();
    await expect(
      native
        .locator('.online-event')
        .filter({ has: second.getByRole('heading', { name: 'Verified judge result' }) }),
    ).toHaveCount(2);
    await expect(native.locator('.online-event').getByText('6 of 6 tests passed.')).toBeVisible();
    await expect(native.getByText('Example 1 · Wrong answer', { exact: true })).toBeVisible();
    await expect(
      native.locator('.online-event strong').filter({ hasText: 'Shared test result' }),
    ).toHaveCount(2);
    await expectSameHistory(panel, native);
    if (mock) await checkMockExport(page, panel);
    const transfer = 'I would test a negative-only window and a window with one reading.';
    await answer(native, transfer);
    if (mock) await expect(native.getByRole('heading', { name: /feedback/i })).toHaveCount(0);
    await native.getByRole('button', { name: 'Finish interview' }).click();
    await expect(native.getByRole('heading', { name: 'Interview summary' })).toBeVisible();
    await checkLocalLimits(native, true, 97);
    await panel.getByRole('button', { name: 'Refresh interview', exact: true }).click();
    await expect(panel.getByRole('button', { name: 'Finish interview' })).toHaveCount(0);
    await expect(
      panel.locator('.online-event').filter({ hasText: transfer }).first(),
    ).toBeVisible();
    await expectSameHistory(native, panel);
    if (mock) await checkMockExport(page, panel, [2, 3, 4, 5]);
    await checkLocalLimits(panel, true, 97);
  });

  test('the coach flags a changed quota and the desktop saves a design revision', async ({
    page,
    website,
    desktop,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(new URL('practice/design/#' + design, website).href);
    const panel = await openInterview(page);
    await signIn(panel);
    await checkLocalLimits(panel);
    await panel.getByLabel('Store my shared answers', { exact: false }).check();
    const compare = process.env.IWB_E2E_COMPARISON === '1';
    if (mock) await panel.getByLabel('Interview mode').selectOption('mock');
    if (compare || localDebrief) await panel.getByLabel(/Allow model/).check();
    await panel.getByRole('button', { name: 'Start online interview' }).click();

    const proposal = 'Allow 60 requests per account per minute. Both regions share that limit.';
    await answer(panel, proposal, mock);
    const event = panel
      .locator('.online-event')
      .filter({ has: page.getByText(proposal, { exact: true }) });
    await expect(event.getByText(proposal, { exact: true })).toHaveCount(1);
    if (mock) {
      await expect(event).not.toContainText(/100 requests per second/i);
    } else {
      await expect(event.getByRole('heading', { name: 'Coach feedback' })).toBeVisible();
      await expect(event).toContainText(/100 requests per second/i);
    }

    await panel.getByRole('button', { name: 'Next stage' }).click();
    await expect(panel.getByText(/Data · active/)).toBeVisible();
    await expect(panel.getByText(/Which service owns the current record/)).toBeInViewport({
      ratio: 1,
    });
    const original =
      'During the partition, disconnected servers reject all requests because they cannot read the shared count.';
    await answer(panel, original);
    if (mock) await checkMockExport(page, panel);

    const native = await openInterview(await desktop.firstWindow());
    await signIn(native);
    await checkLocalLimits(native);
    await native
      .getByRole('button', { name: 'Resume Design an API Rate Limiter', exact: true })
      .first()
      .click();
    await expect(native.getByText(original, { exact: true })).toHaveCount(1);
    await expect(native.getByText(proposal, { exact: true })).toHaveCount(1);
    await expectSameHistory(panel, native);
    const revision =
      'Before a partition the authority grants the zone four permits. Disconnected servers can accept four requests before they must reject the rest.';
    await answer(native, revision);
    if (mock) await expect(native.getByRole('heading', { name: /feedback/i })).toHaveCount(0);
    await native.getByRole('button', { name: 'Finish interview' }).click();
    await expect(native.getByRole('heading', { name: 'Interview summary' })).toBeVisible();

    await checkLocalLimits(native, true);
    await panel.getByRole('button', { name: 'Refresh interview', exact: true }).click();
    await expect(panel.getByRole('heading', { name: 'Interview summary' })).toBeVisible();
    await expect(
      panel.locator('.online-event').filter({ hasText: 'Data · Revised answer' }),
    ).toContainText(revision);
    await expectSameHistory(native, panel);
    if (mock) {
      await checkMockExport(page, panel, [2, 4, 5]);
      await expect(panel.locator('.online-event').last()).toContainText(/100 requests per second/i);
    }
    await expect(panel.getByRole('button', { name: 'Finish interview' })).toHaveCount(0);
    await checkLocalLimits(panel, true);
    if (process.env.IWB_E2E_DEBRIEF === '1') {
      await panel.getByRole('button', { name: 'Open interview debrief' }).click();
      await panel.getByRole('checkbox', { name: new RegExp(original) }).check();
      await panel.getByRole('checkbox', { name: new RegExp(revision) }).check();
      await panel.getByRole('button', { name: 'Create debrief' }).click();
      await expect(
        panel.getByRole('heading', { name: 'Compare decisions against the same scenario' }),
      ).toBeVisible();
      if (compare) {
        await panel.getByRole('button', { name: 'Share these two answers for comparison' }).click();
        await expect(
          panel.getByText('Model observations about the two selected answers.'),
        ).toBeVisible({ timeout: 60000 });
      }
      if (localDebrief) {
        // Reload both clients after expiry to verify the saved document.
        await panel.getByRole('button', { name: 'Refresh interview', exact: true }).click();
        await native.getByRole('button', { name: 'Refresh limits' }).click();
        for (const client of [panel, native]) {
          await expect(client.getByText('Free plan', { exact: true })).toBeVisible();
          await client.getByRole('button', { name: 'Open interview debrief' }).click();
          await expect(
            client.getByRole('button', { name: 'Share these two answers for comparison' }),
          ).toBeDisabled();
        }
        const target = testInfo.outputPath('desktop-debrief.json');
        await desktop.evaluate(({ session }, path) => {
          session.defaultSession.once('will-download', (_event, item) => item.setSavePath(path));
        }, target);
        await native.getByRole('button', { name: 'Export debrief' }).click();
        await expect(async () => {
          expect(JSON.parse(await readFile(target, 'utf8')).questionId).toBe(design);
        }).toPass({ timeout: 5000 });
      }
      const download = page.waitForEvent('download');
      await panel.getByRole('button', { name: 'Export debrief' }).click();
      const exported = testInfo.outputPath('debrief.json');
      await (await download).saveAs(exported);
      const document = JSON.parse(await readFile(exported, 'utf8'));
      expect(document.questionId).toBe(design);
      if (compare) {
        const comparison = document.designComparison;
        expect(comparison.scenario).toBe(document.practiceDecision);
        expect(comparison.observations).toHaveLength(2);
        for (const [index, item] of comparison.observations.entries()) {
          expect(document.turns[index].turn).toBe(item.turn);
          expect(document.turns[index].answer).toContain(item.quote);
          expect(item.observation.length).toBeGreaterThan(0);
        }
      }
      expect(document.turns.map((turn: { answer: string }) => turn.answer)).toEqual([
        original,
        revision,
      ]);
      await panel.getByRole('button', { name: 'Practice ' + document.related.title }).click();
      await expect(page).toHaveURL(new RegExp('#' + document.related.id + '$'));
    }
  });
});
