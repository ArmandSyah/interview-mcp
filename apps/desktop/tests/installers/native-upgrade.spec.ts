import { test } from '@playwright/test';
import { checkProfileUpgrade } from './profile-upgrade';

// Select two installed executables on the same Windows or Mac test machine.
// Run this file with playwright.installer.config.ts and the machine disconnected.
test('Windows or macOS upgrade and rollback preserve saved practice', async () => {
  test.skip(
    process.platform !== 'darwin' && process.platform !== 'win32',
    'Use the Linux namespace test on Linux.',
  );
  test.skip(
    !!process.env.INTERVIEW_DESKTOP_INSTALLER &&
      !process.env.INTERVIEW_DESKTOP_PREVIOUS_EXECUTABLE &&
      !process.env.INTERVIEW_DESKTOP_EXECUTABLE,
    'The Windows installer preview job builds only one version.',
  );
  await checkProfileUpgrade();
});
