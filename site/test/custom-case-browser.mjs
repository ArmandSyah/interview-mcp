import assert from "node:assert/strict";
import { chromium } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const id = "0002-peak-signal-window";
const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
// Verify the consent and revision boundary without sending any code off the test machine.
await page.route("**/runner/index.mjs", route => route.fulfill({
  contentType: "application/javascript",
  body: `
    window.calls = [];
    export function runnerCapability() { return {mode:"microvm", requiresConsent:true}; }
    export async function runSamples({ problem, customInput, code, language, signal, allowRemote }) {
      window.calls.push([customInput, code, language, allowRemote]);
      if (!customInput) {
        if (code === "cancel") await new Promise(resolve => signal.onabort = resolve);
        return problem.cases.map(row => ({...row, passed:false, error:"New compiler error"}));
      }
      if (customInput[1] === 4) return new Promise((_, reject) => signal.onabort = () => reject(signal.reason));
      if (code.startsWith("code in ")) return [{error:"Fixture error in " + language, user_stdout:"debug", line:1}];
      return [{actual: customInput[0][0], user_stdout:"debug", line:1}];
    }
  `,
}));
await page.route("**/practice/", async route => {
  const response = await route.fetch();
  const html = (await response.text()).replace('id="online-interview" hidden', 'id="online-interview"');
  await route.fulfill({response, body:html});
});
await page.route("**/api/code-runs?status", route => route.fulfill({json:{examples:true,submissions:true}}));
await page.route("**/hosted-coach.js", route => route.fulfill({
  contentType: "application/javascript",
  body: `
    export const hostedAccount = async () => ({
      interviewEnabled:true,
      identity: async () => 'owner',
      allowance: async (owner, kind) => {
        if (owner !== 'owner' || kind !== 'runs') throw Error("Unexpected allowance");
        return 'Hosted runs remaining 4 of 7. The oldest run stops counting on Jan 2.';
      },
      request: async (endpoint, owner, payload) => {
        if (payload.action === "capabilities") return {languages:["python"], modes:["examples","submit"],
          plan:{tier:"free", runs:{remaining:4, limit:7, resetAt:"2030-01-02T02:00:00Z"}}};
        if (payload.action === "latest") return {run:{
          problemId:"0002-peak-signal-window", language:window.reportLanguage, status:"finished",
          sourceDigest:"a".repeat(64), report:{passed:1,total:3,cases:[
            {index:0,input:[[2,-1,4,3],2],expected:7,actual:3,status:"wrong_answer"},
            {index:1,input:[[-4,-2,-7],2],expected:-6,actual:-6,status:"passed"},
            {index:2,input:[[9007199254740992],1],status:"error"}
          ]}
        }};
        if (payload.action === "list") return {sessions:[]};
        if (payload.action === "create") {
          window.submission = payload;
          return {runId:"run", status:"finished", report:{passed:1,total:1,cases:[]}};
        }
        throw new Error("Unexpected action");
      },
    });
  `,
}));
const editor = solutionEditor(page);
const click = name => page.getByRole("button", {name, exact:true}).click();
const args = page.locator("#custom-arguments");
const custom = page.locator("#custom-case");
try {
  for (const language of ["python","cpp","go","java","csharp","rust","javascript","typescript"]) {
    await page.goto(base+"#"+id+"/"+language);
    await editor.waitFor();
    const code = "code in " + language + "\nsecond line";
    await editor.fill(code);
    await custom.locator("summary").first().click();
    await args.fill("[[1, 2], 1]");
    await click("Run custom input");
    const allowance = page.getByRole("dialog").getByRole("status");
    await allowance.filter({hasText:/Hosted runs remaining 4 of 7.*Jan 2/}).waitFor();
    await click("Cancel");
    assert.equal(await page.evaluate(() => window.calls.length), 0);
    await click("Run custom input");
    await click("Run in isolated VM");
    await custom.getByText("The custom run failed.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls.shift()), [[[1,2],1],code,language,true]);
    const marker = page.locator("#editor .squiggly-error");
    await marker.waitFor();
    await editor.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await editor.press("F8");
    await page.locator("#editor .zone-widget").filter({hasText:"Fixture error in " + language}).waitFor();
    await page.locator("#editor .active-line-number").filter({hasText:/^1$/}).waitFor();
    await page.keyboard.press("Escape");
    await custom.getByText("debug").waitFor();
    await click("Go to line 1");
    assert.ok(await page.locator("#editor textarea.inputarea").evaluate(el => el === document.activeElement));
    const revised = "revised " + language;
    await editor.fill(revised);
    await marker.waitFor({state:"detached"});
    assert.equal(await custom.getByText("Go to line 1").count(), 0);
    await args.fill("[[5,6],2]");
    await click("Rerun saved input");
    await allowance.filter({hasText:/Hosted runs remaining 4 of 7.*Jan 2/}).waitFor();
    assert.equal(await page.locator("dialog > form > pre").innerText(), "[[1,2],1]");
    await click("Run in isolated VM");
    await page.waitForFunction(() => window.calls.length === 1);
    await custom.getByText("Custom run complete.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls.shift()), [[[1,2],1],revised,language,true]);
    assert.equal(await args.inputValue(), "[[5,6],2]");
    assert.equal(await custom.locator(".custom-result pre").nth(1).innerText(),"1");
    assert.equal(await marker.count(), 0);

    // A failed online example can run against edited code, independently of the grade.
    await page.evaluate(lang => { window.reportLanguage = lang; }, language);
    await click("Online interview");
    const failed = page.getByRole("button", {name:"Review case 1 for rerun"});
    await failed.waitFor();
    assert.equal(await page.getByRole("button", {name:/Review case .* for rerun/}).count(), 1);
    await failed.click();
    assert.equal(await page.locator("dialog > form > pre").innerText(), "[[2,-1,4,3],2]");
    await click("Cancel");
    assert.equal(await page.evaluate(() => window.calls.length), 0, language);
    await click("Online interview");
    await failed.click();
    await click("Run in isolated VM");
    await custom.locator(".custom-result").getByText("[[2,-1,4,3],2]", {exact:true}).waitFor();
    await custom.getByText("Custom run complete.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls.shift()), [[[2,-1,4,3],2],revised,language,true]);
    assert.equal(await args.inputValue(), "[[5,6],2]");
    assert.equal(await custom.locator(".custom-result pre").nth(1).innerText(),"7");
  }
  await args.fill("[");
  await click("Run custom input");
  await custom.getByText(/valid JSON array/).waitFor();
  await args.fill("[[1,2]]");
  await click("Run custom input");
  await custom.getByText(/array with 2 arguments/).waitFor();
  await args.fill("[[1,2,3,4],4]");
  await click("Run custom input");
  await click("Run in isolated VM");
  await click("Cancel custom run");
  await custom.getByText("Custom run canceled.").waitFor();
  await custom.getByText("debug").waitFor();
  await editor.fill("new draft");
  await custom.getByText("This result belongs to an earlier draft.").waitFor();
  await page.reload();
  await custom.locator("summary").first().click();
  assert.equal(await args.inputValue(),"[[1,2,3,4],4]");
  await custom.getByText("This result belongs to an earlier draft.").waitFor();
  const {cases} = await (await page.request.get(base + "questions/" + id + ".json")).json();
  await page.evaluate(({id, cases}) => {
    const key = "interview-workbench:practice:v1:" + id + "/python";
    const draft = JSON.parse(localStorage.getItem(key));
    draft.run = {id:"saved", code:draft.code, revision:draft.revision};
    draft.report = cases.map(row => ({...row, line:1, error:"Repeated compile error", user_stdout:"saved output", actual:3, passed:false}));
    localStorage.setItem(key, JSON.stringify(draft));
  },{id, cases});
  await page.goto(base+"#"+id+"/python");
  await page.locator("#editor .squiggly-error").waitFor();
  await page.locator("#feedback [data-line]").first().click();
  assert.ok(await page.locator("#editor textarea.inputarea").evaluate(el => el === document.activeElement));
  await page.locator("#feedback").getByText("saved output", {exact:true}).first().waitFor();
  const unsent = "[[9, 8], 2]";
  await custom.locator("summary").first().click();
  await args.fill(unsent);
  await page.locator("[data-retry]").first().click();
  assert.equal(await page.locator("dialog > form > pre").innerText(), "[[2,-1,4,3],2]");
  await click("Cancel");
  assert.equal(await args.inputValue(), unsent, "Canceling a retry must preserve unsent arguments");
  await page.locator("[data-retry]").first().click();
  await click("Run in isolated VM");
  await custom.getByText("Expected").waitFor();
  assert.equal(await args.inputValue(), unsent);
  assert.equal(await custom.locator(".custom-result pre").first().innerText(),"[[2,-1,4,3],2]");
  assert.equal(await custom.locator(".custom-result pre").nth(1).innerText(),"7");
  assert.equal(await page.locator("#feedback [data-retry]").count(),3);
  await page.reload();
  await custom.locator("summary").first().click();
  assert.equal(await args.inputValue(), unsent);
  assert.equal(await custom.locator(".custom-result pre").first().innerText(),"[[2,-1,4,3],2]");
  await args.fill("[[1,2,3,4],4]");
  await click("Run custom input");
  await click("Run in isolated VM");
  await custom.getByText("Running custom input…").waitFor();
  await page.locator("[data-retry]").first().click();
  assert.equal(await args.inputValue(), "[[1,2,3,4],4]");
  assert.ok(await custom.getByRole("button", {name:"Rerun saved input"}).isDisabled());
  await click("Cancel custom run");
  await custom.getByText("Custom run canceled.").waitFor();
  await click("Submit");
  const mode = page.getByLabel("Run mode");
  assert.equal(await mode.inputValue(), "submit");
  assert.equal(await page.evaluate(() => window.submission), undefined);
  await click("Share code and run");
  await page.getByText("1 of 1 tests passed.").waitFor();
  assert.equal(await page.evaluate(() => window.submission.mode), "submit");
  assert.equal(await page.evaluate(() => window.submission.source), "revised python");
  await click("Close");
  await editor.fill("cancel");
  await click("Run examples");
  await click("Run in isolated VM");
  await page.getByRole("button", {name:"Cancel run"}).waitFor();
  await editor.fill("edited during the run");
  await click("Cancel run");
  await page.getByText(/Run canceled/).waitFor();
  assert.equal(await editor.inputValue(), "edited during the run");
  const feedback = page.locator("#feedback");
  await feedback.getByText("saved output", {exact:true}).first().waitFor();
  await editor.fill("code in broken draft");
  await click("Run examples");
  await click("Run in isolated VM");
  await feedback.getByText("New compiler error").first().waitFor();
  await args.fill("[[2],1]");
  await click("Run custom input");
  await click("Run in isolated VM");
  await custom.getByText("The custom run failed.").waitFor();
  await page.reload();
  await editor.waitFor();
  assert.equal(await editor.inputValue(), "code in broken draft");
  await feedback.getByText("Previous results").click();
  await feedback.getByText("saved output", {exact:true}).first().waitFor();
  await custom.locator("summary").first().click();
  await custom.getByText("Previous custom result").click();
  const previous = custom.locator("details").filter({hasText:"Previous custom result"});
  await previous.getByText("Code used for this run").click();
  await previous.getByText("revised python", {exact:true}).waitFor();
  assert.deepEqual(errors, []);
  console.log("Custom inputs for all eight languages, consent, cancellation, stale results, rerun, and submission passed with test adapters.");
} finally {
  await browser.close();
}
