import { _electron as electron, expect } from '@playwright/test';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { bundledIds, connectedStatus, libraryIds } from '../tests/published-catalog.ts';
import { demoClick, demoType } from './demo-input.ts';
import { recordDemo } from './record-demo.mjs';

const executablePath = process.env.INTERVIEW_DESKTOP_EXECUTABLE;
if (!executablePath) throw new Error('Set INTERVIEW_DESKTOP_EXECUTABLE to the installed app.');
const temporary = await mkdtemp(join(tmpdir(), 'interview-catalog-demo-'));
const output = resolve('../../build/catalog-demo');
await mkdir(output, { recursive: true });
const app = await electron.launch({
  executablePath,
  args: process.platform === 'linux' ? ['--ozone-platform=x11'] : [],
  env: {
    ...process.env,
    INTERVIEW_DESKTOP_DATA_DIR: join(temporary, 'workspace'),
    INTERVIEW_DESKTOP_PROBLEMS_DIR: '',
    INTERVIEW_DESKTOP_DEV_URL: '',
  },
  timeout: 90_000,
});
try {
  const resources = await app.evaluate(({ app, BrowserWindow }) => {
    if (!app.isPackaged) throw new Error('This walkthrough requires a packaged app.');
    BrowserWindow.getAllWindows()[0].setContentSize(1440, 900);
    return process.resourcesPath;
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const status = page.getByText(connectedStatus, { exact: true });
  await expect(status).toBeVisible({ timeout: 90_000 });
  const snapshot = await page.evaluate(() => window.interview.snapshot());
  expect(snapshot.settings.provider).toBe('disabled');
  expect(snapshot.sessions).toHaveLength(0);
  const ids = snapshot.problems.map((problem) => problem.id).sort();
  expect(ids).toEqual(libraryIds);
  const id = bundledIds.at(-1);
  const question = JSON.parse(
    await readFile(
      join(resources, 'backend', '_internal', 'problems', 'catalog', id + '.json'),
      'utf8',
    ),
  );
  const recording = await recordDemo(
    {
      page,
      temporary,
      output: temporary,
      name: 'packaged-catalog',
      note: `Installed app · ${ids.length} coding questions · AI off`,
      ffmpeg: process.env.FFMPEG_PATH || 'ffmpeg',
    },
    async (caption) => {
      await caption('1. Browse the installed catalog');
      await delay(4000);
      await caption('2. Search by question title');
      await delay(1200);
      await demoType(page.getByLabel('Search problems'), question.title);
      const card = page.getByRole('button', { name: question.title });
      await expect(card).toBeVisible();
      await delay(3000);
      await caption('3. Open the starter');
      await delay(1200);
      await demoClick(card);
      await expect(page.getByTestId('code-editor')).toBeVisible();
      const active = await page.evaluate(() => window.interview.snapshot());
      expect(active.activeProblemId).toBe(id);
      expect(active.sessions[0].code).toContain(question.starter_code.python);
      expect(active.sessions[0].description).toContain(question.description_md);
      await delay(4500);
      await caption('4. Read the problem statement');
      await delay(1200);
      await demoClick(page.getByRole('button', { name: 'problem.md', exact: true }));
      await expect(page.locator('.problem-description')).toContainText(question.title);
      await delay(7500);
      expect(errors).toEqual([]);
    },
  );
  for (const file of [recording.file, recording.video]) {
    await copyFile(join(temporary, file), join(output, file));
  }
  await writeFile(
    join(output, 'capture-manifest.json'),
    JSON.stringify(
      {
        app_version: await app.evaluate(({ app }) => app.getVersion()),
        catalog_size: ids.length,
        problem_id: id,
        ...recording,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`Verified the installed catalog and recorded ${join(output, recording.file)}`);
} finally {
  await app.close();
}
