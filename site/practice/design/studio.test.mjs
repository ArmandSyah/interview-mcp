import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const sourceRoot = resolve(root, "../..");
const servedRoots = [resolve(sourceRoot, "site"), resolve(sourceRoot, "shared/design")];
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".mjs": "text/javascript",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  let pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = resolve(sourceRoot, "." + pathname);
  const requirementCheck = resolve(sourceRoot, "supabase/functions/_shared/design-requirements.mjs");
  if (file !== requirementCheck && !servedRoots.some(allowed => file.startsWith(allowed + sep))) {
    res.writeHead(403).end();
    return;
  }
  try {
    res
      .writeHead(200, {
        "Content-Type": mime[extname(file)] || "application/octet-stream",
      })
      .end(await readFile(file));
  } catch {
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(
    process.env.DESIGN_STUDIO_URL ||
      "http://127.0.0.1:" + server.address().port + "/site/practice/design/",
  );
  await page.getByRole("heading", { name: "System design studio" }).waitFor();
  const catalog = page.locator(".brief-card");
  const bundled = JSON.parse(await readFile(resolve(root, "design/briefs.json"), "utf8"));
  assert.deepEqual(await catalog.locator("h2").allTextContents(), bundled.map(p => p.title));
  await catalog.filter({hasText:"Design an API Rate Limiter"}).click();
  const quotaAnswer = page.getByRole("textbox", {name:/Your answer/});
  await quotaAnswer.fill("Allow 60 requests per account per minute. Both regions share that limit.");
  await page.getByRole("button", {name:"Compare answer"}).click();
  await page.locator(".guide-feedback").getByText(/100 requests per second across all servers/).waitFor();
  assert.equal(await quotaAnswer.inputValue(), "Allow 60 requests per account per minute. Both regions share that limit.");
  await quotaAnswer.fill("Keep the extra time for at least 95% of checks within 0.02 seconds.");
  await page.getByRole("button", {name:"Compare answer"}).click();
  await page.locator(".guide-feedback").getByText(/0.02 seconds where the question specifies 10 milliseconds/).waitFor();
  await page.getByRole("link", {name:"System design questions"}).click();
  await catalog.first().focus();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Design a URL Shortener" }).waitFor();
  const answer = page.getByRole("textbox", { name: "Your answer" });
  const step = page.getByRole("heading", { name: "Scope", exact: true });
  await step.waitFor();
  assert.equal(await page.locator("#component").count(), 0);
  await page.getByRole("button", { name: "Compare answer" }).click();
  await page.getByText("Write an answer before you compare it.").waitFor();
  await answer.fill("The publisher can disable a link after the poster goes to print.");
  await page.getByRole("button", { name: "Compare answer" }).click();
  await page.getByRole("heading", { name: "Self-check" }).waitFor();
  await page.locator(".guide-outline [aria-current=step]").getByText("Compared", {exact:true}).waitFor();
  if (process.env.GUIDED_SCREENSHOT) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({path:process.env.GUIDED_SCREENSHOT, fullPage:true});
  }
  await page.getByRole("button", { name: "Revise answer" }).click();
  assert.equal(await answer.evaluate(el => el === document.activeElement), true);
  await answer.fill("The publisher owns the link and may disable it.");
  await page.getByText("Your answer changed. Compare this version when you are ready.").waitFor();
  assert.equal(await page.locator(".guide-outline [aria-current=step] small").count(), 0);
  await page.getByRole("button", { name: "Next step" }).click();
  await page.reload();
  await page.getByRole("heading", { name: "Data", exact: true }).waitFor();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  assert.equal(await answer.inputValue(), "The publisher owns the link and may disable it.");
  await page.setViewportSize({width:390, height:844});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("2");
  await page.getByRole("heading", {name:"Interfaces", exact:true}).waitFor();
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("0");
  await page.setViewportSize({width:1280, height:840});
  await page.getByRole("button", { name: "Open studio", exact: true }).click();
  assert.equal(await page.getByLabel("Requirements notes").inputValue(), "The publisher owns the link and may disable it.");
  const name = page.getByLabel("Component name");
  for (const label of ["Gateway", "Store"]) {
    await name.fill(label);
    await page.getByRole("button", { name: "Add component" }).click();
  }
  await page.getByLabel("Connection label").fill("reads");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByText("Gateway → Store · reads").waitFor();
  await page
    .getByRole("img", { name: "2 components and 1 connection" })
    .waitFor();
  if (process.env.DESIGN_SCREENSHOT)
    await page.screenshot({ path: process.env.DESIGN_SCREENSHOT });
  const notes = page.getByRole("textbox", { name: "Requirements notes" });
  await notes.fill("Owner-only changes");
  await page.getByText("Use ChatGPT or Claude", { exact: true }).click();
  const excerpt = page.getByLabel("Text to copy");
  assert.match(await excerpt.inputValue(), /Design a URL Shortener/);
  assert.doesNotMatch(await excerpt.inputValue(), /Owner-only changes/);
  const draftBox = page.getByRole("checkbox", { name: "Include my design notes" });
  const draftLabel = page.locator("label.provider-draft");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 840 });
    const box = await draftBox.boundingBox();
    const text = await draftLabel.locator("span").boundingBox();
    const row = await draftLabel.boundingBox();
    assert.ok(box.width >= 12 && box.width <= 20 && box.width === box.height, JSON.stringify(box));
    assert.ok(row.height >= 48, JSON.stringify(row));
    assert.ok(Math.abs(box.x - row.x) < 2, JSON.stringify({ box, row }));
    const gap = text.x - box.x - box.width;
    assert.ok(gap >= 4 && gap <= 12, JSON.stringify({ box, text }));
  }
  await draftLabel.locator("span").click();
  assert.equal(await draftBox.isChecked(), true);
  await page.emulateMedia({ forcedColors: "active" });
  assert.equal(await draftBox.evaluate(el => getComputedStyle(el).appearance), "auto");
  await draftBox.focus();
  await page.keyboard.press("Space");
  assert.equal(await draftBox.isChecked(), false);
  await page.keyboard.press("Space");
  await page.emulateMedia({ forcedColors: "none" });
  await page.setViewportSize({ width: 1280, height: 840 });
  assert.match(await excerpt.inputValue(), /Owner-only changes/);
  await page.getByText("Use ChatGPT or Claude", { exact: true }).click();
  const hint = page.getByRole("button", { name: /Next prompt/ });
  await hint.click();
  await page.getByLabel("Checkpoint name").fill("Baseline");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await notes.fill("A revised design");
  await page.reload();
  await notes.waitFor();
  assert.equal(await notes.inputValue(), "A revised design");
  await page.getByRole("button", { name: "Open copy of Baseline" }).click();
  assert.equal(await notes.inputValue(), "Owner-only changes");
  await page.getByText("Start again", { exact: true }).click();
  await page.getByRole("button", { name: "Restart question" }).click();
  assert.equal(await notes.inputValue(), "");
  await page.getByRole("button", { name: "Open copy of Baseline" }).click();
  assert.equal(await notes.inputValue(), "Owner-only changes");
  await page.getByText("Components (2)", { exact: true }).click();
  await page.getByRole("button", { name: "Edit component Store" }).click();
  await name.fill("Alias store");
  await page.getByRole("button", { name: "Save component" }).click();
  await page.getByText("Gateway → Alias store · reads").waitFor();
  await page.getByText("Components (2)", { exact: true }).click();
  await page
    .getByRole("button", { name: "Remove component Alias store" })
    .click();
  await page
    .getByRole("img", { name: "1 component and 0 connections" })
    .waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.getByRole("link", { name: "System design questions" }).click();
  const card = page.getByRole("link", { name: /Design a URL Shortener/ });
  assert.match(await card.innerText(), /Resume design/);
  await page.getByRole("link", { name: /Design a Chronological Feed/ }).click();
  await page.getByRole("heading", { name: "Design a Chronological Feed" }).waitFor();
  await page.getByRole("button", { name: "Open studio" }).click();
  assert.equal(await notes.inputValue(), "");
  await page.getByRole("link", { name: "System design questions" }).click();
  await page.getByRole("link", { name: /Design a Ticket Reservation Service/ }).click();
  await page.getByRole("button", { name: "Open studio" }).click();
  assert.equal(await page.getByText("Worked design", { exact: true }).count(), 0);
  await page.getByText("Follow-up 1", {exact:true}).click();
  await page.getByText("Follow-up 2", {exact:true}).click();
  await page.getByRole("button", { name: "Add starter diagram" }).click();
  await page.getByRole("img", { name: "4 components and 3 connections" }).waitFor();
  await page.getByLabel("Checkpoint name").fill("Seat hold");
  await page.getByRole("button", { name: "Save checkpoint" }).click();
  await page.getByText("Worked design", { exact: true }).click();
  const ticket = bundled.find(q => q.title === "Design a Ticket Reservation Service");
  assert.ok(ticket.worked_design.length > 0);
  assert.deepEqual(await page.locator("details[open]").filter({
    has: page.getByText("Worked design", { exact: true }),
  }).locator("p").allTextContents(), ticket.worked_design);
  await page.reload();
  await page.getByText("Worked design", { exact: true }).waitFor();
  await page.evaluate(() => {
    localStorage.setItem("iw.design.v1.design-object-vault", JSON.stringify({
      nodes: [{id:"old-storage", name:"Archive store", kind:"Database"}], edges: [],
      notes: {requirements:"A reader can fetch the completed object.", failure_modes:"A partial upload expires."},
      hints: 2,
    }));
    location.hash = "design-object-vault";
  });
  await page.reload();
  await page.getByRole("heading", {name:"Scope", exact:true}).waitFor();
  assert.equal(await answer.inputValue(), "A reader can fetch the completed object.");
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("3");
  await page.getByRole("img", {name:"1 component and 0 connections"}).waitFor();
  await page.getByRole("button", {name:"Compare answer"}).click();
  await page.getByRole("heading", {name:"Self-check"}).waitFor();
  await page.getByLabel("Component name").fill("Reader");
  await page.getByRole("button", {name:"Add component"}).click();
  await page.getByText("Your answer changed. Compare this version when you are ready.").waitFor();
  assert.equal(await page.locator(".guide-outline [aria-current=step] small").count(), 0);
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("4");
  await page.getByText("Saved failure notes", {exact:true}).click();
  await page.getByText("A partial upload expires.", {exact:true}).waitFor();
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("5");
  await page.getByRole("button", {name:"Finish interview"}).click();
  await page.reload();
  await page.getByRole("heading", {name:"Interview summary"}).waitFor();
  assert.equal(await page.locator(".guide-recap li").count(),6);
  await page.evaluate(() => { location.hash = "design-request-admission"; });
  await page.getByRole("heading", {name:"Design an API Rate Limiter", exact:true}).waitFor();
  const savedAnswer = "One customer cannot spend another customer's allowance.";
  await answer.fill(savedAnswer);
  await page.getByRole("button", {name:"Compare answer"}).click();
  await page.getByRole("heading", {name:"Self-check"}).waitFor();
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("5");
  await page.getByRole("button", {name:"Agree", exact:true}).click();
  await page.locator("#prediction-result").waitFor();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("iw.design.v1.design-request-admission")));
  const rateLimiter = bundled.find(q => q.id === "design-request-admission");
  assert.match(rateLimiter.revision, /^[a-f0-9]{64}$/);
  assert.equal(stored.guide.checks.scope.revision, rateLimiter.revision);
  assert.equal(stored.guide.prediction.revision, rateLimiter.revision);
  await page.route("**/design/briefs.json", async route => {
    const response = await route.fetch();
    const updated = await response.json();
    const question = updated.find(q => q.id === rateLimiter.id);
    question.revision = "a".repeat(64);
    question.constraints = ["Peak demand doubles in the revised question."];
    await route.fulfill({response, json:updated});
  });
  await page.reload();
  await page.getByRole("heading", {name:"Review", exact:true}).waitFor();
  assert.equal(await page.locator("#prediction-result").count(), 0);
  await page.getByRole("combobox", {name:"Interview step", exact:true}).selectOption("0");
  assert.equal(await answer.inputValue(), savedAnswer);
  await page.getByText("The question changed. Review your saved answer against this version.").waitFor();
  assert.equal(await page.getByRole("heading", {name:"Self-check"}).count(), 0);
  await page.getByRole("button", {name:"Compare answer"}).click();
  await page.getByRole("heading", {name:"Self-check"}).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Guided stages, local self-check, resumed answers, legacy drafts, stale diagram checks, mobile, and the public design catalog, staged follow-ups, worked designs, keyboard entry, graph editing, notes, prompts, snapshots, restart, persistence, and mobile layout passed.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
