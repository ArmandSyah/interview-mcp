import { test, expect } from '@playwright/test';
import { networkInterfaces } from 'node:os';
import { checkProfileUpgrade } from './profile-upgrade';

test('offline Linux upgrade and rollback preserve the submitted solution and design checkpoint', async () => {
  test.skip(process.platform !== 'linux', 'Requires two Linux packages and a network namespace.');
  expect(Object.keys(networkInterfaces())).toEqual(['lo']);
  await checkProfileUpgrade();
});
