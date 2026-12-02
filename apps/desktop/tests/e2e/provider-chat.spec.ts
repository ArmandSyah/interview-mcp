import { expect, test } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './desktop';

test('a provider chat copies only the reviewed excerpt and opens a fixed URL', async () => {
  const app = await launch(await mkdtemp(join(tmpdir(), 'iw-provider-chat-')));
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ clipboard, shell }) => {
      const calls: string[] = [];
      Object.assign(globalThis, { providerCalls: calls });
      clipboard.writeText = async (text: string) => {
        calls.push(text);
      };
      shell.openExternal = async (url: string) => {
        calls.push(url);
      };
    });
    await page.getByRole('button', { name: /Merge Nearby Delivery Holds/ }).click();
    await page.getByText('Use ChatGPT or Claude', { exact: true }).click();
    const preview = page.getByLabel('Text to copy');
    await expect(preview).toHaveValue(/Merge Nearby Delivery Holds/);
    await expect(preview).not.toHaveValue(/Code draft:/);
    const box = page.getByRole('checkbox', { name: 'Include my current code' });
    const geometry = await box.evaluate((el) => {
      const control = el.getBoundingClientRect();
      const label = el.closest('label')!;
      const text = label.querySelector('span')!.getBoundingClientRect();
      return {
        width: control.width,
        height: control.height,
        gap: text.left - control.right,
        targetHeight: label.getBoundingClientRect().height,
      };
    });
    expect(geometry).toMatchObject({ width: 16, height: 16, gap: 8 });
    expect(geometry.targetHeight).toBeGreaterThanOrEqual(48);
    await page.getByText('Include my current code', { exact: true }).click();
    await expect(box).toBeChecked();
    await box.focus();
    await page.keyboard.press('Space');
    await expect(box).not.toBeChecked();
    await page.keyboard.press('Space');
    await expect(preview).toHaveValue(/def merge_delivery_holds/);
    const excerpt = await preview.inputValue();
    const calls = () => app.evaluate(() => Reflect.get(globalThis, 'providerCalls') as string[]);
    expect(await calls()).toEqual([]);
    await page.getByRole('button', { name: 'Copy excerpt' }).click();
    await expect(page.getByText('Excerpt copied. Paste it into your chat.')).toBeVisible();
    await page.getByRole('link', { name: 'Continue in ChatGPT' }).click();
    await page.getByRole('link', { name: 'Continue in Claude' }).click();
    await expect.poll(calls).toEqual([excerpt, 'https://chatgpt.com/', 'https://claude.ai/new']);
    await expect(
      page.evaluate(() => window.interview.openProviderChat('invalid' as 'claude')),
    ).rejects.toThrow('Unknown chat provider');
    await expect(
      page.evaluate(() => window.interview.copyCoachExcerpt('x'.repeat(9001))),
    ).rejects.toThrow('Invalid coaching excerpt');
    expect(await calls()).toHaveLength(3);
  } finally {
    await app.close();
  }
});
