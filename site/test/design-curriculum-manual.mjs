// Run against a local build. Every question gets a new attempt in a disposable browser profile.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.DESIGN_STUDIO_URL || "http://127.0.0.1:4173/practice/design/");
const catalog = await fetch(new URL("briefs.json", base));
assert.ok(catalog.ok, `Cannot read the question catalog: HTTP ${catalog.status}`);
const questions = await catalog.json();
assert.ok(questions.length > 0, "The design catalog is empty");
const browser = await chromium.launch();
const failures = [];
let tested = 0;
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(base.href);
  for (const q of questions) {
    try {
      await page.getByRole("heading", { name: "System design studio" }).waitFor();
      const search = page.getByRole("searchbox", { name: "Search system design questions" });
      await search.fill(q.id);
      const link = page.locator(`a.brief-card[href="#${q.id}"]`);
      await link.click();
      await page.getByRole("heading", { name: q.title, exact: true }).waitFor();
      if (q.starter_diagram) {
        assert.equal(await page.getByText("Worked design", { exact: true }).count(), 0);
        for (const [index, followup] of q.scenarios.entries()) {
          await page.getByText(`Follow-up ${index + 1}`, { exact: true }).click();
          await page.getByText(followup, { exact: true }).waitFor();
        }
        await page.getByRole("button", { name: "Add starter diagram" }).click();
        await page.getByLabel("Requirements notes").fill("Track the result after a lost response.");
        await page.getByLabel("Checkpoint name").fill("My first attempt");
        await page.getByRole("button", { name: "Save checkpoint" }).click();
        await page.getByText("Worked design", { exact: true }).click();
        for (const paragraph of q.worked_design) {
          await page.getByText(paragraph, { exact: true }).waitFor();
        }
        tested++;
      }
      await page.getByRole("link", { name: "System design questions", exact: true }).click();
    } catch (error) {
      failures.push(`${q.id}: ${error.message}`);
      await page.goto(new URL("#library", base).href);
    }
  }
  assert.deepEqual(failures, []);
  console.log(`Opened ${questions.length} questions. Verified both follow-ups, starter insertion, checkpoint and worked answer for ${tested}.`);
} finally {
  await browser.close();
}
