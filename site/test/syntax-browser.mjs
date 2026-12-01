import assert from "node:assert/strict";
import { chromium, firefox } from "playwright";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const engine = process.argv.includes("--firefox") ? firefox : chromium;
const browser = await engine.launch();
const page = await browser.newPage({ colorScheme: "dark" });
const editor = page.getByRole("textbox", { name: "Solution code" });
const mirror = page.locator(".syntax-layer");
const textColor = selector => page.locator(selector).first().evaluate(el => getComputedStyle(el).color);

async function waitForPaint() {
  await page.locator(".code-surface.colored").waitFor();
  assert.equal(await mirror.textContent(), (await editor.inputValue()) + "\n");
}
async function setPalette(label) {
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByLabel("Syntax colors").selectOption({ label });
  await page.getByRole("button", { name: "Done", exact: true }).click();
}

try {
  await page.goto(base);
  const first = page.locator(".question-name").first();
  await first.waitFor();
  const question = new URL(await first.getAttribute("href"), base);
  await first.click();
  await waitForPaint();
  const starter = await editor.inputValue();
  const original = await textColor(".hljs-keyword");
  assert.equal(new Set(await Promise.all([".hljs-keyword", ".hljs-string", ".hljs-title", ".hljs-built_in"].map(textColor))).size, 4);
  await setPalette("Ocean");
  const ocean = await textColor(".hljs-keyword");
  await setPalette("Orchid");
  assert.equal(new Set([original, ocean, await textColor(".hljs-keyword")]).size, 3);
  const sample = 'def trace(value: int):\n    # Read the example.\n    return "<value>&", 42\n';
  await editor.fill(sample);
  await waitForPaint();
  assert.equal(await mirror.locator("value").count(), 0);
  await page.reload();
  await waitForPaint();
  assert.equal(await editor.inputValue(), sample);
  assert.equal(await page.locator("html").getAttribute("data-syntax-palette"), "orchid");
  const sampleLanguages = {
    cpp: "int main() { return 7; }", go: "func run() int { return 7 }",
    java: "class Job { int run() { return 7; } }", csharp: "class Job { int Run() { return 7; } }",
    rust: "fn run() -> i32 { 7 }", javascript: "function run() { return 7; }",
    typescript: "function run(): number { return 7; }",
  };
  for (const [language, code] of Object.entries(sampleLanguages)) {
    await page.getByLabel("Language", { exact: true }).selectOption(language);
    await page.waitForURL(url => url.hash.endsWith("/" + language));
    await editor.fill(code);
    await waitForPaint();
    assert.ok(await mirror.locator(".hljs-keyword, .hljs-type").count(), language);
    assert.equal(await mirror.locator(".hljs-number").textContent(), "7", language);
  }
  await page.getByLabel("Language", { exact: true }).selectOption("python");
  await page.waitForURL(url => url.hash.endsWith("/python"));
  await waitForPaint();
  assert.equal(await editor.inputValue(), sample);
  await editor.fill((sample + "# " + "scroll ".repeat(90) + "\n").repeat(16));
  await waitForPaint();
  await editor.evaluate(el => { el.scrollTop = 75; el.scrollLeft = 125; });
  await page.waitForFunction(() => {
    const e = document.querySelector("#editor"), p = document.querySelector(".syntax-layer");
    return e.scrollTop > 0 && e.scrollLeft > 0 && e.scrollTop === p.scrollTop && e.scrollLeft === p.scrollLeft;
  });
  await editor.focus();
  await editor.press("Control+a");
  await page.waitForFunction(() => !document.querySelector(".code-surface").classList.contains("colored"));
  await editor.press("End");
  await waitForPaint();
  await editor.press("Control+End");
  await editor.press("Space");
  await waitForPaint();
  await page.waitForFunction(() => {
    const e = document.querySelector("#editor"), p = document.querySelector(".syntax-layer");
    return e.scrollTop === p.scrollTop && e.scrollLeft === p.scrollLeft;
  });

  await page.route("**/syntax-worker.js", route => route.abort());
  await page.goto(question.href);
  await page.reload();
  await editor.waitFor();
  await editor.fill(starter);
  await page.waitForFunction(() => {
    const el = document.querySelector("#editor");
    return el && getComputedStyle(el).color !== "rgba(0, 0, 0, 0)";
  });
  await page.reload();
  assert.equal(await editor.inputValue(), starter);
  console.log(engine.name() + ": eight grammars, three palettes, saved drafts, selection, scroll alignment and plain-text fallback passed.");
} finally {
  await browser.close();
}
