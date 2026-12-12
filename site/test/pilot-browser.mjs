import assert from "node:assert/strict";
import { chromium } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const root = new URL(process.env.SITE_QA_URL || "http://127.0.0.1:4173/");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({timezoneId:"America/Los_Angeles"});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.on("request", req => {
    if (req.method() !== "GET" || (req.url().startsWith("http") && new URL(req.url()).origin !== root.origin))
      errors.push(req.method() + " " + req.url());
  });
  await page.addInitScript(() => {
    window.copies = [];
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: text => window.copies.push(text) },
    });
  });
  const flag = async (section, expected) => {
    const state = await read();
    await page.getByText("Flag unclear wording", {exact:true}).click();
    await page.getByLabel("Unclear section").selectOption(section);
    assert.equal(await page.getByLabel("Report to copy").inputValue(), expected);
    assert.deepEqual(await page.evaluate(() => window.copies), []);
    await page.getByRole("button", {name:"Copy report"}).click();
    assert.deepEqual(await page.evaluate(() => window.copies), [expected]);
    assert.deepEqual(await read(), state);
  };
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("iw.pilot.v1")));
  const visit = path => page.goto(new URL("practice/" + path, root).href);
  const panel = page.getByText("Volunteer check-in", {exact:true});
  const start = page.getByRole("button", {name:"Start check-in"});
  const stop = page.getByRole("button", {name:"Stop and delete check-in"});
  const clock = n => page.clock.setFixedTime(new Date(Date.UTC(2026,11,11+n,18)));
  await clock(0);
  await visit("");
  await page.getByLabel("Search questions").waitFor();
  assert.equal(await panel.count(), 0);
  await visit("?pilot=1");
  await start.waitFor();
  assert.equal(await read(), null);
  await start.click();
  await page.getByRole("link", {name:"Maximum Sum of Consecutive Readings",exact:true}).click();
  const editor = solutionEditor(page);
  await editor.waitFor();
  assert.equal((await read()).saved, undefined);
  await editor.fill("# private answer");
  await flag("Worked examples", "0002-peak-signal-window · Unclear wording · Worked examples");
  assert.equal((await read()).draft, "0002-peak-signal-window/python");
  await page.reload();
  await editor.waitFor();
  assert.equal((await read()).reopened, undefined);
  await clock(1);
  await page.reload();
  await editor.waitFor();
  assert.ok((await read()).reopened);
  await editor.fill("# private answer revised");
  assert.equal((await read()).action, "Edited code");
  assert.doesNotMatch(JSON.stringify(await read()), /private/);
  await visit("");
  await panel.click();
  await page.getByText(/First question opened · Coding, within 60 seconds/).waitFor();
  await stop.click();
  assert.equal(await read(), null);
  await visit("#0002-peak-signal-window/python");
  assert.match(await editor.inputValue(), /private answer revised/);

  await visit("design/?pilot=1");
  await start.click();
  await page.locator('.brief-card[href="#design-link-aliases"]').click();
  const answer = page.locator("#stage-answer");
  await answer.waitFor();
  assert.equal((await read()).saved, undefined);
  await answer.fill("Private design");
  await page.getByText("Question details", {exact:true}).click();
  await flag("Requirements", "design-link-aliases · Unclear wording · Requirements");
  await clock(2);
  await page.reload();
  assert.equal(await answer.inputValue(), "Private design");
  await answer.fill("Private revision");
  assert.equal((await read()).action, "Revised design");
  assert.doesNotMatch(JSON.stringify(await read()), /Private/);
  await visit("design/");
  await panel.click();
  await stop.click();
  await visit("design/#design-link-aliases");
  assert.equal(await answer.inputValue(), "Private revision");
  assert.equal(await read(), null);
  await page.setViewportSize({width:360, height:720});
  await page.getByRole("button", {name:"Open studio"}).click();
  await page.getByText("Flag unclear wording", {exact:true}).click();
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(); });
  await page.getByRole("button", {name:"Copy report"}).click();
  const selected = await page.getByLabel("Report to copy").evaluate(el =>
    el.value.slice(el.selectionStart, el.selectionEnd));
  assert.equal(selected, "design-link-aliases · Unclear wording · Scenario");
  assert.ok(await page.locator(".wording-report").evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.equal(await read(), null);
  await page.getByRole("button", {name:"Guided interview"}).click();
  // A failed draft write must not count as a save even when check-in storage works.
  await visit("design/?pilot=1");
  await start.click();
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("iw.design.v1.")) throw new Error("No space left");
      return set.call(this, key, value);
    };
  });
  await page.locator('.brief-card[href="#design-link-aliases"]').click();
  await answer.fill("Session only");
  assert.equal((await read()).saved, undefined);
  assert.deepEqual(errors, []);
  console.log("Opt-in, edit, same-day reload, later return, revision and deletion passed for coding and design.");
} finally {
  await browser.close();
}
