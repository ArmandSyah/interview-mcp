import { defineConfig } from '@playwright/test';
import piston from './playwright.piston.config';

export default defineConfig({
  ...piston,
  testMatch: 'piston-debugger.spec.ts',
  outputDir: 'test-results/piston-debugger',
});
