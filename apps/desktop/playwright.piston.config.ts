import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/manual',
  testMatch: 'piston-languages.spec.ts',
  timeout: 180_000,
  workers: 1,
  outputDir: 'test-results/piston',
  preserveOutput: 'failures-only',
});
