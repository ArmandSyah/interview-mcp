// Use the built app, SDK, runner, and submission guard. Only network responses are simulated.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import { chromium } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const root = new URL((process.env.SITE_QA_URL || "http://127.0.0.1:4173").replace(/\/?$/, "/"));
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(root.hostname), "Use a local build.");
const project = "https://qa.supabase.co";
const user = {
  id: "11111111-1111-4111-8111-111111111111", role: "authenticated", is_anonymous: false,
  email: "candidate@example.invalid", email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: {}, user_metadata: {},
};
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = [
  encode({alg: "HS256", typ: "JWT"}),
  encode({sub: user.id, role: user.role, exp: Math.floor(Date.now()/1000) + 3600}),
  "ZmFrZQ",
].join(".");
const questionId = "0002-peak-signal-window";
const code = "def peak_signal_window(signals, size):\n    return sum(signals)  # keep my draft";
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
try {
  const context = await browser.newContext({serviceWorkers: "block"});
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const queued = [];
  const interviews = new Map();
  let gateway = true;
  const requests = [], retries = [], errors = [], modules = new Set();
  let status = 200, denial = "admission_denied", signIns = 0, examples = true, latest = null;
  page.on("pageerror", error => errors.push(error.stack));
  const respond = async route => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (body, status = 200) =>
      route.fulfill({status, json: body, headers: {"Access-Control-Allow-Origin": "*"}});
    if (url.origin === root.origin) {
      if (url.pathname.endsWith("/coach-config.json"))
        return json({project, publicKey: "sb_publishable_qa", interviewEnabled: true});
      if (url.href === new URL("api/code-runs?status", root).href) {
        assert.equal(request.method(), "GET");
        assert.equal(request.postData(), null);
        assert.equal(request.headers().authorization, undefined);
        return gateway ? json({examples, submissions:true}) : json({error:"gateway_unavailable"},503);
      }
      if (url.href === new URL("api/code-runs", root).href) {
        queued.push({authorization:request.headers().authorization, apiKey:request.headers().apikey, body:request.postDataJSON()});
        return route.fulfill({status:429, headers:{"Retry-After":"27"},json:{error:"network_limit"}});
      }
      if (url.href === new URL("api/examples", root).href) {
        retries.push({id:request.headers()["idempotency-key"], retry:request.headers()["x-example-retry"]});
        requests.push({
          method: request.method(), authorization: request.headers().authorization,
          body: request.postDataJSON(),
        });
        if (status !== 200) return json({error: denial}, status);
        if (request.postDataJSON().customInput) return json({questionId, language:"python", cases:[{actual:8}]});
        return json({questionId, language:"python", cases:[{actual:8},{actual:-13},{actual:10}]});
      }
      if (request.method() === "GET") {
        modules.add(url.pathname);
        return route.continue();
      }
    }
    if (url.origin === project) {
      if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
        signIns++;
        return json({user, access_token:token, refresh_token:"local-test", expires_in:3600, token_type:"bearer"});
      }
      if (url.pathname === "/auth/v1/user") return json(user);
      if (url.pathname === "/auth/v1/logout") return route.fulfill({status:204});
      if (url.pathname.startsWith("/functions/v1/")) {
        const payload = request.postDataJSON();
        if (request.headers().authorization !== "Bearer " + token || "source" in payload)
          errors.push("Opening the account panel must use the signed-in session without sharing code.");
        if (url.pathname.endsWith("/interview-session")) {
          if (payload.action === "list") return json({sessions:[...interviews.values()]});
          if (payload.action === "start") {
            assert.deepEqual(payload.consent,{storage:true,model:false,execution:false});
            const session = {sessionId:payload.kind, kind:payload.kind, questionId:payload.questionId,
              status:"active", stage:payload.kind === "coding" ? "intake" : "scope",
              revision:1, events:[], consent:payload.consent};
            interviews.set(session.sessionId, session);
            return json(session);
          }
          const session = interviews.get(payload.sessionId);
          if (session && payload.action === "read") return json(session);
          if (session && payload.action === "answer") {
            assert.equal(payload.expectedRevision,session.revision);
            session.events.push({action:"answer",seq:session.revision++,stage:session.stage,answer:payload.answer});
            return json(session);
          }
        }
        // After the first save, also simulate a missing Supabase code-runs function.
        if (!gateway && interviews.size && url.pathname.endsWith("/code-runs"))
          return json({error:"not_found"},404);
        if (url.pathname.endsWith("/code-runs") && payload.action === "latest") return json({run:latest});
        if (url.pathname.endsWith("/code-runs") && payload.action === "capabilities")
          return json({languages:["python"], modes:["examples","tests","submit"],
            plan:{runs:{remaining:4, limit:7, resetAt:"2030-01-02T02:00:00Z"}}});
      }
    }
    errors.push("Unexpected request " + request.method() + " " + url.origin + url.pathname);
    await route.abort();
  };
  await context.route("**/*", respond);

  await page.clock.install();
  await page.goto(new URL("practice/#" + questionId + "/python", root).href);
  const editor = solutionEditor(page);
  await editor.fill(code);
  const button = name => page.getByRole("button", {name, exact:true});
  async function runExamples() {
    await button("Run examples").click();
    await page.getByRole("dialog").getByText(/Hosted runs remaining 4 of 7.*oldest run stops counting/).waitFor();
    await button("Run in isolated VM").click();
  }
  const signInError = page.getByText("Sign in from Online interview to run code.", {exact:true});
  await button("Sign in to run").waitFor();
  assert.doesNotMatch(await page.locator("#feedback").innerText(), /Run the/);
  for (const id of ["#run", "#custom-case form button", "#submit-code"])
    assert.equal(await page.locator(id).isEnabled(), false, id);
  assert.equal(requests.length, 0, "A signed-out run must not transmit the draft.");
  assert.equal(await editor.inputValue(), code);

  await button("Sign in to run").click();
  const account = page.getByRole("dialog", {name:"Online interview"});
  await account.getByLabel("Email").fill(user.email);
  await account.getByLabel("Password").fill("local-test-password");
  await account.getByRole("button", {name:"Sign in", exact:true}).click();
  await account.getByRole("button", {name:"Sign out"}).waitFor();
  await account.getByRole("button", {name:"Close"}).click();
  await page.getByText(/Python · Hosted examples/).waitFor();
  assert.match(await page.locator("#feedback").innerText(), /Run the 3 worked examples/);
  assert.doesNotMatch(await page.locator("#feedback").innerText(), /Sign in/);
  examples = false;
  await page.reload();
  await page.getByText(/Direct examples are unavailable/).waitFor();
  assert.doesNotMatch(await page.locator("#feedback").innerText(), /Sign in|Run the/);
  for (const id of ["#run", "#custom-case form button"])
    assert.equal(await page.locator(id).isEnabled(), false, id);
  assert.equal(await button("Submit").isEnabled(), true);
  assert.equal(await editor.inputValue(), code);
  examples = true;
  await button("Check again").click();
  await page.getByText(/Python · Hosted examples/).waitFor();
  assert.equal(signIns, 1);
  assert.equal(requests.length, 0);

  const expected = {method:"POST", authorization:"Bearer " + token, body:{language:"python",questionId,code}};
  // Keep the five-second guard independent of browser and runner speed.
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 60_000)));
  await runExamples();
  await page.getByText("1 of 3 examples passed", {exact:true}).waitFor();
  assert.deepEqual(requests, [expected]);
  await runExamples();
  await page.getByText("Wait 5 seconds before another run.", {exact:true}).waitFor();
  assert.equal(requests.length, 1, "The client must suppress a repeat before sending code.");
  assert.equal(await editor.inputValue(), code);

  await page.clock.fastForward(4999);
  await runExamples();
  await page.getByText("Wait 1 second before another run.", {exact:true}).waitFor();
  assert.equal(requests.length, 1, "A repeat must still be blocked at 4,999 ms.");

  await page.clock.fastForward(1);
  status = 401;
  await runExamples();
  await signInError.waitFor();
  await page.clock.resume();
  assert.deepEqual(requests, [expected, expected]);
  assert.equal(await editor.inputValue(), code);
  await page.reload();
  await editor.waitFor();
  await page.locator("#editor .view-lines").getByText(/keep\s+my\s+draft/).waitFor();
  assert.equal(await editor.inputValue(), code);
  status = 403;
  await runExamples();
  await page.getByText("Use a confirmed account to run code.", {exact:true}).waitFor();
  assert.deepEqual(requests, [expected, expected, expected]);
  assert.equal(await editor.inputValue(), code);
  const wait = await page.evaluate(async ({project, userId, code}) => {
    const {createHostedSession} = await import("./hosted-session.js");
    const session = createHostedSession({project,publicKey:"sb_publishable_qa",interviewEnabled:true});
    try {
      await session.request("code-runs", userId, {action:"create",source:code}, new AbortController().signal);
    } catch (error) {
      return error.message;
    }
  }, {project, userId:user.id, code});
  assert.match(wait,/27 seconds/);
  assert.deepEqual(queued,[{authorization:"Bearer "+token,apiKey:undefined,body:{action:"create",source:code}}]);
  assert.equal(await editor.inputValue(),code);
  assert.equal(new Set(retries.map(item => item.id)).size, 3);
  for (const {id, retry} of retries) {
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal(retry, undefined);
  }
  await page.reload();
  await editor.waitFor();
  status = 503;
  await runExamples();
  await page.getByText(/isolated runner is unavailable/).waitFor();
  await page.reload();
  await editor.waitFor();
  status = 200;
  await Promise.all([
    page.waitForResponse(new URL("api/examples", root).href),
    runExamples(),
  ]);
  await page.getByText("1 of 3 examples passed", {exact:true}).waitFor();
  assert.deepEqual(requests.slice(3), [expected, expected]);
  assert.deepEqual(retries[4], {id:retries[3].id, retry:"1"});

  // Access can expire while the same signed-in user has this question open.
  const custom = page.locator("#custom-case");
  await custom.locator("summary").first().click();
  async function runCustom() {
    await page.clock.fastForward(5000);
    await button("Run custom input").click();
    await button("Run in isolated VM").click();
  }
  await runCustom();
  await custom.getByText("Custom run complete.").waitFor();
  const stored = () => page.evaluate(id => localStorage.getItem("interview-workbench:practice:v1:" + id + "/python"), questionId);
  const saved = await stored();
  assert.equal(JSON.parse(saved).customRun.output, "8");
  status = 403;
  denial = "question_access_required";
  const advice = /examples or custom input.*Pro plan.*Free question/;
  await page.clock.fastForward(5000);
  await runExamples();
  await page.locator("#feedback").getByRole("alert").filter({hasText:advice}).waitFor();
  await runCustom();
  await custom.getByRole("status").filter({hasText:advice}).waitFor();
  await page.getByText("1 of 3 examples passed", {exact:true}).waitFor();
  await custom.locator(".custom-result").getByText("8", {exact:true}).waitFor();
  assert.equal(await stored(), saved);
  assert.equal(await editor.inputValue(), code);
  assert.equal(signIns, 1);
  assert.equal(await button("Run examples").isEnabled(), true);

  for (const file of ["hosted-coach.js", "hosted-session.js", "runner/index.mjs", "submission.mjs"])
    assert.ok(modules.has(new URL("practice/" + file, root).pathname), "Missing built module " + file);
  // A new context reopens the saved draft with the browser's real performance API.
  // Monaco measures input latency with performance entries that the fake clock lacks.
  const restored = await browser.newContext({storageState: await context.storageState(), serviceWorkers: "block"});
  await context.close();
  await restored.route("**/*", respond);
  const reopened = await restored.newPage();
  reopened.setDefaultTimeout(10000);
  reopened.on("pageerror", error => errors.push(error.stack));
  await reopened.goto(new URL("practice/#" + questionId + "/python", root).href);
  const restoredEditor = solutionEditor(reopened);
  assert.equal(await restoredEditor.inputValue(), code);
  const submit = reopened.getByRole("button", {name:"Submit", exact:true});
  const results = reopened.getByRole("dialog", {name:"Online interview"});
  latest = {
    runId:"saved", problemId:questionId, language:"python", status:"finished",
    sourceDigest:createHash("sha256").update(code).digest("hex"),
    report:{passed:0, total:3, cases:[2, 0, 99].map((line,index) => ({
      index, status:"error", input:[[2, -1, 4, 3],2], expected:7, actual:null,
      error:"The program failed.", line,
    }))},
  };
  await submit.click();
  await results.getByText("The program failed.", {exact:true}).first().waitFor();
  await results.getByRole("button",{name:"Go to line 2",exact:true}).waitFor();
  assert.equal(await results.getByRole("button", {name:/Go to line/}).count(), 1);
  assert.equal(await results.getByText("Returned null").count(), 0);
  await results.getByRole("button",{name:"Go to line 2",exact:true}).click();
  await results.waitFor({state:"hidden"});
  await reopened.keyboard.type("#");
  assert.equal(await restoredEditor.inputValue(),code.replace("\n","\n#"));
  await submit.click();
  await results.getByText(/earlier draft/).waitFor();
  assert.equal(await results.getByRole("button", {name:/Go to line/}).count(), 0);
  await results.getByRole("button", {name:"Close"}).click();
  await restoredEditor.fill(code);
  latest.language = "rust";
  await submit.click();
  await results.getByText(/earlier draft/).waitFor();
  assert.equal(await results.getByRole("button", {name:/Go to line/}).count(), 0);
  assert.equal(queued.length, 1, "Viewing a saved error must not resubmit code");
  // Supabase can report available languages even when Pages has no submission gateway.
  gateway = false;
  latest = null;
  const review = await browser.newContext({serviceWorkers:"block"});
  await review.route("**/*", respond);
  const client = await review.newPage();
  client.setDefaultTimeout(10000);
  client.on("pageerror", error => errors.push(error.stack));
  const dialog = client.getByRole("dialog", {name:"Online interview"});
  const click = name => dialog.getByRole("button", {name,exact:true}).click();
  const open = () => client.locator("#online-interview").click();
  const runCount = requests.length;
  for (const [id, path, answer] of [
    [questionId, "practice/#" + questionId + "/python", "Compare sums of consecutive windows."],
    ["design-request-admission", "practice/design/#design-request-admission", "Limit requests per account."],
  ]) {
    const coding = id === questionId;
    await client.goto(new URL(path,root).href);
    if (coding) {
      await solutionEditor(client).fill(code);
      await client.getByText(/Online runs are unavailable/).waitFor();
      for (const selector of ["#run", "#submit-code", "#custom-case form button"])
        assert.ok(await client.locator(selector).isDisabled(), selector);
    } else await client.locator("#stage-answer").fill(answer);
    await open();
    if (coding) {
      await dialog.getByLabel("Email").fill(user.email);
      await dialog.getByLabel("Password").fill("local-test-password");
      await click("Sign in");
    }
    await dialog.locator("[data-plan]").waitFor();
    if (coding) await dialog.getByText(/Online grading is unavailable/).waitFor();
    else await dialog.getByText("Account limits are unavailable.").waitFor();
    assert.equal(await dialog.getByLabel("Allow code execution").count(),0);
    assert.equal(await dialog.getByLabel("Run mode").count(),0);
    assert.equal(await dialog.getByText("Share code and run").count(),0);
    await dialog.getByLabel(/Store my shared answers/).check();
    await click("Start online interview");
    if (coding) await dialog.getByLabel("Your answer").fill(answer);
    else await click("Use current stage notes");
    await click("Share answer");
    await dialog.getByText(answer,{exact:true}).waitFor();
    await click("Close");
    await client.reload();
    if (coding) {
      await solutionEditor(client).waitFor();
      assert.equal(await solutionEditor(client).inputValue(),code);
    } else assert.equal(await client.locator("#stage-answer").inputValue(),answer);
    await open();
    await click("Resume " + id);
    await dialog.getByText(answer,{exact:true}).waitFor();
    assert.equal(await dialog.getByLabel("Allow code execution").count(),0);
    assert.equal(await dialog.getByText(/Enable code execution|Share code and run/).count(),0);
    await click("Close");
  }
  // The design workspace can also reopen a saved coding interview.
  await open();
  await click("Resume " + questionId);
  await dialog.getByText("Compare sums of consecutive windows.",{exact:true}).waitFor();
  assert.equal(await dialog.getByLabel("Allow code execution").count(),0);
  assert.equal(await dialog.getByText(/Enable code execution|Share code and run/).count(),0);
  await click("Close");
  assert.equal(signIns, 2);
  assert.equal(requests.length,runCount);
  assert.equal(queued.length,1);
  console.log("With the gateway offline, sign-in, local drafts and saved interview answers passed for coding and system design.");
  assert.deepEqual(errors, []);
  console.log("Signed-out denial, SDK sign-in, bearer token, repeat guard, 401/403, retry across reload, and saved work after question access expires passed.");
} finally {
  await browser.close();
}
