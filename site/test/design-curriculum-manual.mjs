// Run against a local build. Every question gets a new attempt in a disposable browser profile.
import assert from "node:assert/strict";
import { guidedStages } from "../../shared/design/guided.mjs";
import { chromium } from "playwright";

const base = new URL(process.env.DESIGN_STUDIO_URL || "http://127.0.0.1:4173/practice/design/");
const catalog = await fetch(new URL("briefs.json", base));
assert.ok(catalog.ok, `Cannot read the question catalog: HTTP ${catalog.status}`);
const questions = await catalog.json();
assert.ok(questions.length > 0, "The design catalog is empty");
const browser = await chromium.launch();
const failures = [];
let tested = 0;
let checkedStages = 0;
let predictions = 0;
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
      const stages = guidedStages(q);
      assert.equal(stages.length, 6);
      for (const [i, stage] of stages.entries()) {
        const title = stage.title;
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        assert.equal(await page.locator("#stage-prompt").textContent(), stage.prompt, q.id + " " + title);
        if (i === 4) {
          for (const [j, scenario] of q.scenarios.entries()) {
            await page.getByText("Follow-up " + (j+1), { exact:true }).click();
            await page.locator(".guide-followups").getByText(scenario, {exact:true}).waitFor();
          }
        }
        await page.getByLabel("Your answer").fill("I would trace " + q.title + " through " + title + ".");
        await page.getByRole("button", {name:"Compare answer"}).click();
        const panel = page.locator(".guide-feedback");
        await panel.getByRole("heading", {name:"Self-check"}).waitFor();
        assert.deepEqual(await panel.locator("p").allTextContents(), [stage.check, stage.reference], q.id + " " + title);
        if (stage.key === "review") {
          assert.equal(typeof stage.prediction?.expected, "boolean", q.id + " needs a review prediction");
          const field = page.getByRole("group", {name:"Test your prediction"});
          await field.getByText(stage.prediction.statement, {exact:true}).waitFor();
          for (const choice of [!stage.prediction.expected, stage.prediction.expected]) {
            await field.getByRole("button", {name:choice ? "Agree" : "Disagree", exact:true}).click();
            const result = field.locator("#prediction-result");
            await result.getByText(choice === stage.prediction.expected ? "That follows from this scenario." : "Reconsider this prediction.", {exact:true}).waitFor();
            assert.equal(await result.locator("p").textContent(), stage.prediction.explanation);
            assert.equal(await page.getByLabel("Your answer").inputValue(), "I would trace " + q.title + " through " + title + ".");
          }
          predictions++;
        }
        checkedStages++;
        await page.getByRole("button", {name:i === 5 ? "Finish interview" : "Next step"}).click();
      }
      await page.getByRole("heading", {name:"Interview summary"}).waitFor();
      assert.equal(await page.locator(".guide-recap li").count(), 6);
      if (q.starter_diagram) {
        await page.getByRole("button", {name:"Open studio"}).click();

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
      const message = `${q.id}: ${error.message}`;
      console.error(message);
      failures.push(message);
      await page.goto(new URL("#library", base).href);
    }
  }
  assert.deepEqual(failures, []);
  console.log(`Opened ${questions.length} questions and checked ${checkedStages} guided steps. Tested both prediction outcomes for ${predictions} questions. Verified both follow-ups, starter insertion, checkpoint and worked answer for ${tested}.`);
} finally {
  await browser.close();
}
