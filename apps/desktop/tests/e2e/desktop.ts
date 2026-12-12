import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { installDemoCursor } from '../../scripts/demo-input';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { desktopEnvironment } from '../desktop-environment';
import { captureConnectionEvidence, connectionEvidence } from '../connection-evidence';

export async function launch(
  data: string,
  developmentUrl = '',
  entryPoint?: string,
  catalog: 'examples' | 'bundled' = 'examples',
): Promise<ElectronApplication> {
  const info = test.info();
  const name = `electron-${randomUUID()}`;
  const app = await electron.launch({
    tracesDir: info.outputPath(`${name}-raw`),
    ...(process.env.INTERVIEW_DESKTOP_EXECUTABLE
      ? { executablePath: process.env.INTERVIEW_DESKTOP_EXECUTABLE }
      : {}),
    args: [
      ...(process.env.INTERVIEW_DESKTOP_EXECUTABLE ? [] : [entryPoint ?? resolve('.')]),
      ...(process.platform === 'linux' ? ['--ozone-platform=x11'] : []),
    ],
    env: desktopEnvironment(data, developmentUrl, process.env, catalog),
    timeout: 30_000,
  });
  const trace = app.context().tracing;
  try {
    await app.evaluate(captureConnectionEvidence, undefined);
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    if (process.env.INTERVIEW_DESKTOP_OBSERVE === '1') {
      await page.evaluate(installDemoCursor);
      await page.addLocatorHandler(page.locator('body'), () => delay(700), { noWaitAfter: true });
    }
    await trace.start({
      name: 'context',
      live: true,
      screenshots: true,
      snapshots: true,
      sources: true,
    });
  } catch (error) {
    await app.close().catch(() => {});
    throw error;
  }
  const originalClose = app.close.bind(app);
  let closing: Promise<void> | undefined;
  app.close = () => {
    closing ??= (async () => {
      try {
        const evidence = await connectionEvidence(app).catch(() => undefined);
        if (evidence) {
          const path = info.outputPath(`${name}-connection.json`);
          await writeFile(path, JSON.stringify(evidence, null, 2));
          await info.attach(`${name}-connection`, {
            path,
            contentType: 'application/json',
          });
        }
      } catch {
        await info
          .attach(`${name}-connection-error`, {
            body: 'Connection artifact could not be saved.',
            contentType: 'text/plain',
          })
          .catch(() => {});
      }
      try {
        const path = info.outputPath(`${name}.zip`);
        await trace.stop({ path });
        await info.attach(name, { path, contentType: 'application/zip' });
      } catch (error) {
        // Native window-close tests can end Electron before this helper runs.
        await info
          .attach(`${name}-trace-error`, {
            body: error instanceof Error ? error.message : String(error),
            contentType: 'text/plain',
          })
          .catch(() => {});
      } finally {
        await originalClose();
      }
    })();
    return closing;
  };
  return app;
}

/** Run canvas, checkpoint and recovery scenarios in the full workspace layout. */
export async function launchFullDesignWorkspace(...args: Parameters<typeof launch>) {
  const app = await launch(...args);
  const page = await app.firstWindow();
  const full = page.getByRole('button', { name: 'Full workspace', exact: true });
  await page.addLocatorHandler(full, () => full.click(), { times: 1 });
  return app;
}

// In Windows CI, the installed backend can take over 20 seconds to initialize
// and over 5 seconds to open a question. Keep the overall test deadline.
const installedWindows = process.platform === 'win32' && !!process.env.INTERVIEW_DESKTOP_EXECUTABLE;
export const openExampleTimeout = installedWindows ? 20_000 : 5000;

export async function waitForExampleCatalog(page: Page) {
  // Check the connection as soon as the status bar updates.
  const status = 'MCP connected · 5 problems';
  await page.waitForFunction(
    (text) => document.querySelector('.statusbar')?.textContent?.includes(text),
    status,
    { timeout: installedWindows ? 30_000 : 20_000 },
  );
  await expect(page.getByText(status, { exact: true })).toBeVisible();
}

export async function openCodingExample(page: Page) {
  await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="code-editor"]'),
    undefined,
    { timeout: openExampleTimeout },
  );
  await expect(page.getByTestId('code-editor')).toBeVisible();
}
