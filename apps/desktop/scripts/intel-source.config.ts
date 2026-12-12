import { defineConfig } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import desktop from '../playwright.config';

// Run 49004204729 spent 1,479 / 1,247 / 999 seconds on the three Intel source shards.
// These file ranges split the same tests into 1,246 / 1,245 / 1,235 seconds.
const cuts = ['content-stories.spec.ts', 'native-picker-close.spec.ts'];
const current = Number(process.env.DESKTOP_SOURCE_SHARD);
const total = cuts.length + 1;
if (!Number.isInteger(current) || current < 1 || current > total)
  throw new Error('Expected an Intel source shard from 1 to ' + total);

const testDir = resolve(desktop.testDir!);
const testIgnore = readdirSync(testDir, { recursive: true, encoding: 'utf8' })
  .filter((file) => 1 + cuts.filter((cut) => file >= cut).length !== current)
  .map((file) => resolve(testDir, file));

export default defineConfig(desktop, {
  testDir,
  testIgnore,
  metadata: { desktopFileShard: { current, total } },
});
