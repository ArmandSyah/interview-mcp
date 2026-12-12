import { expect, test } from '@playwright/test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LocalStore } from '../../src/main/storage';
import { launch } from './desktop';

type StartupHost = typeof globalThis & {
  startup: { reading: boolean; release: () => void };
};

test('Online interview opens sign-in on the first click after a cold start', async () => {
  const data = await mkdtemp(join(tmpdir(), 'interview-online-start-'));
  const app = await launch(data);
  try {
    const page = await app.firstWindow();
    await page
      .getByRole('button', { name: 'Online interview', exact: true })
      .click({ timeout: 20_000 });
    const dialog = page.getByRole('dialog', { name: 'Online interview' });
    await expect(dialog.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(dialog.locator('.online-status')).toBeEmpty();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByText(/^MCP connected · \d+ problems/)).toBeVisible({ timeout: 20_000 });
  } finally {
    await app.close();
  }
});

test('Online interview stays hidden while the saved offline setting loads', async () => {
  test.skip(
    !!process.env.INTERVIEW_DESKTOP_EXECUTABLE,
    'The source fixture holds the workspace read.',
  );
  const data = await mkdtemp(join(tmpdir(), 'interview-offline-start-'));
  const store = new LocalStore(data);
  await store.load();
  await store.persist({ ...store.state, offlineMode: true });
  const entry = join(data, 'startup-entry.cjs');
  await writeFile(
    entry,
    `
const fs = require('node:fs/promises');
const state = globalThis.startup = { reading: false };
const resume = new Promise(resolve => { state.release = resolve; });
const read = fs.readFile;
fs.readFile = async (file, ...args) => {
  if (file === ${JSON.stringify(join(data, 'workspace.json'))}) {
    state.reading = true;
    await resume;
  }
  return read(file, ...args);
};
require(${JSON.stringify(resolve('dist/main/index.cjs'))});
`,
  );
  const app = await launch(data, '', entry);
  const release = () => app.evaluate(() => (globalThis as StartupHost).startup.release());
  try {
    const page = await app.firstWindow();
    await expect
      .poll(() => app.evaluate(() => (globalThis as StartupHost).startup.reading))
      .toBe(true);
    const online = page.getByRole('button', { name: 'Online interview', exact: true });
    await expect(page.getByRole('button', { name: 'System design', exact: true })).toBeVisible();
    // Let the header paint after the main process returns the online settings.
    await page.evaluate(async () => {
      await window.interview.onlineConfiguration();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    await expect(online).toHaveCount(0);
    await release();
    const restore = page.getByRole('button', { name: 'Return to previous connection' });
    await expect(restore).toBeEnabled({ timeout: 20_000 });
    await expect(online).toHaveCount(0);
    await restore.click();
    await expect(online).toBeVisible({ timeout: 20_000 });
  } finally {
    await release();
    await app.close();
  }
});
