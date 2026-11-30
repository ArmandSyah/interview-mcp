import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const media = fileURLToPath(new URL("../../docs/media/", import.meta.url));
const wrapperHTML = `<!doctype html><title>Interview Workbench demo</title><style>
* { box-sizing: border-box }
body { margin: 0; height: 100vh; display: grid; grid-template-rows: 1fr 56px; background: #202328 }
iframe { width: 100%; height: 100%; border: 0; background: white }
p { margin: auto; color: white; font: 21px system-ui,sans-serif }
</style><iframe title="Interview Workbench"></iframe><p></p>`;

// Headless Chromium omits the system pointer. Mark actual pointer events in the app.
function installPointer() {
  if (window === window.top || window.parent !== window.top) return;
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const ring = document.createElement("span");
      ring.id = "demo-pointer";
      ring.setAttribute("aria-hidden", "true");
      ring.style.cssText =
        "position:fixed;z-index:99999;display:none;width:21px;height:21px;pointer-events:none;border-radius:50%;border:2px solid #125baa;box-shadow:0 0 0 2px white;transform:translate(-50%,-50%)";
      document.body.append(ring);
      document.addEventListener("pointermove", (event) => {
        Object.assign(ring.style, {
          display: "block",
          left: event.clientX + "px",
          top: event.clientY + "px",
        });
      });
      document.addEventListener("pointerdown", () => {
        ring.style.background = "#72aaf088";
      });
      document.addEventListener("pointerup", () => {
        ring.style.background = "";
      });
    },
    { once: true },
  );
}

// Preserve elapsed time between distinct, lossless frames. Long reading pauses
// need a frame delay, not hundreds of identical screenshots.
async function sampleFrames(page, dir, frames, signal) {
  let previous;
  while (!signal.aborted) {
    const time = performance.now();
    const png = await page.screenshot();
    if (!previous?.equals(png)) {
      const file = frames.length + ".png";
      await writeFile(join(dir, file), png);
      frames.push({ file, time });
      previous = png;
    }
    await page.waitForTimeout(Math.max(0, 150 - (performance.now() - time)));
  }
}

export async function recordDemo(
  { name, url, initialCaption, ready },
  actions,
) {
  const temp = await mkdtemp(join(tmpdir(), "workbench-demo-"));
  const browser = await chromium.launch();
  const stop = new AbortController();
  let capture;
  try {
    const context = await browser.newContext({
      viewport: { width: 1180, height: 800 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await context.addInitScript(installPointer);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const wrapper = new URL("/__demo_capture__.html", url).href;
    await page.route(wrapper, (route) =>
      route.fulfill({ contentType: "text/html", body: wrapperHTML }),
    );
    await page.goto(wrapper);
    const subtitle = page.locator("body > p");
    const setCaption = (text) =>
      subtitle.evaluate((el, value) => {
        el.textContent = value;
      }, text);
    await setCaption(initialCaption);
    const viewport = page.locator("iframe");
    await viewport.evaluate((el, src) => {
      el.src = src;
    }, url);
    const app = page.frameLocator("iframe");
    await ready(app);
    await app
      .locator("html")
      .evaluate(() => document.fonts.ready.then(() => true));

    const pause = (ms) => page.waitForTimeout(ms);
    async function caption(text) {
      await setCaption(text);
      await pause(900);
    }
    async function click(target) {
      await target.hover();
      await pause(550);
      await target.click();
    }
    const frames = [];
    let captureError;
    capture = sampleFrames(page, temp, frames, stop.signal).catch((error) => {
      captureError = error;
    });
    const poster = () =>
      viewport.screenshot({
        path: join(temp, "poster.png"),
        style: "#demo-pointer { visibility: hidden !important }",
      });
    await actions({ app, caption, click, pause, poster });
    stop.abort();
    await capture;
    if (captureError) throw captureError;
    const end = performance.now();
    assert.deepEqual(errors, []);
    await context.close();

    const sequence = frames.map(({ file, time }, i) => {
      const duration = ((frames[i + 1]?.time ?? end) - time) / 1000;
      return "file " + file + "\nduration " + duration.toFixed(3);
    });
    sequence.push("file " + frames.at(-1).file);
    await writeFile(join(temp, "frames.txt"), sequence.join("\n") + "\n");
    execFileSync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "concat",
        "-i",
        "frames.txt",
        "-filter_complex",
        "split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
        "-fps_mode",
        "vfr",
        "-loop",
        "0",
        "recording.gif",
      ],
      { cwd: temp },
    );
    await copyFile(join(temp, "recording.gif"), join(media, name + ".gif"));
    await copyFile(join(temp, "poster.png"), join(media, name + ".png"));
  } finally {
    stop.abort();
    await capture;
    await browser.close();
    await rm(temp, { recursive: true, force: true });
  }
}
