import { test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';
import { gradeBundledPython } from './bundled-python';

test('a fresh installed app grades all Python cases with the network offline', async () => {
  test.skip(!process.env.INTERVIEW_DESKTOP_EXECUTABLE, 'Requires the installed Python runtime');
  const app = await launch(
    await mkdtemp(join(tmpdir(), 'interview-offline-')),
    '',
    undefined,
    'bundled',
  );
  try {
    await app.context().setOffline(true);
    await gradeBundledPython(await app.firstWindow());
  } finally {
    await app.close();
  }
});
