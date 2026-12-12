import { defineConfig } from '@playwright/test';

export default defineConfig({
  forbidOnly: !!process.env.CI,
  testDir: 'tests/e2e',
  timeout: process.env.INTERVIEW_DESKTOP_OBSERVE === '1' ? 240_000 : 60_000,
  workers: 1,
  preserveOutput: 'failures-only',
  use: { trace: 'retain-on-failure' },
});
