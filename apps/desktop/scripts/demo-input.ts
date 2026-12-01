import type { Locator, Page } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';

/** Run in the renderer. The arrow tip tracks actual input coordinates, including in dialogs. */
export function installDemoCursor() {
  const cursor = document.createElement('div');
  cursor.dataset.evidenceCursor = '';
  cursor.style.cssText =
    'position:fixed;left:40px;top:60px;width:25px;height:30px;pointer-events:none;z-index:2147483647;filter:drop-shadow(0 1px 2px #222)';
  cursor.innerHTML =
    '<svg width="25" height="30" viewBox="0 0 25 30"><path d="M1 1 L2 24 L8 18 L13 28 L17 26 L12 16 L22 16 Z" fill="white" stroke="#382350" stroke-width="2" stroke-linejoin="round"/></svg>';
  document.body.append(cursor);
  const attach = () => {
    const parent = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
    if (cursor.parentElement !== parent) parent.append(cursor);
  };
  attach();
  const observer = new MutationObserver(attach);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['open'],
  });
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  document.addEventListener(
    'pointermove',
    (event) => {
      cursor.style.left = event.clientX + 'px';
      cursor.style.top = event.clientY + 'px';
    },
    options,
  );
  document.addEventListener(
    'pointerdown',
    () => {
      cursor.animate(
        [
          { outline: '5px solid #b888ff', borderRadius: '50%' },
          { outline: '1px solid transparent', borderRadius: '50%' },
        ],
        { duration: 650 },
      );
    },
    options,
  );
  cursor.addEventListener(
    'evidence-cleanup',
    () => {
      controller.abort();
      observer.disconnect();
      cursor.remove();
    },
    { once: true },
  );
}

export async function glide(page: Page, x: number, y: number) {
  const start = await page.locator('[data-evidence-cursor]').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.x, y: box.y };
  });
  const ticks = 18;
  for (let i = 1; i <= ticks; i++) {
    const t = i / ticks;
    const eased = t * t * (3 - 2 * t);
    await page.mouse.move(start.x + (x - start.x) * eased, start.y + (y - start.y) * eased);
    await delay(45);
  }
  await delay(480);
}

async function approach(target: Locator, point?: { x: number; y: number }) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Cannot move the demo pointer to ' + target);
  await glide(
    target.page(),
    box.x + (point?.x ?? box.width / 2),
    box.y + (point?.y ?? box.height / 2),
  );
}

export async function demoClick(target: Locator, options?: { position: { x: number; y: number } }) {
  await approach(target, options?.position);
  await target.click(options);
  await delay(650);
}

export async function demoType(target: Locator, text: string, replace = false) {
  await demoClick(target);
  if (replace) await target.press('ControlOrMeta+a');
  if (!text && replace) await target.press('Backspace');
  else await target.pressSequentially(text, { delay: 100 });
  await delay(600);
}

export async function demoSelect(target: Locator, value: string) {
  await approach(target);
  await target.selectOption(value);
  await delay(900);
}
