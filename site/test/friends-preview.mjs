import { solutionEditor } from "./solution-editor.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = new URL(process.env.PILOT_URL || "http://127.0.0.1:4288/previews/friends/");
const browser = await chromium.launch();
const media = process.env.PILOT_CLIP_DIR;
if (media) await mkdir(media, {recursive: true});
const context = await browser.newContext({viewport: {width: 1024, height: 768},
  ...(media ? {recordVideo: {dir: media, size: {width: 1024,height: 768}}} : {})});
const errors = [], outside = [];
context.on("request", req => {
  const url = new URL(req.url());
  if (url.protocol.startsWith("http") && (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)))
    outside.push(url.href);
});
const coding = "0002-peak-signal-window";
let captions, started;
async function open() {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(root.href);
  captions = [];
  started = Date.now();
  return page;
}
async function caption(text) {
  if (!media) return;
  captions.push({time: Date.now() - started, text});
  await new Promise(resolve => setTimeout(resolve, 2300));
}
function timestamp(ms) { return new Date(ms).toISOString().slice(11, 23); }
async function close(page, name) {
  const end = Date.now() - started;
  const video = page.video();
  await page.close();
  if (!video) return;
  await video.saveAs(join(media, name + ".webm"));
  await video.delete();
  const cues = captions.map((c, i) => timestamp(c.time) + " --> " + timestamp(captions[i+1]?.time ?? end) + "\n" + c.text);
  await writeFile(join(media, name + ".vtt"), "WEBVTT\n\n" + cues.join("\n\n") + "\n");
}
try {
  let page = await open();
  await page.evaluate(coding => {
    localStorage.setItem("interview-workbench:practice:v1:" + coding + "/python", JSON.stringify({code:"private production draft"}));
    localStorage.setItem("iw.design.v1.design-link-aliases",JSON.stringify({notes:{requirements:"private production decision"}}));
  }, coding);
  await page.getByRole("link", {name: "Open coding question"}).click();
  const editor = solutionEditor(page);
  assert.doesNotMatch(await editor.inputValue(), /private production draft/);
  assert.deepEqual(await page.locator("#language option").evaluateAll(options => options.map(o=>o.value)), ["python","javascript","typescript"]);
  const implementation = "def peak_signal_window(signals, size):\n    sums = [sum(signals[i:i + size]) for i in range(len(signals) - size + 1)]\n    return max([0] + sums)";
  await editor.fill(implementation);
  await page.getByRole("button",{name:"Run examples",exact:true}).click();
  await page.getByText("2 of 3 examples passed", {exact:true}).waitFor({timeout:90000});
  await caption("The second worked example expects −6. This draft returns 0.");
  await page.getByRole("button",{name:"Discuss failed example"}).click();
  await page.getByLabel("Predict the largest sum you can get from exactly 2 consecutive readings.").fill("Zero can beat both negative sums. My draft can return a value outside the valid sums.");
  await page.getByRole("button",{name:"Save prediction"}).click();
  await page.getByText(/Check whether any window produced the zero in your run/).waitFor();
  await caption("Save a prediction against the failed example.");
  await editor.fill(implementation.replace("max([0] + sums)", "max(sums)"));
  await page.getByRole("button",{name:"Run examples",exact:true}).click();
  await page.getByText("3 of 3 examples passed", {exact:true}).waitFor();
  await page.getByRole("link", {name: "Longest Event Run With a Limit per Category", exact: true}).waitFor();
  await page.locator(".prediction-history summary").click();
  assert.match(await page.locator(".prediction-history").innerText(), /Rerun.*Passed.*-6/);
  await caption("The rerun returns −6. Both results and the prediction stay in the local history.");
  await page.reload();
  assert.match(await editor.inputValue(), /return max\(sums\)/);
  const wrongNamespace = await page.evaluate(id => JSON.parse(localStorage.getItem("interview-workbench:practice:v1:"+id+"/python")).code, coding);
  assert.equal(wrongNamespace,"private production draft");
  await page.getByRole("link",{name:"Library",exact:true}).click();
  await page.getByRole("link",{name:"Resume Maximum Sum of Consecutive Readings"}).waitFor();
  assert.equal(await page.locator("#topic option").count(),23);
  await page.getByLabel("Search questions").fill("1d dp");
  const ids = await page.locator(".question-name").allTextContents();
  assert.ok(ids.length);
  await page.getByLabel("Search questions").fill("one-dimensional dynamic programming");
  await page.getByLabel("Topic",{exact:true}).selectOption("1D dynamic programming");
  assert.deepEqual(await page.locator(".question-name").allTextContents(),ids);
  await close(page,"coding-prediction");

  page = await open();
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("link",{name:"Open design question"}).click();
  const answer = page.locator("#stage-answer");
  assert.equal(await answer.inputValue(), "");
  const position = await answer.boundingBox();
  assert.ok(position.y < 844, "First design answer must start in the phone viewport: "+position.y);
  await answer.fill("The owner creates a short link. On a scan, the redirect service reads its destination.");
  await caption("Record one URL-shortener decision in the guided brief.");
  await page.getByText("Question details",{exact:true}).click();
  await page.getByText("Question details",{exact:true}).click();
  await answer.fill("The redirect service caches popular destinations so a campaign spike does not overload the database.");
  await page.getByRole("button",{name:"Check answer",exact:true}).click();
  await caption("Revise the decision after considering a popular link. Check the answer and reopen it.");
  await page.reload();
  assert.match(await answer.inputValue(), /caches popular destinations/);
  await page.getByRole("link",{name:"Coding practice",exact:true}).click();
  await page.getByRole("link",{name:"Resume Design a URL Shortener"}).click();
  assert.match(await answer.inputValue(), /caches popular destinations/);
  assert.equal(await page.locator('#online-interview').isVisible(),false);
  await close(page,"design-revision");

  const sample = await context.newPage();
  await sample.goto(root.href);
  assert.equal(await sample.locator("#sample-heading").isVisible(), false);
  await sample.getByText("Read a sample interview debrief", {exact: true}).click();
  await sample.getByRole("heading", {name: "Sample interview debrief"}).waitFor();
  const bank = await (await sample.request.get(new URL("practice/questions/0002-peak-signal-window.json", root).href)).json();
  const text = await sample.locator("#sample-debrief").innerText();
  assert.ok(text.includes(bank.followups[0]));
  assert.ok(text.includes("The bank expects " + bank.examples[1].output + "."));
  assert.equal(await sample.locator("form, #checkout").count(), 0);
  await sample.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log("Verified bank routes, local Python, prediction history, mobile design, topic aliases, isolated storage, and zero external requests.");
} finally { await context.close(); await browser.close(); }
