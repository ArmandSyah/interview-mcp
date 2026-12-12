import { catalogWithPlans } from "../../shared/question-plans.mjs";
import { exampleAccount } from "./example-fixture.mjs";
import { solutionEditor } from "./solution-editor.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = new URL(process.env.SITE_QA_URL || "http://127.0.0.1:4173/");
const browser = await chromium.launch();
const media = process.env.DEMO_CLIP_DIR;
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
const submissions = [];
await exampleAccount(context);
await context.route("**/api/examples", route => {
  const {language, questionId, code} = route.request().postDataJSON();
  submissions.push({language, questionId, code});
  return route.fulfill({json: {language, questionId, cases: [
    {actual: 7}, {actual: code.includes("return max(sums)") ? -6 : 0}, {actual: 10},
  ]}});
});
const url = path => new URL(path, root).href;
let captions, started;
async function open(path = "", profile = context) {
  const page = await profile.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(url(path));
  captions = [];
  started = Date.now();
  return page;
}
async function caption(text) {
  if (!media) return;
  captions.push({time: Date.now() - started, text});
  await new Promise(resolve => setTimeout(resolve, 30000));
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
  await page.getByRole("link", {name: "Open the question library"}).click();
  async function verifyCatalog(selector, source) {
    const catalog = await (await page.request.get(url(source))).json();
    await page.locator(selector).first().waitFor();
    const ids = await page.locator(selector).evaluateAll(links => links.map(a => a.hash.slice(1).split("/")[0]));
    assert.deepEqual(ids.sort(), catalog.map(item => item.id).sort());
    return catalog;
  }
  await page.getByRole("button", {name: "Show variants"}).click();
  await verifyCatalog(".question-name", "practice/catalog.json");
  await page.getByRole("link", {name: "Maximum Sum of Consecutive Readings", exact:true}).click();
  const editor = solutionEditor(page);
  await editor.waitFor();
  assert.deepEqual(await page.locator("#language option").evaluateAll(options => options.map(o=>o.value).sort()),
    ["cpp","csharp","go","java","javascript","python","rust","typescript"]);
  const implementation = "def peak_signal_window(signals, size):\n    sums = [sum(signals[i:i + size]) for i in range(len(signals) - size + 1)]\n    return max([0] + sums)";
  await editor.fill(implementation);
  await page.getByRole("button",{name:"Run examples",exact:true}).click();
  await page.getByRole("button",{name:"Run in isolated VM"}).click();
  await page.getByText("2 of 3 examples passed", {exact:true}).waitFor({timeout:90000});
  await caption("The second worked example expects −6. This draft returns 0.");
  await page.getByRole("button",{name:"Discuss failed example"}).click();
  await page.getByLabel("Predict the largest sum you can get from exactly 2 consecutive readings.").fill("Zero can beat both negative sums. My draft can return a value outside the valid sums.");
  await page.getByRole("button",{name:"Save prediction"}).click();
  await page.getByText(/Check whether any window produced the zero in your run/).waitFor();
  await caption("Save a prediction against the failed example.");
  await editor.fill(implementation.replace("max([0] + sums)", "max(sums)"));
  await page.getByRole("button",{name:"Run examples",exact:true}).click();
  await page.getByRole("button",{name:"Run in isolated VM"}).click();
  await page.getByText("3 of 3 examples passed", {exact:true}).waitFor();
  const related = page.locator("p").filter({hasText:/^Related question/}).getByRole("link");
  assert.match(await related.getAttribute("href"), /^#(?!0002-)\d{4}-[a-z-]+\/python$/);
  await page.locator(".prediction-history summary").click();
  assert.match(await page.locator(".prediction-history").innerText(), /Rerun.*Passed.*-6/);
  await caption("The rerun returns −6. Both results and the prediction stay in the local history.");
  await page.reload();
  assert.match(await editor.inputValue(), /return max\(sums\)/);
  assert.deepEqual(submissions, [implementation, implementation.replace("max([0] + sums)", "max(sums)")].map(
    code => ({language:"python", questionId:coding, code})));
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

  page = await open("practice/");
  await page.getByRole("link", {name:"browse system design questions"}).click();
  const designCatalog = await verifyCatalog(".brief-card", "practice/design/briefs.json");
  await page.locator('.brief-card[href="#design-recall-notices"]').click();
  const prompt = page.locator(".guide-situation");
  const recall = designCatalog.find(q => q.id === "design-recall-notices");
  await prompt.waitFor();
  assert.deepEqual(await page.locator(".guide-situation > p").allTextContents(), recall.brief_md.split("\n\n"));
  assert.equal(await prompt.locator("details p").count(), 0);
  await page.getByRole("link", {name:"System design questions", exact:true}).first().click();
  await page.setViewportSize({width:390,height:844});
  await page.locator('.brief-card[href="#design-link-aliases"]').click();
  const answer = page.locator("#stage-answer");
  assert.equal(await answer.inputValue(), "");
  const position = await answer.boundingBox();
  assert.ok(position.y < 844, "First design answer must start in the phone viewport: "+position.y);
  await answer.fill("The owner creates a short link. On a scan, the redirect service reads its destination.");
  await caption("Record one URL-shortener decision in the guided interview.");
  await page.getByText("Question details",{exact:true}).click();
  await page.getByText("Question details",{exact:true}).click();
  await answer.fill("The redirect service caches popular destinations so a campaign spike does not overload the database.");
  await page.getByRole("button",{name:"Compare answer",exact:true}).click();
  await caption("Revise the decision after considering a popular link. Check the answer and reopen it.");
  await page.reload();
  assert.match(await answer.inputValue(), /caches popular destinations/);
  await page.getByRole("link",{name:"Coding practice",exact:true}).click();
  await page.getByRole("link",{name:"Resume Design a URL Shortener"}).click();
  assert.match(await answer.inputValue(), /caches popular destinations/);
  await close(page,"design-revision");

  const sample = await context.newPage();
  await sample.goto(root.href);
  await sample.getByText("Watch the sample sessions", {exact: true}).click();
  assert.equal(await sample.locator("#sample-sessions video").count(), 2);
  for (const src of await sample.locator("#sample-sessions [src]").evaluateAll(items => items.map(item => item.src))) {
    assert.ok((await sample.request.get(src)).ok(), src);
  }
  await sample.getByRole("heading", {name: "Sample interview debrief"}).waitFor();
  const bank = await (await sample.request.get(new URL("practice/questions/0002-peak-signal-window.json", root).href)).json();
  const text = await sample.locator("#sample-debrief").innerText();
  assert.ok(text.includes(bank.followups[0]));
  assert.ok(text.includes("The expected sum is " + bank.examples[1].output + "."));
  await sample.getByRole("link", {name:"Compare two design answers"}).click();
  const comparison = sample.locator("#sample-comparison");
  const designs = await (await sample.request.get(new URL("practice/design/briefs.json", root).href)).json();
  const question = designs.find(q => q.id === "design-link-aliases");
  assert.ok(question.brief_md.includes("/summer"));
  await comparison.getByRole("heading", {name:question.title}).waitFor();
  assert.match(await comparison.innerText(), /First answer[\s\S]+an hour[\s\S]+Revised answer[\s\S]+30 seconds/);
  for (const width of [1024, 375]) {
    await sample.setViewportSize({width, height:800});
    const [first, revised] = await comparison.locator(".sample-answers p").evaluateAll(answers =>
      answers.map(answer => answer.getBoundingClientRect().toJSON()));
    assert.ok(revised.right <= width);
    assert.ok(width === 1024 ? revised.left >= first.right : revised.top >= first.bottom);
  }
  await comparison.getByRole("link").click();
  await sample.locator("#stage-answer").waitFor();
  assert.equal(sample.url(), url("practice/design/#" + question.id));
  await sample.close();

  // Use the configured site root for both the domain and the GitHub Pages project path.
  const gallery = await open("#downloads");
  for (const hash of ["#downloads", "#download"]) {
    if (hash === "#download") await gallery.locator('header a[href="#download"]').click();
    await gallery.locator(hash + ":target").waitFor({state:"attached"});
    await gallery.waitForFunction(() => {
      const box = document.querySelector("#download").getBoundingClientRect();
      return box.top < innerHeight && box.bottom > 0;
    });
  }
  await gallery.getByText("Watch the sample sessions", {exact:true}).click();
  await gallery.locator('a[href="./demos/"]').click();
  await gallery.waitForURL(url("demos/"));
  await gallery.getByRole("heading", {name:"Watch a practice session"}).waitFor();
  assert.equal(await gallery.locator("header a").evaluate(a => a.href), root.href);
  for (const [id, file, stamp, seconds, practice, ready] of [
    ["coding", "coding-example", "1:07", 67, "practice/#" + coding + "/python", "#editor .monaco-editor"],
    ["design", "design-checkpoint", "0:38", 38, "practice/design/#" + question.id, "#stage-answer"],
  ]) {
    await gallery.goto(url("demos/#" + id));
    await gallery.locator("h2#" + id + ":target").waitFor();
    const section = gallery.locator('section[aria-labelledby="' + id + '"]');
    const player = section.locator("video[controls]");
    const assets = [
      [await player.evaluate(video => video.poster), "png", "image/png"],
      [await player.locator("source").evaluate(source => source.src), "mp4", "video/mp4"],
      [await section.locator('figcaption a[href$=".gif"]').evaluate(link => link.href), "gif", "image/gif"],
    ];
    for (const [src, extension, type] of assets) {
      assert.equal(src, url("demos/" + file + "." + extension));
      const asset = await gallery.request.head(src);
      assert.ok(asset.ok(), src);
      assert.equal(asset.headers()["content-type"]?.split(";")[0], type, src);
    }
    await section.locator("summary").click();
    const step = section.getByRole("button", {name:"Pause at " + stamp, exact:true});
    await step.click();
    assert.ok(await player.evaluate(video => video.paused && document.activeElement === video), id);
    // Chromium builds without an H.264 decoder still support the walkthrough and GIF.
    if (await player.evaluate(video => video.canPlayType('video/mp4; codecs="avc1.42E01E"'))) {
      await gallery.waitForFunction(({id, seconds}) => {
        const video = document.querySelector('section[aria-labelledby="' + id + '"] video');
        return video.readyState >= 1 && !video.seeking && video.paused && Math.abs(video.currentTime - seconds) < 0.1;
      }, {id, seconds}, {timeout:5000});
    } else console.log("Skipped H.264 seek for " + id + ". This browser lacks the decoder.");
    await section.getByRole("link", {name:/^Try /}).click();
    await gallery.locator(ready).waitFor();
    assert.equal(gallery.url(), url(practice));
  }
  await gallery.close();

  // Open old invitations with both versions of the same draft in this browser.
  page = await open("previews/friends/?campaign=club");
  await page.getByRole("heading", {name:"Question library"}).waitFor();
  assert.equal(page.url(), url("practice/?campaign=club"));
  const other = "0001-category-burst-window/typescript";
  const design = "design-request-admission";
  const originals = {
    ["iw.friends.practice.v1:" + coding + "/python"]: JSON.stringify({code:"old preview code"}),
    ["iw.friends.practice.v1:" + other]: JSON.stringify({code:"// saved TypeScript", hints:1}),
    ["iw.friends.design.v1." + design]: JSON.stringify({nodes:[], edges:[], notes:{requirements:"Limit requests per account."}, hints:0}),
    ["iw.friends.design.v1." + design + ".checkpoint.abc"]: JSON.stringify({id:"abc", label:"Preview", time:1, draft:{nodes:[], edges:[], notes:{}}}),
  };
  await page.evaluate(records => {
    for (const [key, value] of Object.entries(records)) localStorage.setItem(key, value);
  }, originals);
  await page.goto(url("previews/friends/practice/"));
  await page.getByRole("button", {name:"Not now"}).click();
  await page.getByRole("heading", {name:"Question library"}).waitFor();
  const saved = key => page.evaluate(key => localStorage.getItem(key), key);
  assert.equal(await saved("interview-workbench:practice:v1:" + other), null);
  await page.getByRole("button", {name:"Preview work",exact:true}).click();
  await page.getByRole("button", {name:"Import preview work"}).click();
  await page.getByText(/Copied 3 records.*1 record differed.*opens your current work.*preview download includes the other version/).waitFor();
  const download = page.waitForEvent("download");
  await page.getByRole("link", {name:"Download preview work"}).click();
  const backup = await (await download).createReadStream();
  let data = "";
  for await (const part of backup) data += part;
  assert.deepEqual(JSON.parse(data), originals);
  await page.getByRole("button", {name:"Continue"}).click();
  for (const [key, value] of Object.entries(originals)) assert.equal(await saved(key), value);
  assert.equal(await saved("iw.design.v1." + design + ".checkpoint.abc"), originals["iw.friends.design.v1." + design + ".checkpoint.abc"]);
  await page.goto(url("previews/friends/practice/?campaign=invitation&lang=ts#" + other));
  assert.equal(await solutionEditor(page).inputValue(), "// saved TypeScript");
  assert.equal(page.url(), url("practice/?campaign=invitation&lang=ts#" + other));
  await solutionEditor(page).fill("// changed TypeScript");
  await page.close();
  page = await open("practice/");
  await page.getByRole("link", {name:/Resume Longest Event Run/}).click();
  assert.equal(await solutionEditor(page).inputValue(), "// changed TypeScript");
  await page.goto(url("previews/friends/practice/design/?campaign=guide#" + design));
  assert.equal(await page.locator("#stage-answer").inputValue(), "Limit requests per account.");
  assert.equal(page.url(), url("practice/design/?campaign=guide#" + design));
  await page.locator("#stage-answer").fill("Apply a separate rate limit to each account.");
  await page.close();
  page = await open("practice/");
  await page.locator('a[href="./design/#' + design + '"]').click();
  assert.equal(await page.locator("#stage-answer").inputValue(), "Apply a separate rate limit to each account.");
  await page.goto(url("previews/friends/practice/#" + coding + "/python"));
  assert.match(await solutionEditor(page).inputValue(), /return max\(sums\)/);
  await page.close();

  // Restore storage in a fresh context, with no in-memory editor or session state.
  const restored = await browser.newContext({storageState: await context.storageState()});
  page = await open("practice/#" + other, restored);
  assert.equal(await solutionEditor(page).inputValue(), "// changed TypeScript");
  await page.goto(url("practice/design/#" + design));
  assert.equal(await page.locator("#stage-answer").inputValue(), "Apply a separate rate limit to each account.");
  // Reclassify two previously Free questions in this tab. The owner can still export both drafts.
  await page.route("**/hosted-coach.js", route => route.fulfill({
    contentType:"application/javascript",
    body:`export const hostedAccount = async () => ({
      identity:async () => "owner",
      question:async () => { throw new Error("This question requires an active Pro plan."); },
    });`,
  }));
  for (const [kind, folder, file, id, key] of [
    ["coding", "practice/", "catalog.json", other.split("/")[0], "interview-workbench:practice:v1:" + other],
    ["design", "practice/design/", "briefs.json", design, "iw.design.v1." + design],
  ]) {
    const before = JSON.parse(await saved(key));
    assert.ok(before);
    const source = await restored.request.get(url(folder + file));
    const question = (await source.json()).find(q => q.id === id);
    const choices = {coding:{}, design:{}, [kind]:{[id]:"pro"}};
    const mixed = catalogWithPlans(choices, {coding:[], design:[], [kind]:[question]});
    await page.route(url(folder + file), route => route.fulfill({json:mixed[kind]}));
    await page.goto(url(folder));
    const card = page.locator(kind === "coding" ? ".question-name" : ".brief-card");
    assert.ok((await card.innerText()).includes(question.title + " · Pro"), id);
    await card.click();
    await page.getByText("This question requires an active Pro plan.").waitFor();
    assert.equal(await page.locator("#editor, #stage-answer").count(), 0, id);
    const download = page.waitForEvent("download");
    await page.getByRole("button", {name:"Export saved work"}).click();
    const backup = await (await download).createReadStream();
    let data = "";
    for await (const part of backup) data += part;
    assert.deepEqual(JSON.parse(data)[key], before, id);
    assert.deepEqual(JSON.parse(await saved(key)), before, id);
  }
  await restored.close();

  // A direct link must offer import before the editor saves a blank starter.
  const firstVisit = await browser.newContext({storageState: {cookies: [], origins: [
    {origin: root.origin, localStorage: [{name:"iw.friends.practice.v1:" + other,
      value: originals["iw.friends.practice.v1:" + other]}]},
  ]}});
  page = await open("previews/friends/practice/#" + other, firstVisit);
  await page.getByRole("button", {name:"Import preview work"}).click();
  await page.getByRole("button", {name:"Continue"}).click();
  assert.equal(await solutionEditor(page).inputValue(), "// saved TypeScript");
  await firstVisit.close();

  // Declining the offer must not turn an untouched starter into a conflicting save.
  const js = coding + "/javascript";
  const later = await browser.newContext({storageState: {cookies: [], origins: [
    {origin: root.origin, localStorage: [
      {name:"iw.friends.practice.v1:" + js, value:JSON.stringify({code:"// earlier JavaScript"})},
      {name:"iw.friends.practice.v1:" + other, value:originals["iw.friends.practice.v1:" + other]},
    ]},
  ]}});
  page = await open("previews/friends/practice/#" + js, later);
  await page.getByRole("button", {name:"Not now"}).click();
  await solutionEditor(page).waitFor();
  assert.equal(await page.locator("#storage").textContent(), "Your preview draft is available in the question library.");
  assert.equal(await saved("interview-workbench:practice:v1:" + js), null, "Opening a starter should not block a later import.");
  await page.goto(url("previews/friends/practice/#" + other));
  await solutionEditor(page).fill("// new TypeScript");
  assert.equal(await saved("interview-workbench:practice:v1:last"), other, "Resume should open the first edited draft after Not now.");
  await page.goto(url("practice/"));
  await page.getByRole("button", {name:"Preview work", exact:true}).click();
  await page.getByRole("button", {name:"Import preview work"}).click();
  await page.getByText(/Copied 1 record.*1 record differed/).waitFor();
  await page.getByRole("button", {name:"Continue"}).click();
  assert.equal(await saved("iw.friends.practice.v1:" + other), originals["iw.friends.practice.v1:" + other]);
  assert.equal(JSON.parse(await saved("interview-workbench:practice:v1:" + other)).code, "// new TypeScript");
  const query = "?source=web%2Bapp&tag=a%26b&tag=%23%2F&label=two+words";
  await page.goto(url("previews/friends/" + query + "#%30002-peak-signal-window%2F%6Aavascript"));
  await page.waitForURL(url("practice/" + query + "#" + js));
  assert.equal(await page.locator("#language").inputValue(), "javascript");
  assert.equal(await solutionEditor(page).inputValue(), "// earlier JavaScript");
  await page.goto(url("previews/friends/practice/design/" + query + "#design%2Drequest%2Dadmission"));
  await page.waitForURL(url("practice/design/" + query + "#" + design));
  await page.locator("#stage-answer").waitFor();
  await page.goto(url("previews/friends/practice/" + query + "#%E0%A4"));
  await page.getByRole("heading", {name:"Question library"}).waitFor();
  assert.equal(page.url(), url("practice/" + query + "#%E0%A4"));
  await later.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(outside, []);
  console.log("Verified both catalogs, mocked example runs, predictions, demo gallery, download anchors, old links, draft conflicts, imports and resume.");
} finally { await context.close(); await browser.close(); }
