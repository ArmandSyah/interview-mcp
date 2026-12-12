import { createServer, type ServerResponse } from 'node:http';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { defaultSettings } from '../../src/main/storage';

/** A local provider fixture. It never loads a model or sends a paid request. */
export async function controlledCoach(approval: boolean | number[] = false, partial = true) {
  const requests: {
    response: ServerResponse;
    closed: boolean;
    messages: { role: string; content: string }[];
    payload: Record<string, unknown>;
  }[] = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const payload = JSON.parse(body);
    const entry = { response, closed: false, messages: payload.messages, payload };
    requests.push(entry);
    response.on('close', () => {
      entry.closed = true;
    });
    response.setHeader('Content-Type', 'application/x-ndjson');
    if (
      Array.isArray(approval)
        ? approval.includes(requests.length)
        : approval && requests.length === 1
    ) {
      response.end(
        JSON.stringify({
          message: {
            content: '',
            tool_calls: [{ function: { name: 'submit_solution', arguments: {} } }],
          },
          done: true,
        }) + '\n',
      );
    } else {
      response.write(
        JSON.stringify({
          message: { content: partial ? `Fixture partial response ${requests.length}.` : '' },
          done: false,
        }) + '\n',
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture endpoint');
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    finish(index: number, text: string) {
      requests[index].response.end(
        JSON.stringify({ message: { content: text }, done: true }) + '\n',
      );
    },
    fail(index: number, kind: 'provider' | 'malformed') {
      requests[index].response.end(
        kind === 'provider'
          ? JSON.stringify({ error: 'Fixture provider failure' }) + '\n'
          : 'invalid-json\n',
      );
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export async function openCoach(
  page: Page,
  url: string,
  mode: 'coding' | 'design' | 'welcome' = 'coding',
) {
  // Check the connection as soon as the status bar updates.
  const status = 'MCP connected · 5 problems';
  await page.waitForFunction(
    (text) => document.querySelector('.statusbar')?.textContent?.includes(text),
    status,
    { timeout: 20_000 },
  );
  await expect(page.getByText(status, { exact: true })).toBeVisible();
  // Each test starts with a fresh profile. The settings and discussion tests cover the dialog.
  await page.evaluate((settings) => window.interview.updateSettings(settings), {
    ...defaultSettings,
    provider: 'ollama' as const,
    ollamaUrl: url,
  });
  if (mode === 'coding') {
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await expect(page.getByTestId('code-editor')).toBeVisible();
  } else if (mode === 'design') {
    await page.getByRole('button', { name: 'System design', exact: true }).click();
    await page
      .getByRole('button', { name: /Design a URL Shortener/ })
      .first()
      .click();
    await expect(page.getByRole('textbox', { name: 'Requirements', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'coach', exact: true }).click();
  }
  return {
    composer: page.getByRole('textbox', {
      name: mode === 'design' ? 'Message the design coach' : 'Message the coach',
      exact: true,
    }),
    send: page.getByRole('button', {
      name: mode === 'design' ? 'Send design message' : 'Send message',
      exact: true,
    }),
  };
}
