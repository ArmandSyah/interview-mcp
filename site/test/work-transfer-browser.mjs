// Serve the built files on two simulated origins. No requests leave this browser.
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import assert from "node:assert/strict";
import { solutionEditor } from "./solution-editor.mjs";

const root = resolve(process.argv[2] || "dist");
const oldSite = "https://old.example/interview-mcp/";
const newSite = "https://review.interview-workbench-staging.pages.dev/";
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const types = {
    ".mjs": "application/javascript",
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".html": "text/html",
  };
  const unexpected = [];
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    const base = [oldSite, newSite].find((prefix) => url.startsWith(prefix));
    if (!base) {
      unexpected.push(url);
      return route.abort();
    }
    // Static GitHub Pages has no execution gateway. Draft transfers must still work.
    if (url === base + "api/code-runs?status") return route.fulfill({status:404});
    const path = url.slice(base.length).split(/[?#]/)[0];
    const file = resolve(root, path + (path.endsWith("/") ? "index.html" : ""));
    assert(file.startsWith(root + sep));
    await route.fulfill({ path: file, contentType: types[extname(file)] });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (err) => unexpected.push(err.message));
  const transfer = () => page.getByRole("button", { name: "Transfer saved work" }).click();
  const fileFrom = async (url) => {
    await page.goto(url);
    await transfer();
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download saved work" }).click();
    const file = await event;
    await page.getByText(/^Saved [0-9]+ records?\.$/).waitFor();
    const buffer = await readFile(await file.path());
    assert(!buffer.includes("fake-secret"));
    return { name: file.suggestedFilename(), mimeType: "application/json", buffer };
  };
  const sendTo = async (url, file) => {
    await page.goto(url);
    await transfer();
    await page.getByLabel("Import saved work").setInputFiles(file);
    const status = page.locator("dialog [role=status]");
    await status.filter({ hasText: /Copied/ }).waitFor();
    const text = await status.textContent();
    // An import that adds records reloads the page when the dialog closes.
    const reload = /Copied [1-9]/.test(text) && page.waitForEvent("load");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    if (reload) await reload;
    return text;
  };
  const coding = "practice/#0002-peak-signal-window/python";
  const design = "practice/design/#design-link-aliases";
  const key = "iw.design.v1.design-link-aliases";
  const editor = solutionEditor(page);
  await page.goto(oldSite + coding);
  await editor.fill("# original draft");
  await page.goto(oldSite + design);
  await page.locator("#stage-answer").fill("Resolve an alias to its original URL.");
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page.locator("#feedback-title").waitFor();
  await page.evaluate((key) => {
    const draft = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(
      key + ".checkpoint.one",
      JSON.stringify({ id: "one", time: 2, label: "Example", draft }),
    );
    localStorage.setItem("sb-project-auth-token", "fake-secret");
  }, key);
  const file = await fileFrom(oldSite + "practice/design/");
  assert.match(await sendTo(newSite + "practice/", file), /Copied 5 records/);
  await page.goto(newSite + design);
  assert.equal(await page.locator("#stage-answer").inputValue(), "Resolve an alias to its original URL.");
  await page.locator("#feedback-title").waitFor();
  assert.equal(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key + ".checkpoint.one")).label, key),
    "Example",
  );
  await page.goto(newSite + coding);
  assert.equal(await editor.inputValue(), "# original draft");
  await editor.fill("# newer draft");
  await page.goto(newSite + coding.replace("python", "go"));
  await editor.fill("// second language");
  const reverse = await fileFrom(newSite + "practice/");
  assert.match(await sendTo(oldSite + "practice/design/", reverse), /Copied 1 record.*[1-9] records? differed.*opens your local work.*other version is in the import file/);
  await page.goto(oldSite + coding);
  assert.equal(await editor.inputValue(), "# original draft");
  await page.goto(oldSite + coding.replace("python", "go"));
  assert.equal(await editor.inputValue(), "// second language");
  assert.deepEqual(unexpected, []);
  console.log(
    "PASS Transfer between GitHub project path and staging, design checks, checkpoints, code, rollback and conflict preservation.",
  );
} finally {
  await browser.close();
}
