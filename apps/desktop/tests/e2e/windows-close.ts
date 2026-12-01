import { expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { desktopEnvironment } from '../desktop-environment';

type CloseRequest = {
  requestedAt: number;
  dialogs: Electron.MessageBoxOptions[];
  spawns: number;
  attempts?: number;
};

export async function observeWindowsClose(data: string, entry: string, closePath: string) {
  // The Windows inspector can hold Electron open after quit. Wait for the native process.
  const executable: string = createRequire(import.meta.url)('electron');
  await promisify(execFile)(executable, [entry], {
    env: desktopEnvironment(data, ''),
    timeout: 20_000,
  });
  const exitedAt = Date.now();
  const request: CloseRequest = JSON.parse(await readFile(closePath, 'utf8'));
  const nativeExitMs = exitedAt - request.requestedAt;
  expect(
    nativeExitMs,
    'Native Electron process must exit within five seconds of the close request',
  ).toBeLessThan(5_000);
  return { request, nativeExitMs };
}
