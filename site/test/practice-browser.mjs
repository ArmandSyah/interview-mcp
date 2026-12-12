import {exampleFixture, confirmExample} from "./example-fixture.mjs";
import access from "../../problems/access.json" with {type:"json"};
import { variants } from "../../shared/coaching/catalog.ts";
import { solutionEditor } from "./solution-editor.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const failures = [];
page.on("pageerror", (e) => failures.push(e.message));
await exampleFixture(context);
try {
  const total = Object.keys(access.coding).length;
  await page.goto(base);
  await page.getByRole("heading", { name: "Question library" }).waitFor();
  assert.equal(await page.locator(".question-name").count(), total - variants.size);
  await page.getByRole("button", { name: "Show variants" }).click();
  assert.equal(await page.locator(".question-name").count(), total);
  const links = await page.locator('a[aria-label^="Open main question"]').evaluateAll(items =>
    items.map(link => [
      link.closest("tr").querySelector(".question-name").hash.slice(1).split("/")[0],
      link.hash.slice(1).split("/")[0],
      link.parentElement.textContent,
    ]));
  assert.equal(links.length, variants.size);
  for (const [id, primary, note] of links) {
    assert.equal(primary, variants.get(id).primary, id);
    assert.ok(note.endsWith(variants.get(id).difference), id);
  }
  await page.getByRole("button", { name: "Hide variants" }).click();
  assert.equal(await page.locator(".question-name").count(), total - variants.size);
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some(entry => entry.name.endsWith("/hosted-coach.js"))), false);
  await page.getByLabel("Search questions").fill("0370-review-mentor-pairs");
  const scorePairs = page.getByRole("link", { name: "Pair Scores at Least a Given Distance Apart" });
  assert.equal(await scorePairs.count(), 1);
  await page.getByLabel("Search questions").fill("Maximum Number of Mentor–Trainee Pairs");
  await scorePairs.click();
  await page.getByRole("heading", { name: "Worked examples" }).waitFor();
  assert.deepEqual(await page.locator(".brief details[open] dt").allTextContents(), ["Input", "Output", "Explanation"]);
  assert.match(await solutionEditor(page).inputValue(), /maximum_mentor_pairs/);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.getByLabel("Search questions").fill("longest lesson run with a limit per category");
  assert.equal(await page.locator(".question-name").count(), 1);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("link", { name: "Merge Nearby Delivery Holds", exact: true }).click();
  const editor = solutionEditor(page);
  const answer =
    "def merge_delivery_holds(holds, grace_days):\n    return []\n";
  await editor.fill(answer);
  await context.setOffline(true);
  await page.getByText("Offline. Reconnect to run code. You can still edit and save.").waitFor();
  assert.equal(await page.locator("#run").isDisabled(), true);
  assert.equal(await page.locator("#download").isEnabled(), true);
  assert.equal(await editor.inputValue(), answer);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Run examples" }).click();
  await confirmExample(page);
  await page.getByText("1 of 4 examples passed").waitFor({ timeout: 90000 });
  await page.getByRole("button", { name: "Discuss failed example" }).click();
  await page.getByLabel("Which part of the input should produce the first returned value?").waitFor();
  await page.evaluate(() => {
    globalThis.handoffCopies = [];
    Object.defineProperty(navigator, "clipboard", {configurable:true,
      value:{writeText: async value => { globalThis.handoffCopies.push(value); }}});
  });
  await page.getByText("Use ChatGPT or Claude", {exact:true}).click();
  const preview = page.getByLabel("Text to copy");
  assert.ok(!(await preview.inputValue()).includes(answer));
  await page.getByLabel("Include my current code").check();
  assert.ok((await preview.inputValue()).includes(answer));
  assert.deepEqual(await page.evaluate(() => globalThis.handoffCopies), []);
  await page.getByRole("button", {name:"Copy excerpt"}).click();
  assert.deepEqual(await page.evaluate(() => globalThis.handoffCopies), [await preview.inputValue()]);
  for (const [provider,url] of [["ChatGPT","https://chatgpt.com/"], ["Claude","https://claude.ai/new"]]) {
    const link = page.getByRole("link", {name:"Continue in " + provider});
    assert.equal(await link.getAttribute("href"), url);
    assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
  }
  await page.getByText("Use ChatGPT or Claude", {exact:true}).click();
  await page.getByRole("button", { name: "Show hint 1 of 3" }).click();
  await page.getByRole("button", { name: "Show hint 2 of 3" }).waitFor();
  await page.reload();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), answer);
  await page.getByText("1 of 4 examples passed").waitFor();
  await editor.fill(answer + "# revised\n");
  await page.getByText(/earlier draft/).waitFor();
  await page.getByLabel("Language", { exact: true }).selectOption("javascript");
  await editor.fill(
    "function merge_delivery_holds(holds, grace_days) { return []; }",
  );
  await page.getByRole("button", { name: "Run examples" }).click();
  await confirmExample(page);
  await page.getByText("1 of 4 examples passed").waitFor();
  await page.getByLabel("Language", { exact: true }).selectOption("typescript");
  await editor.fill(
    "function merge_delivery_holds(holds: number[][], grace_days: number): number[][] { return []; }",
  );
  await context.setOffline(true);
  await page.getByText("Offline. Reconnect to run code. You can still edit and save.").waitFor();
  assert.equal(await page.locator("#run").isDisabled(), true);
  assert.equal(await page.locator("#download").isEnabled(), true);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Run examples" }).click();
  await confirmExample(page);
  await page.getByText("1 of 4 examples passed").waitFor();
  await page.getByLabel("Language", { exact: true }).selectOption("cpp");
  await page.getByRole("button", { name: "Run examples" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page.getByLabel("Language", { exact: true }).selectOption("python");
  assert.equal(await editor.inputValue(), answer + "# revised\n");
  await page.getByRole("button", { name: "Practice coach" }).click();
  await page.getByRole("button", { name: "Show hint 2 of 3" }).waitFor();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page
    .getByLabel("Practice status", { exact: true })
    .selectOption("In progress");
  assert.equal(await page.locator(".question-name").count(), 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Merge Nearby Delivery Holds", exact: true }).click();
  await page.getByRole("link", { name: "Go to editor" }).click();
  assert.equal(
    await page.locator("#editor textarea.inputarea").evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  // Exercise the browser model adapter without downloading a device model in CI.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, "LanguageModel", {
      configurable: true,
      value: {
        availability: async () => "available",
        create: async () => ({
          prompt: async (text) => {
            globalThis.coachRequest = JSON.parse(text);
            if (globalThis.coachRequest.question === "Which example should I try?")
              return '{"name":"submit_solution","arguments":{}}';
            return "Which two ranges would you compare first?";
          },
          destroy() {},
        }),
      },
    });
  });
  await page.reload();
  await page.getByRole("button", { name: "Practice coach" }).click();
  await page.getByLabel("Your question").fill("Which example should I try?");
  await page.getByRole("button", { name: "Ask coach" }).click();
  await page.locator(".transcript").getByText(
    "Run the current draft to discuss its result.",
    { exact: true },
  ).waitFor();
  assert.equal(await page.locator(".transcript").getByText(/submit_solution/).count(), 0);
  await page.getByLabel("Your question").fill("Which case should I trace?");
  await page.getByRole("button", { name: "Ask coach" }).click();
  await page.getByText("Which two ranges would you compare first?").waitFor();
  assert.equal(
    await page.evaluate(() => globalThis.coachRequest.context.examples),
    null,
  );
  await page.reload();
  await page.getByRole("button", { name: "Practice coach" }).click();
  await page.getByText("Which two ranges would you compare first?").waitFor();
  await page.goto(base + "#0002-peak-signal-window/javascript");
  await page.getByText("Run the 3 worked examples to compare your output with the expected values.").waitFor();
  await page.evaluate(() => {
    localStorage.setItem(
      "interview-workbench:practice:v1:0002-peak-signal-window/javascript",
      JSON.stringify({ code: "// my saved solution", report: [{ passed: true }] }),
    );
  });
  await page.reload();
  await page.getByText("This question now has different worked examples. Run the examples again.").waitFor();
  assert.equal(await editor.inputValue(), "// my saved solution");
  const runExamples = page.getByRole("button", { name: "Run examples", exact: true });
  for (const [code, result] of [
    ["function peak_signal_window() { return 7; }", "1 of 3 examples passed"],
    ["function peak_signal_window(a, k) { return Math.max(...a.slice(k - 1).map((_, i) => a.slice(i, i + k).reduce((x, y) => x + y, 0))); }", "3 of 3 examples passed"],
  ]) {
    await editor.fill(code);
    await runExamples.click();
    await confirmExample(page);
    await page.getByText(result, { exact: true }).waitFor();
  }
  const savedCode = await editor.inputValue();
  await page.reload();
  await page.getByText("3 of 3 examples passed", {exact:true}).waitFor();
  await page.evaluate(() => {
    const key = "interview-workbench:practice:v1:0002-peak-signal-window/javascript";
    const session = JSON.parse(localStorage.getItem(key));
    session.report[1].expected = -99;
    localStorage.setItem(key, JSON.stringify(session));
  });
  await page.reload();
  await page.getByText("This question now has different worked examples. Run the examples again.").waitFor();
  assert.equal(await editor.inputValue(), savedCode);
  assert.equal(await page.getByText("3 of 3 examples passed", {exact:true}).count(), 0);
  assert.deepEqual(failures, []);
  console.log(
    "Browser practice passed simulated runner responses, failed-example coaching, hint persistence, stale results, language drafts, compiler consent cancellation, filters, and mobile navigation.",
  );
} finally {
  await browser.close();
}
