import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/manual',
  testMatch: 'supabase-interview.spec.ts',
  timeout: 180_000,
  workers: 1,
  outputDir: 'test-results/online-manual',
  // The candidate signs in with a real test account. Avoid saving request headers and passwords.
  use: {
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
