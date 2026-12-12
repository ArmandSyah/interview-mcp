import assert from "node:assert/strict";
import { chromium, firefox } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const engine = process.argv.includes("--firefox") ? firefox : chromium;
const browser = await engine.launch();
const page = await browser.newPage({ colorScheme: "dark" });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const editor = solutionEditor(page);
const input = page.locator("#editor textarea.inputarea");
const samples = {
  python: 'def trace():\n    return "<value>&", 7  # note',
  cpp: 'int trace() { return 7; } // note',
  go: 'func trace() int { return 7 } // note',
  java: 'class Job { int trace() { return 7; } } // note',
  csharp: 'class Job { int trace() { return 7; } } // note',
  rust: 'fn trace() -> i32 { return 7; } // note',
  javascript: 'function trace() { return 7; } // note',
  typescript: 'function trace(): number { return 7; } // note',
};
async function colors() {
  await page.locator("#editor .view-line").filter({hasText:"note"}).first().waitFor();
  await page.waitForFunction(() => {
    const spans = document.querySelectorAll("#editor .view-line span span");
    return new Set([...spans].map(el => getComputedStyle(el).color)).size >= 4;
  });
  return page.locator("#editor .view-line span span").evaluateAll(spans => {
    const result = {};
    for (const el of spans) {
      const text = el.textContent.trim();
      for (const key of ["trace", "return", "7", "note", "<value>"]) {
        if (text.includes(key)) result[key] = getComputedStyle(el).color;
      }
    }
    return result;
  });
}
async function appearance(label, value) {
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await page.getByLabel(label).selectOption(value);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
try {
  await page.goto(base + "#0002-peak-signal-window/python");
  for (const [language, code] of Object.entries(samples)) {
    if (language !== "python") await page.getByLabel("Language", {exact:true}).selectOption(language);
    await page.waitForURL(url => url.hash.endsWith("/" + language));
    await editor.fill(code);
    assert.equal(await editor.inputValue(), code, language);
    const normal = await colors();
    assert.equal(new Set(Object.values(normal)).size, language === "python" ? 5 : 4, language + JSON.stringify(normal));
    await page.locator("#editor .view-line").first().click();
    await editor.press("ControlOrMeta+a");
    assert.deepEqual(await colors(), normal, language);
    await editor.press("Tab");
    const indent = language === "go" ? "\t" : "    ";
    assert.equal(await editor.inputValue(), code.split("\n").map(line => indent + line).join("\n"), language);
    assert.equal(await input.evaluate(el => document.activeElement === el), true);
    await editor.press("Shift+Tab");
    assert.equal(await editor.inputValue(), code, language);
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), indent + code.replaceAll("\n", "\n" + indent));
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), code, language);
    await editor.press("ControlOrMeta+/");
    assert.match(await editor.inputValue(), language === "python" ? /^#/ : /^\/\//);
    await editor.press("ControlOrMeta+z");
    await editor.fill(language === "python" ? "if True:" : "if (true) {");
    await editor.press("Enter");
    assert.ok((await editor.inputValue()).endsWith("\n"+indent), language + JSON.stringify(await editor.inputValue()));
    const comment = language === "python" ? "#" : "//";
    const opener = language === "python" ? "if ready:" : language === "go" ? "if ready {" : "if (ready) {";
    const block = indent + opener + " " + comment + " process the next item";
    await editor.fill(block);
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), block + "\n" + indent.repeat(2), language + " block with comment");
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), block, language + " undo newline");
    const note = indent + comment + " " + opener + " " + comment + " example only";
    await editor.fill(note);
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), note + "\n" + indent, language + " comment alone");
    await editor.fill(")");
    await page.locator("#editor .squiggly-error").first().waitFor();
    const suggestions = page.locator("#editor .suggest-widget");
    for (const [key, before, after] of [
      ["Tab", "ret", "ret" + (language === "go" ? "\t" : " ")],
      ["Shift+Tab", indent + "ret", "ret"],
    ]) {
      await editor.fill(before);
      await editor.press("Control+Space");
      await suggestions.getByText("return", {exact:true}).first().waitFor();
      await editor.press(key);
      assert.equal(await editor.inputValue(), after, language + " " + key + " while suggestions are open");
      assert.equal(await input.evaluate(el => document.activeElement === el), true);
      await editor.press("ControlOrMeta+z");
      assert.equal(await editor.inputValue(), before, language + " undo " + key);
    }
    await editor.fill("accumulatedWindow\naccumu");
    await editor.press("Control+Space");
    await suggestions.getByText("accumulatedWindow", {exact:true}).first().waitFor();
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), "accumulatedWindow\naccumulatedWindow", language);
    await editor.fill("ret");
    await editor.press("Control+Space");
    await page.locator("#editor .suggest-widget").getByText("return", {exact:true}).first().waitFor();
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), "return", language);
    for (const [initial, left, suggestion, expected] of [
      ["retun", 1, "return", "return"],
      ["accumulatedWindow\naccumulatedWindw()", 3, "accumulatedWindow", "accumulatedWindow\naccumulatedWindow()"],
    ]) {
      await editor.fill(initial);
      for (let i = 0; i < left; i++) await editor.press("ArrowLeft");
      await editor.press("Control+Space");
      await suggestions.getByText(suggestion, {exact:true}).first().waitFor();
      await editor.press("Enter");
      assert.equal(await editor.inputValue(), expected, language + " complete inside " + initial);
      await editor.press("ControlOrMeta+z");
      assert.equal(await editor.inputValue(), initial, language + " undo " + suggestion);
    }
    await editor.fill("return value\nret");
    await editor.press("Control+Space");
    const keyword = suggestions.getByText("return", {exact:true});
    await keyword.first().waitFor();
    assert.equal(await keyword.count(), 1, language + " duplicate keyword");
    await editor.press("Enter");
    assert.equal(await editor.inputValue(), "return value\nreturn", language);
    await editor.fill(code);
    await editor.press("Escape");
    await editor.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "download");
    console.log(language + " keyboard, colors, diagnostics, and completion passed");
  }
  await page.getByLabel("Language", {exact:true}).selectOption("python");
  assert.equal(await editor.inputValue(), samples.python);
  assert.equal(await page.locator("#editor value").count(), 0);
  const palettes = [];
  for (const palette of ["classic", "ocean", "orchid"]) {
    await appearance("Syntax colors", palette);
    palettes.push((await colors()).return);
  }
  assert.equal(new Set(palettes).size, 3);
  await appearance("Color theme", "light");
  const light = await colors();
  assert.equal(new Set(Object.values(light)).size, 5);
  await editor.press("ControlOrMeta+a");
  assert.deepEqual(await colors(), light);
  await editor.press("ControlOrMeta+f");
  await page.locator("#editor .find-widget").first().waitFor();
  await page.keyboard.press("Escape");
  await editor.press("Control+g");
  await page.locator(".quick-input-widget").first().waitFor();
  await page.keyboard.press("Escape");
  await page.reload();
  assert.equal(await editor.inputValue(), samples.python);
  assert.equal(await page.locator("html").getAttribute("data-syntax-palette"), "orchid");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", {name:"Reset code"}).click();
  assert.equal(await editor.inputValue(), samples.python);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", {name:"Reset code"}).click();
  assert.match(await editor.inputValue(), /^def peak_signal_window/);
  await editor.press("ControlOrMeta+z");
  assert.equal(await editor.inputValue(), samples.python);
  // A short starter cannot reveal a lost scroll position or selection.
  const longDraft = Array.from({length: 150}, (_, i) => "line_" + (i + 1)).join("\n");
  for (const language of Object.keys(samples)) {
    await page.getByLabel("Language", {exact:true}).selectOption(language);
    await page.waitForURL(url => url.hash.endsWith("/" + language));
    await editor.fill(longDraft);
    await editor.press("Control+g");
    const goTo = page.locator(".quick-input-widget input");
    await goTo.fill(":110");
    await goTo.press("Enter");
    await page.locator("#editor .active-line-number").filter({hasText:/^110$/}).waitFor();
    await editor.press(process.platform === "darwin" ? "Meta+Shift+ArrowRight" : "Shift+End");
  }
  for (const [language, code] of Object.entries(samples)) {
    await page.getByLabel("Language", {exact:true}).selectOption(language);
    await page.waitForURL(url => url.hash.endsWith("/" + language));
    await page.locator("#editor .active-line-number").filter({hasText:/^110$/}).waitFor();
    await page.locator("#coach-tab").click();
    await page.locator("#results-tab").click();
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", {name:"Reset code"}).click();
    assert.notEqual(await editor.inputValue(), longDraft, language + " reset");
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), longDraft, language + " undo reset");
    await page.locator("#editor .active-line-number").filter({hasText:/^110$/}).waitFor();
    await input.focus();
    await page.keyboard.insertText("replacement");
    assert.equal(await editor.inputValue(), longDraft.replace("line_110", "replacement"), language);
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), longDraft, language);
    // The previous edit predates the language switch.
    await editor.press("ControlOrMeta+z");
    assert.equal(await editor.inputValue(), code, language + " undo after switching languages");
  }
  // A draft can change while the user works on another question.
  const other = "0001-category-burst-window";
  async function saveOtherDraft(code, failed) {
    await page.evaluate(async ({id, code, failed}) => {
      const {saveSession} = await import("./state.mjs?catalog=2");
      const revision = crypto.randomUUID();
      const customRun = failed
        ? {code, revision, line:1, error:"Previous run failed", input:"[[],1]"}
        : undefined;
      saveSession(id, "python", {code, revision, customRun});
    }, {id:other, code, failed});
  }
  await saveOtherDraft("broken", true);
  await page.goto(base + "#" + other + "/python");
  const marker = page.locator("#editor .squiggly-error").first();
  await marker.waitFor();
  await page.goto(base + "#0002-peak-signal-window/python");
  await page.locator("#editor .view-line").filter({hasText:"trace"}).first().waitFor();
  await saveOtherDraft("updated", false);
  await page.goto(base + "#" + other + "/python");
  await page.locator("#editor .view-line").filter({hasText:"updated"}).first().waitFor();
  assert.equal(await marker.count(), 0, "A replacement draft must not inherit old diagnostics");
  await page.goto(base + "#0002-peak-signal-window/python");
  await page.locator("#editor .view-line").filter({hasText:"trace"}).first().waitFor();
  await page.route("**/solution.js", route => route.abort());
  await page.reload();
  const fallback = page.locator("textarea#editor");
  assert.equal(await fallback.inputValue(), samples.python);
  await fallback.fill("# offline draft");
  await page.reload();
  assert.equal(await fallback.inputValue(), "# offline draft");
  assert.deepEqual(errors, []);
  console.log(engine.name() + ": themes, navigation, saved drafts, reset confirmation, undo and fallback passed.");
} finally {
  await browser.close();
}
