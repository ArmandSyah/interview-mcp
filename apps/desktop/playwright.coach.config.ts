import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/manual',
  testMatch: 'coaching-loop.spec.ts',
  timeout: 120_000,
  workers: 1,
  outputDir: 'test-results/coach-manual',
});
