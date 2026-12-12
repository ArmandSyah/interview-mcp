import {exampleFixture, confirmExample} from "./example-fixture.mjs";
import { solutionEditor } from "./solution-editor.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const id = "0002-peak-signal-window";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const external = [];
const hostedSessions = [];
await context.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/hosted-session.js")) hostedSessions.push(url.pathname);
  if (url.protocol.startsWith("http") && url.origin !== new URL(base).origin) {
    external.push(url.origin);
    return route.abort();
  }
  return route.continue();
});
const record = page => page.evaluate(id => JSON.parse(localStorage.getItem("interview-workbench:practice:v1:" + id + "/javascript")), id);
const url = base + "#" + id + "/javascript";
const incorrect = "function peak_signal_window(signals, size) { return signals[1] + signals[2]; }";
const correct = "function peak_signal_window(signals, size) { return Math.max(...signals.slice(size - 1).map((_, i) => signals.slice(i, i + size).reduce((sum, n) => sum + n, 0))); }";
const errors = [];
function watch(page) { page.on("pageerror", error => errors.push(error.message)); }
const pauseExample = await exampleFixture(context);
try {
  let page = await context.newPage();
  watch(page);
  await page.goto(url);
  await page.getByRole("button", { name: "Practice coach" }).click();
  await page.getByRole("button", { name: "Run current draft" }).waitFor();
  await solutionEditor(page).fill(incorrect);
  await page.getByRole("button", { name: "Run examples", exact: true }).click();
  await confirmExample(page);
  await page.getByText("0 of 3 examples passed", { exact: true }).waitFor();
  const before = await record(page);
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  const question = "Which adjacent pair did your loop inspect last?";
  await page.getByLabel(question).fill("−1 and 4");
  await page.close();
  page = await context.newPage();
  watch(page);
  await page.goto(url);
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  assert.equal(await page.getByLabel(question).inputValue(), "−1 and 4");
  await page.getByRole("button", { name: "Save prediction" }).click();
  await page.getByText("Find your predicted pair in the input. Is there another pair after it?").waitFor();
  const answered = await record(page);
  assert.deepEqual(answered.report, before.report);
  assert.deepEqual(answered.run, before.run);
  assert.equal(answered.hints, before.hints);
  assert.deepEqual(answered.chat, before.chat);
  assert.equal(answered.prediction.answered, true);
  await page.reload();
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  await page.getByText("−1 and 4", { exact: true }).waitFor();
  await solutionEditor(page).fill(correct);
  await page.getByText("Run the current draft to discuss its result.").waitFor();
  await page.getByRole("button", { name: "Run current draft" }).click();
  await confirmExample(page);
  await page.getByText("3 of 3 examples passed", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Practice coach" }).click();
  assert.equal(await page.getByRole("button", { name: "Save prediction" }).count(), 0);

  const compared = page.getByRole("region", { name: "Prediction result" });
  await compared.getByText("Example 1 now passes.", { exact: true }).waitFor();
  assert.match(await compared.innerText(), /−1 and 4/);
  const rerun = await record(page);
  assert.equal(rerun.report[0].actual, 7);
  assert.equal(rerun.history[0].runId, before.run.id);
  assert.equal(rerun.history[0].original, "3");
  assert.equal(rerun.history[0].outcomes[0].actual, "7");
  assert.equal(rerun.history[0].outcomes[0].runId, rerun.run.id);
  assert.equal(rerun.attemptId, before.attemptId);
  assert.equal(await solutionEditor(page).inputValue(), correct);
  if (process.env.COACH_SCREENSHOT) await page.screenshot({ path: process.env.COACH_SCREENSHOT });

  // Keep the response pending until the edits have reached the draft.
  await solutionEditor(page).fill(incorrect);
  const release = pauseExample();
  const pendingRequest = page.waitForRequest("**/api/examples");
  await page.locator("#run").click();
  await confirmExample(page);
  await pendingRequest;
  await solutionEditor(page).fill(incorrect + " ");
  await solutionEditor(page).fill(incorrect);
  release();
  await page.getByText("These results belong to an earlier draft. Run the examples again.").waitFor();
  const delayed = await record(page);
  assert.equal(delayed.report[0].actual, 3);
  assert.notEqual(delayed.run.revision, delayed.revision);
  assert.equal(await page.getByRole("button", { name: "Discuss failed example" }).count(), 0);
  // An older record still shows its saved results. It must run again to discuss them.
  await page.evaluate(id => {
    const key = "interview-workbench:practice:v1:" + id + "/javascript";
    const legacy = JSON.parse(localStorage.getItem(key));
    for (const field of ["revision", "run", "prediction", "attemptId"]) delete legacy[field];
    legacy.stale = false;
    legacy.hints = 1;
    localStorage.setItem(key, JSON.stringify(legacy));
  }, id);
  await page.reload();
  await page.getByText("Run the current draft to discuss this saved result.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Discuss failed example" }).count(), 0);
  assert.equal(await solutionEditor(page).inputValue(), incorrect);
  await page.getByRole("button", { name: "Practice coach" }).click();
  await page.getByRole("button", { name: "Run current draft" }).click();
  await confirmExample(page);
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  await page.getByLabel(question).waitFor();
  assert.equal((await record(page)).hints, 1);

  await solutionEditor(page).fill('function peak_signal_window() { throw new Error("cannot read input"); }');
  await page.getByRole("button", { name: "Run examples", exact: true }).click();
  await confirmExample(page);
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  await page.getByLabel("Which operation do you expect to fail first on this input?").waitFor();
  assert.deepEqual(external, []);
  assert.deepEqual(hostedSessions, [], "Mock account tests must not contact Supabase");
  assert.deepEqual(errors, []);
  console.log("Coaching passed with mocked run responses. The 7/3 run, prediction, reload, corrected run, and delayed result used no external requests.");
} finally { await browser.close(); }
