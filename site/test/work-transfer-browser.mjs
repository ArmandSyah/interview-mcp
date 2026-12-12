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
  const types = {
    ".mjs": "application/javascript",
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".html": "text/html",
  };
  const unexpected = [];
  const serve = async (route) => {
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
  };
  async function freshPage() {
    const context = await browser.newContext();
    await context.route("**/*", serve);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (err) => unexpected.push(err.message));
    return page;
  }
  const page = await freshPage();
  const transfer = (page) => page.getByRole("button", { name: "Transfer saved work" }).click();
  const fileFrom = async (url) => {
    await page.goto(url);
    await transfer(page);
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download saved work" }).click();
    const file = await event;
    await page.getByText(/^Saved [0-9]+ records?\.$/).waitFor();
    const buffer = await readFile(await file.path());
    assert(!buffer.includes("fake-secret"));
    return { name: file.suggestedFilename(), mimeType: "application/json", buffer };
  };
  const sendTo = async (page, url, file) => {
    await page.goto(url);
    await transfer(page);
    const fallback = page.locator("dialog[open] details");
    await fallback.locator("summary").click();
    assert.match(await fallback.innerText(), /Save file.*same question and language/s);
    assert.match(await fallback.innerText(), /only code and notes/);
    await fallback.locator("summary").click();
    // A direct file assignment can bypass the disabled input while the catalogs load.
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByLabel("Import saved work").click(),
    ]);
    await chooser.setFiles(file);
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
  const editor = solutionEditor(page);
  await page.goto(oldSite + coding);
  await editor.fill("# original draft");
  // Simulate previously saved grades. Neither site needs a working judge for transfer.
  const python = "interview-workbench:practice:v1:0002-peak-signal-window/python";
  const question = resolve(root, "practice/questions/0002-peak-signal-window.json");
  const { cases } = JSON.parse(await readFile(question, "utf8"));
  await page.evaluate(({ key, cases }) => {
    const draft = JSON.parse(localStorage.getItem(key));
    const run = {
      id: "latest", questionId: "0002-peak-signal-window", language: "python",
      code: draft.code, revision: draft.revision, attemptId: draft.attemptId,
    };
    const prior = { ...run, id: "first", revision: "older", code: "# earlier code" };
    const report = cases.map(item => ({ ...item, actual: item.expected, passed: true }));
    const history = [{
      runId: "first", revision: "older", index: 1, input: "[[-4,-2,-7],2]", expected: "-6",
      text: "The best total is negative.", original: "0",
      outcomes: [{ runId: "latest", revision: run.revision, actual: "-6", passed: true }],
    }];
    localStorage.setItem(key, JSON.stringify({
      ...draft, run, history, passingRuns: 2,
      report: report.map((item, i) => i === 0 ? { ...item, actual: 0, passed: false } : item),
      previousRun: {
        run: prior,
        report: report.map((item, i) => i === 1 ? { ...item, actual: 0, passed: false } : item),
      },
      previousCustomRun: { code: prior.code, revision: prior.revision, input: "[[4,5],2]", output: "9" },
      customRun: {
        code: run.code, revision: run.revision, input: "[[7,8],2]", output: "null", error: "Missing return",
      },
      customInput: "[[1,2],1]",
    }));
    localStorage.setItem("sb-project-auth-token", "fake-secret");
  }, { key: python, cases });
  await page.goto(oldSite + design);
  await page.locator("#stage-answer").fill("Resolve an alias to its original URL.");
  await page.getByRole("button", { name: "Compare answer", exact: true }).click();
  await page.locator("#feedback-title").waitFor();
  const button = name => page.getByRole("button", { name, exact: true }).click();
  async function checkpoint(label) {
    await page.getByLabel("Checkpoint name").fill(label);
    await button("Save checkpoint");
    await page.getByRole("button", {name:"Open copy of " + label}).waitFor();
  }
  await button("Open studio");
  await page.getByLabel("Component name").fill("Redirect service");
  await button("Add component");
  await checkpoint("First design");
  await button("Guided interview");
  const file = await fileFrom(oldSite + "practice/design/");
  assert.match(await sendTo(page, newSite + "practice/", file), /Copied 5 records/);
  await page.goto(newSite + design);
  assert.equal(await page.locator("#stage-answer").inputValue(), "Resolve an alias to its original URL.");
  await page.locator("#feedback-title").waitFor();
  await button("Open studio");
  await button("Open copy of First design");
  await page.getByText("Components (1)", { exact: true }).click();
  await page.getByRole("button", {name:"Edit component Redirect service"}).waitFor();
  await page.getByLabel("Requirements notes").fill("Disable a link before its cache entry expires.");
  await checkpoint("Revised design");
  await page.goto(newSite + coding);
  assert.equal(await editor.inputValue(), "# original draft");
  await page.getByText("2 of 3 examples passed", { exact: true }).waitFor();
  await page.getByText("Previous results", { exact: true }).click();
  const previous = page.locator("#feedback details").filter({hasText:"Previous results"});
  await previous.getByText("Code used for this run", { exact: true }).click();
  await previous.getByText("# earlier code", { exact: true }).waitFor();
  await page.locator("#custom-case > summary").click();
  assert.equal(await page.locator("#custom-arguments").inputValue(), "[[1,2],1]");
  await page.getByText("Missing return", { exact: true }).waitFor();
  await page.getByText("Previous custom result", { exact: true }).click();
  await page.getByText("[[4,5],2]", { exact: true }).waitFor();
  await page.locator("#custom-arguments").fill("[[5,8],2]");
  await button("Practice coach");
  await page.getByText("Prediction history (1)", { exact: true }).click();
  await page.getByText("Prediction: The best total is negative.", { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).passingRuns, python), 2);
  await editor.fill("# newer draft");
  await page.goto(newSite + coding.replace("python", "go"));
  await editor.fill("// second language");
  const reverse = await fileFrom(newSite + "practice/");
  const updated = JSON.parse(reverse.buffer).records.find(record => record.key === python).value;
  assert.equal(updated.code, "# newer draft");
  assert.equal(updated.customInput, "[[5,8],2]");
  assert.equal(updated.previousCustomRun.output, "9");
  assert.equal(updated.previousRun.run.code, "# earlier code");
  assert.equal(updated.history[0].outcomes[0].actual, "-6");
  assert.match(await sendTo(page, oldSite + "practice/design/", reverse), /Copied [1-9] records.*[1-9] records? differed.*opens your local work.*other version is in the import file.*new browser profile/);
  await page.goto(oldSite + design);
  assert.equal(await page.locator("#stage-answer").inputValue(), "Resolve an alias to its original URL.");
  await button("Open studio");
  await button("Open copy of Revised design");
  assert.equal(await page.getByLabel("Requirements notes").inputValue(), "Disable a link before its cache entry expires.");
  await page.goto(oldSite + coding);
  assert.equal(await editor.inputValue(), "# original draft");
  assert.equal(await page.locator("#custom-arguments").inputValue(), "[[1,2],1]");
  await page.goto(oldSite + coding.replace("python", "go"));
  assert.equal(await editor.inputValue(), "// second language");
  // A separate browser profile can open the conflicting version without replacing the original.
  const recoveryPage = await freshPage();
  assert.match(await sendTo(recoveryPage, oldSite + "practice/", reverse), /Copied [1-9] records/);
  await recoveryPage.goto(oldSite + coding);
  assert.equal(await solutionEditor(recoveryPage).inputValue(), "# newer draft");
  assert.equal(await recoveryPage.locator("#custom-arguments").inputValue(), "[[5,8],2]");
  await page.goto(oldSite + coding);
  assert.equal(await editor.inputValue(), "# original draft");
  assert.deepEqual(unexpected, []);
  console.log(
    "PASS Transfer and rollback covered code, custom input, earlier results, predictions, design checkpoints and conflicts.",
  );
} finally {
  await browser.close();
}
