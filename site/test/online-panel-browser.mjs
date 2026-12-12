// Exercise shared browser and Electron controls under deterministic account and network changes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const panel = await readFile(
  new URL("../../shared/online-interview/panel.mjs", import.meta.url),
  "utf8",
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://client.test/**", (route) =>
    route.fulfill(
      route.request().url().endsWith("/panel.mjs")
        ? { contentType: "application/javascript", body: panel }
        : {
            contentType: "text/html",
            body: '<!doctype html><html lang="en"></html>',
          },
    ),
  );
  await page.route("https://client.test/submission.mjs", route => route.fulfill({
    contentType: "application/javascript",
    path: new URL("../../shared/online-interview/submission.mjs", import.meta.url).pathname,
  }));
  await page.goto("https://client.test/");
  for (const stylesheet of [
    "../practice/practice.css",
    "../practice/choice.css",
    "../../shared/online-interview/panel.css",
  ]) {
    await page.addStyleTag({content: await readFile(new URL(stylesheet, import.meta.url), "utf8")});
  }
  await page.evaluate(async () => {
    const { openInterview } = await import("./panel.mjs");
    const context = {
      kind: "coding",
      questionId: "0002-peak-signal-window",
      title: "Maximum Sum of Consecutive Readings",
      code: "return 3",
      language: "python",
      rerunCase: {target: "local", start() {window.reran = true;}},
    };
    let user = "alice",
      onChange,
      languages = ["python"];
    const events = [{
      seq: 1, stage: "transfer", action: "answer", answer: "An earlier saved answer",
      feedback: {source: "authored", quote: "An earlier saved answer", observation: "A distinct observation", question: "Which case would you test?"},
    }, {
      seq: 2, stage: "transfer", action: "attachRun",
      evidence: {source: "judge-verified", caseIndex: 0, outcome: "wrong_answer", draftRevision: "ab".repeat(32)},
    }];
    const snapshot = {
      sessionId: "first",
      questionId: context.questionId,
      questionRevision: "a".repeat(64),
      revision: 1,
      stage: "intake",
      kind: "coding",
      status: "active",
      events,
      consent: { storage: true, model: false, execution: true },
    };
    window.sent = [];
    window.accountSwitch = (id) => {
      user = id;
      onChange(id);
    };
    window.language = (v) => {
      context.language = v;
    };
    window.show = () =>
      openInterview(
        {
          identity: async () => user,
          observeIdentity: (fn) => {
            onChange = fn;
            return () => {};
          },
          request: async (endpoint, owner, payload) => {
            window.sent.push({ endpoint, owner, payload });
            if (payload.action === "latest")
              return new Promise((resolve) => {
                const load = () =>
                  resolve({
                    run:
                      owner === "alice" && payload.sessionId
                        ? {
                            runId: "restored",
                            language: "python",
                            status: "finished",
                            sourceDigest: "0".repeat(64),
                            problemId: context.questionId,
                            report: {
                              passed: 0,
                              total: 1,
                              cases: [
                                {
                                  index: 0,
                                  input: [1],
                                  expected: 7,
                                  actual: 3,
                                  status: "wrong_answer",
                                },
                              ],
                            },
                          }
                        : null,
                  });
                if (owner === "alice" && payload.sessionId)
                  window.finishRestore = load;
                else load();
              });
            if (payload.action === "capabilities" && window.failPlan) throw Error("Limit check failed");
            if (payload.action === "capabilities")
              return { languages, modes: ["examples", "tests", "submit"], plan:{
                tier:"free", debrief:false, runs:{limit:100, remaining:owner === "bob" ? 100 : window.runBalance ?? 13 - window.sent.filter(r => r.payload.action === "create").length, resetAt:"2030-01-02T08:00:00Z"},
                reviews:{limit:0, remaining:0, resetAt:"2030-01-02T00:00:00Z"},
              } };
            if (payload.action === "list")
              return { sessions: owner === "alice" ? [snapshot] : [] };
            if (payload.action === "create")
              return {
                runId: "run1",
                status: "finished",
                report: { passed: 1, total: 1, cases: [] },
              };
            if (payload.action === "read") return structuredClone(snapshot);
            if (payload.action === "answer") {
              if (payload.expectedRevision === 1) {
                snapshot.revision = 2;
                snapshot.stage = "approach";
                throw new Error("Online service (409): stale_revision");
              }
              return new Promise((resolve) => {
                window.completeOld = () =>
                  resolve({
                    ...snapshot,
                    events: [
                      {
                        seq: 3,
                        stage: "approach",
                        answer: "Private answer from Alice",
                        action: "answer",
                      },
                    ],
                  });
              });
            }
            throw new Error("Unexpected command " + payload.action);
          },
        },
        () => context,
      );
    window.show();
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const storage = page.getByRole("checkbox", {name: /Store my shared answers/});
  await storage.waitFor();
  await page.locator("[data-plan]").getByText(/Hosted runs remaining 13 of 100.*oldest run stops counting/).waitFor();
  await page.getByText(/New debriefs require Pro/).waitFor();
  const target = await storage.evaluate(el => el.closest("label").getBoundingClientRect().height);
  assert.ok(target >= 48, "Account consent target height was " + target);
  assert.equal(await storage.isChecked(), false);
  await storage.focus();
  await page.keyboard.press("Space");
  assert.equal(await storage.isChecked(), true);
  await page.keyboard.press("Space");
  const startRun = page.getByRole("button", {name:"Share code and run"});
  await click("Share code and run");
  await page.getByText("1 of 1 tests passed.").waitFor();
  await page.locator("[data-plan]").getByText(/Hosted runs remaining 12 of 100/).waitFor();
  await page.getByText("Coach reviews are unavailable on this plan.").waitFor();
  await page.evaluate(() => {window.failPlan = true;});
  await click("Refresh limits");
  await page.getByText("Account limits are unavailable.").waitFor();
  assert.equal(await page.getByText(/12 of 100/).count(), 0);
  assert.ok(await startRun.isDisabled(), "A failed limits check must not leave the old run action enabled.");
  await page.getByText("1 of 1 tests passed.").waitFor();
  await page.evaluate(() => {window.failPlan = false; window.runBalance = 0;});
  await click("Refresh limits");
  const runPanel = page.locator("[data-online-run]");
  await runPanel.getByText(/Hosted runs remaining 0 of 100.*oldest run stops counting/).waitFor();
  assert.ok(await startRun.isDisabled(), "An exhausted account cannot start another run.");
  await page.evaluate(() => {delete window.runBalance;});
  await click("Refresh limits");
  assert.ok(await startRun.isEnabled());
  await runPanel.getByText(/Each run counts once.*even if you cancel it.*Hosted runs remaining 12 of 100/).waitFor();
  await page.locator("[data-plan]").getByText(/Hosted runs remaining 12 of 100/).waitFor();
  const sent = await page.evaluate(() => window.sent);
  const create = sent.find((s) => s.payload.action === "create").payload;
  assert.equal(create.consent, true);
  assert.deepEqual(
    [create.source, create.language, create.mode],
    ["return 3", "python", "examples"],
  );
  assert.equal(Object.hasOwn(create, "sessionId"), false);
  assert.match(create.draftRevision, /^[0-9a-f]{64}$/);
  assert.equal(
    sent.some((s) => s.payload.action === "start"),
    false,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Share verified result with coach" })
      .count(),
    0,
  );
  // Resume controls are available while a previous judge request completes.
  const resume = click("Resume 0002-peak-signal-window");
  await page.waitForFunction(() => typeof window.finishRestore === "function");
  await page
    .getByLabel("Your answer")
    .fill("A boundary case while the judge loads");
  assert.equal(
    await page.getByLabel("Your answer").inputValue(),
    "A boundary case while the judge loads",
  );
  await page.getByLabel("Run mode").selectOption("submit");
  await page.evaluate(() => window.finishRestore());
  await resume;
  assert.equal(await page.getByText("An earlier saved answer", {exact:true}).count(), 1);
  const result = page.locator(".online-event").filter({hasText: "Verified judge result"});
  const history = await result.innerText();
  assert.match(history, /Transfer · Shared test result/);
  assert.match(history, /Example 1 · Wrong answer/);
  const draft = result.getByText("Draft " + "ab".repeat(6), {exact: true});
  assert.equal(await draft.getAttribute("title"), "ab".repeat(32));
  assert.doesNotMatch(history, /attachRun|wrong_answer/);
  await page.getByText("A distinct observation", {exact:true}).waitFor();
  await page.getByText("Which case would you test?", {exact:true}).waitFor();
  assert.equal(await page.getByLabel("Run mode").inputValue(), "submit");
  await page.getByText(/This result is for an earlier draft/).waitFor();
  for (const text of ["Case 1 · Wrong answer", "Input [1]", "Expected 7", "Returned 3"])
    await page.getByText(text, { exact: true }).waitFor();
  const answer = page.getByLabel("Your answer");
  await answer.fill("My pending answer");
  await click("Rerun case 1 locally");
  await page.getByText(/Copy your unsent answer before/).waitFor();
  assert.equal(await answer.inputValue(), "My pending answer");
  assert.equal(await page.evaluate(() => window.reran), undefined);
  await click("Share answer");
  await page.getByText(/Another device changed this interview/).waitFor();
  assert.equal(await answer.inputValue(), "", "The intake draft must not become an approach answer.");
  await page.getByText("Approach · active · Revision 2").waitFor();
  const unsent = page.getByLabel("Unsent answer for Intake");
  assert.equal(await unsent.inputValue(), "My pending answer");
  assert.equal(await unsent.isEditable(), false);
  await click("Share answer");
  await page.getByText("Enter an answer to share.").waitFor();
  assert.equal(await page.evaluate(() => window.sent.filter(r => r.payload.action === "answer").length), 1);
  await answer.fill("An answer specifically for the approach stage");
  await click("All interviews");
  await click("Resume 0002-peak-signal-window");
  assert.equal(await answer.inputValue(), "An answer specifically for the approach stage");
  assert.equal(await unsent.inputValue(), "My pending answer");
  await click("Share answer");
  await page.waitForFunction(() => typeof window.completeOld === "function");
  await page.evaluate(() => {
    window.accountSwitch("bob");
    window.completeOld();
  });
  await page.getByText("No interviews on this page.").waitFor();
  await page.locator("[data-plan]").getByText(/Hosted runs remaining 100 of 100/).waitFor();
  assert.equal(await page.getByText(/12 of 100/).count(), 0);
  assert.equal(await page.getByText("Private answer from Alice").count(), 0);
  await click("Close");
  await page.evaluate(() => {
    window.language("rust");
    window.show();
  });
  await page
    .getByText(
      "The online judge supports python. Change the language in your editor.",
    )
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Share code and run" }).count(),
    0,
  );
  await click("Close");
  await page.evaluate(async () => {
    const { openInterview } = await import("./panel.mjs");
    window.registration = [];
    const account = {
      identity: async () => null,
      signIn: async () => {},
      signUp: async (email, password) => window.registration.push([email, password.length]),
    };
    openInterview(account, () => null);
  });
  await click("Create account");
  assert.equal(await page.getByLabel("Password").getAttribute("autocomplete"), "new-password");
  await page.getByLabel("Email", {exact:true}).fill("candidate@example.invalid");
  await page.getByLabel("Password", {exact:true}).fill("test-password-only");
  await click("Create account");
  await page.getByText(/After you confirm your address, sign in here/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.registration), [["candidate@example.invalid", 18]]);
  assert.equal(await page.getByLabel("Password").inputValue(), "");
  assert.equal(await page.getByLabel("Password").getAttribute("autocomplete"), "current-password");
  await click("Close");
  await verifyRunDiagnostics(page, click);
  await verifyExampleSharing(page, click);
  await verifyAccountContinuity(page, click);
  await verifyReviewAccess(page, click);
  await verifyMockResume(page, click);
  await verifyDesignQuestions(page, click);
  await verifyRunRecovery(page, click);
  await verifyPolling(page);
  assert.deepEqual(errors, []);
  console.log(
    "Shared online interview controls passed standalone grading, diagnostics in eight languages, capabilities, conflicting edits, account changes, mock feedback on resume, and design question visibility.",
  );
} finally {
  await browser.close();
}

async function verifyAccountContinuity(page, click) {
  // Two interviews about the same question can be at the same stage on different devices.
  await page.evaluate(async () => {
    const { openInterview } = await import("./panel.mjs");
    const interview = {
      sessionId: "first", kind: "design", questionId: "design-request-admission",
      title: "First attempt", status: "active", stage: "scope", revision: 2,
      consent: { storage: true, model: false },
      events: [{ seq: 1, action: "start", stage: "scope" }],
    };
    const other = { ...interview, sessionId: "second", title: "Second attempt" };
    let user = "alice";
    window.actions = [];
    window.advanceElsewhere = (changes) => { Object.assign(interview, changes); interview.revision++; };
    openInterview({
      identity: async () => user,
      signOut: () => new Promise(resolve => { window.completeSignOut = resolve; }),
      observeIdentity(fn) {
        window.switchOwner = (id) => { user = id; fn(id); };
      },
      async request(endpoint, owner, payload) {
        const { action, sessionId } = payload;
        window.actions.push({ owner, ...payload });
        if (action === "capabilities") return { plan: { tier: "free", debrief: false } };
        if (action === "list") return { sessions: owner === "alice" ? [interview, other] : [] };
        if (owner !== "alice") throw Error("Wrong account");
        const selected = sessionId === "first" ? interview : other;
        if (action === "read" && window.holdNextRead) {
          window.holdNextRead = false;
          return new Promise(resolve => { window.releaseRead = () => resolve(structuredClone(selected)); });
        }
        if (action === "read") return structuredClone(selected);
        if (action === "revisit") {
          window.advanceElsewhere({ stage: payload.stage });
          return structuredClone(selected);
        }
        if (action === "export") return { format: "interview-workbench.session.v1", interview: selected };
        if (action === "readDebrief") return {
          debrief: { questionId: selected.questionId, turns: [{ turn: 2, stage: "scope", answer: "Saved during Pro" }] },
        };
        throw Error("Unexpected action " + action);
      },
    }, () => null);
  });
  const answer = page.getByLabel("Your answer");
  await click("Resume First attempt");
  await answer.fill("Private scope draft");
  await click("All interviews");
  await click("Resume Second attempt");
  assert.equal(await answer.inputValue(), "", "Separate interviews must not share drafts.");
  await click("All interviews");
  await click("Resume First attempt");
  assert.equal(await answer.inputValue(), "Private scope draft");
  await page.evaluate(() => window.advanceElsewhere({ stage: "data" }));
  await click("Refresh interview");
  assert.equal(await answer.inputValue(), "", "A remote stage change must not relabel private text.");
  await answer.fill("Private data draft");
  await click("Revisit stage");
  assert.equal(await answer.inputValue(), "Private scope draft");
  await page.evaluate(() => window.advanceElsewhere({ status: "finished" }));
  await click("Refresh interview");
  assert.equal(await answer.count(), 0);
  assert.equal(await page.getByLabel("Unsent answer for Scope").inputValue(), "Private scope draft");
  assert.equal(await page.getByLabel("Unsent answer for Data").inputValue(), "Private data draft");
  await page.getByText("Free plan", { exact: true }).waitFor();
  await click("Open interview debrief");
  await page.getByText("Saved during Pro").waitFor();
  for (const [label, expected] of [
    ["Export interview", "interview-workbench.session.v1"],
    ["Export debrief", "Saved during Pro"],
  ]) {
    const downloaded = page.waitForEvent("download");
    await click(label);
    const json = await readFile(await (await downloaded).path(), "utf8");
    assert.ok(json.includes(expected));
    assert.equal(json.includes("Private"), false);
  }
  assert.equal(await page.evaluate(() => JSON.stringify(window.actions).includes("Private")), false);
  await page.evaluate(() => window.switchOwner("bob"));
  await page.getByText("No interviews on this page.").waitFor();
  assert.equal(await page.getByText("Saved during Pro").count(), 0);
  await page.evaluate(() => window.switchOwner("alice"));
  await click("Resume First attempt");
  assert.equal(await page.getByLabel(/Unsent answer/).count(), 0);
  await click("All interviews");
  await page.evaluate(() => { window.holdNextRead = true; });
  await click("Resume First attempt");
  await page.waitForFunction(() => typeof window.releaseRead === "function");
  await page.evaluate(() => {
    window.switchOwner("bob");
    window.switchOwner("alice");
  });
  await click("Resume Second attempt");
  await page.evaluate(() => window.releaseRead());
  assert.equal(await page.getByRole("heading", {name:"Second attempt"}).count(), 1,
    "The old account session must not replace the newly opened interview.");
  await click("Sign out");
  await page.waitForFunction(() => typeof window.completeSignOut === "function");
  await page.evaluate(() => window.switchOwner("bob"));
  await page.getByText("No interviews on this page.").waitFor();
  await page.evaluate(() => window.completeSignOut());
  assert.equal(await page.getByRole("button", {name:"Sign out", exact:true}).count(), 1,
    "Completing the old sign-out must not sign out the current account.");
  await click("Close");
}

async function verifyReviewAccess(page, click) {
  await page.evaluate(async () => {
    const { openInterview } = await import("./panel.mjs");
    const session = {
      sessionId: "design", kind: "design", questionId: "design-request-admission",
      title: "Rate limiter", status: "active", stage: "scope", revision: 3,
      consent: { storage: true, model: true },
      events: [{ seq: 2, stage: "scope", action: "answer", answer: "Share one counter" }],
    };
    window.remaining = 1;
    window.report = null;
    window.paidActions = [];
    openInterview({
      identity: async () => "alice",
      async request(endpoint, owner, {action}) {
        if (action === "capabilities") {
          if (window.remaining === null) throw Error("Limits unavailable");
          const pro = window.remaining >= 0;
          return { plan: {
            tier: pro ? "pro" : "free", debrief: pro,
            reviews: {limit: pro ? 1 : 0, remaining: Math.max(0, window.remaining), resetAt: "2030-01-02T00:00:00Z"},
          }};
        }
        if (action === "list") return {sessions: [session]};
        if (action === "read") return structuredClone(session);
        if (action === "finish") {
          session.status = "finished";
          return structuredClone(session);
        }
        if (action === "readDebrief") return {debrief: window.report};
        window.paidActions.push(action);
        throw Error("Unexpected action " + action);
      },
    }, () => null);
  });
  const control = name => page.getByRole("button", {name, exact: true});
  async function refresh(remaining) {
    await page.evaluate(value => { window.remaining = value; }, remaining);
    await click("Refresh limits");
    await page.getByText(remaining === null ? "Account limits are unavailable." :
      remaining < 0 ? "Free plan" : "Pro plan", {exact: true}).waitFor();
  }
  await click("Resume Rate limiter");
  const review = control("Request model review");
  assert.equal(await review.isEnabled(), true);
  await page.locator('[data-review-action="requestReview"]').getByText(
    /This request uses one coach review.*Coach reviews remaining 1 of 1.*Reviews reset/,
  ).waitFor();
  await refresh(-1);
  assert.equal(await review.isEnabled(), false, "An expired plan cannot start a model review");
  await click("Finish interview");
  await click("Open interview debrief");
  const create = control("Create debrief");
  assert.equal(await create.isEnabled(), false, "An expired plan cannot create a debrief");
  await refresh(1);
  await page.getByLabel(/Turn 2/).check();
  assert.equal(await create.isEnabled(), true);
  await page.locator('[data-review-action="createDebrief"]').getByText(
    /Creating a debrief uses one coach review.*Coach reviews remaining 1 of 1.*Reviews reset/,
  ).waitFor();
  await refresh(0);
  assert.equal(await create.isEnabled(), false, "A new debrief needs one remaining review");
  assert.equal(await page.getByLabel(/Turn 2/).isChecked(), true);
  await page.evaluate(() => {
    window.report = {
      practiceDecision: "Two regions receive requests.", turns: [
        {turn: 2, stage: "scope", answer: "Share one counter"},
        {turn: 3, stage: "scope", answer: "Send requests to the owner"},
      ],
    };
  });
  await click("Refresh interview");
  await click("Open interview debrief");
  const compare = control("Share these two answers for comparison");
  assert.equal(await compare.isEnabled(), true, "An included comparison needs no additional review");
  await page.getByText(/This uses no additional review/).waitFor();
  await refresh(-1);
  assert.equal(await compare.isEnabled(), false, "An expired plan cannot request a new comparison");
  await refresh(null);
  assert.equal(await compare.isEnabled(), false, "Missing plan data cannot enable a comparison");
  const download = page.waitForEvent("download");
  await click("Export debrief");
  const file = await (await download).path();
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), await page.evaluate(() => window.report));
  assert.deepEqual(await page.evaluate(() => window.paidActions), []);
  await click("Close");
}

async function verifyMockResume(page, click) {
  for (const [kind, questionId, stage] of [
    ["coding", "0002-peak-signal-window", "Intake"],
    ["design", "design-request-admission", "Scope"],
  ]) {
    await page.evaluate(async ({kind, questionId, stage}) => {
      const {openInterview} = await import("./panel.mjs");
      const header = {kind, questionId, stage, status: "active", consent: {storage: true, model: true, execution: false}};
      const events = [
        {seq: 1, stage, action: "start"},
        {seq: 2, stage, action: "answer", answer: "My original answer"},
        {seq: 3, stage, action: "requestReview", answerSeq: 2, state: "pending"},
        {seq: 4, stage, action: "revise", answer: "My revised answer", replacesSeq: 2},
        {seq: 5, stage, action: "reviewReady", answerSeq: 2},
        {seq: 6, stage, action: "hint", feedback: {source: "authored", observation: "Requested hint"}},
      ];
      const deferredFeedback = [
        {stage, source: "authored", evidenceSeq: 2, observation: "Original observation", question: "Which assumption matters?"},
        {stage, source: "authored", evidenceSeq: 4, observation: "Revised observation", question: "What changed?"},
        {stage, source: "model", evidenceSeq: 2, quote: "original", observation: "Model observation", question: "Which case is missing?"},
      ];
      if (kind === "coding") {
        events.push({seq: 7, stage, action: "shareRun", evidence: {source: "candidate-reported", caseIndex: 0, expected: 7, actual: 3}});
        deferredFeedback.push({stage, source: "authored", evidenceSeq: 7, observation: "Run observation", question: "Which pair did you inspect?"});
        header.stage = "debugging";
      }
      const mock = {...header, sessionId: "mock-session", mode: "mock", revision: events.length};
      const guided = {...header, sessionId: "guided-session", mode: "guided", revision: 2};
      openInterview({
        identity: async () => "candidate",
        async request(endpoint, owner, {action, sessionId}) {
          if (action === "capabilities") return {};
          if (action === "list") return {sessions: [guided, mock]};
          if (action === "read" && sessionId === guided.sessionId)
            return {...guided, events: [events[0], {...events[1], feedback: deferredFeedback[0]}]};
          if (sessionId !== mock.sessionId) throw Error("Wrong interview");
          if (action === "finish") {
            mock.status = "finished";
            events.push({seq: ++mock.revision, stage: mock.stage, action, summary: {deferredFeedback}});
          } else if (action !== "read") throw Error("Unexpected action " + action);
          return structuredClone({...mock, events});
        },
      }, () => null);
    }, {kind, questionId, stage: stage.toLowerCase()});
    const resume = mode => page.locator(".online-session").filter({hasText: mode + " · "})
      .getByRole("button", {name: "Resume " + questionId, exact: true}).click();
    await resume("Guided");
    await page.getByText("Original observation", {exact:true}).waitFor();
    await click("All interviews");
    await resume("Mock");
    const history = page.locator(".online-event");
    const notice = page.getByText(/Mock interview. You will see feedback/);
    for (const state of ["resumed", "refreshed"]) {
      if (state === "refreshed") await click("Refresh interview");
      await notice.waitFor();
      await page.getByText("Requested hint").waitFor();
      const hidden = /observation|Which assumption matters|What changed|Which case is missing|Which pair|Interview summary/i;
      assert.equal(await page.getByText(hidden).count(), 0, kind + " active mock " + state);
    }
    for (const [turn, text] of [[2, "My original answer"], [4, "My revised answer"]])
      await history.filter({hasText: text}).getByText("Turn " + turn, {exact:true}).waitFor();
    if (kind === "coding") await history.filter({hasText:"Expected 7"}).getByText("Turn 7", {exact:true}).waitFor();
    await click("Finish interview");
    for (const state of ["finished", "resumed"]) {
      if (state === "resumed") {
        await click("All interviews");
        await resume("Mock");
      }
      await page.getByText("Interview summary", {exact:true}).waitFor();
      assert.equal(await notice.count(), 0, kind + " finished mock " + state);
      const feedback = await history.locator("h5").evaluateAll(headings => headings.map(heading => {
        const next = heading.nextElementSibling;
        const observation = next.tagName === "BLOCKQUOTE" ? next.nextElementSibling : next;
        return [heading.textContent, observation.textContent];
      }));
      assert.deepEqual(feedback, [
        [stage + " · authored feedback · Turn 2", "Original observation"],
        [stage + " · authored feedback · Turn 4", "Revised observation"],
        [stage + " · model feedback · Turn 2", "Model observation"],
        ...(kind === "coding" ? [[stage + " · authored feedback · Turn 7", "Run observation"]] : []),
      ], kind + " " + state);
    }
    await click("Close");
  }
}

async function verifyDesignQuestions(page, click) {
  const designCatalog = JSON.parse(
    await readFile(new URL("../practice/design/briefs.json", import.meta.url), "utf8"),
  );
  const designCases = process.argv.includes("--all-design-questions")
    ? designCatalog
    : designCatalog.filter((question) => question.id === "design-request-admission");
  assert.ok(designCases.length, "Expected a saved design question from the published catalog");
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 700 },
  ]) {
    await page.setViewportSize(viewport);
    for (const designQuestion of designCases) {
      await page.evaluate(async (question) => {
        const { openInterview } = await import("./panel.mjs");
        const snapshot = {
          kind: "design",
          status: "active",
          sessionId: "design-session",
          questionId: question.id,
          title: question.title,
          stage: "scope",
          prompt: question.brief_md.split("\n\n")[0],
          revision: 1,
          consent: { storage: true, model: false },
          events: Array.from({ length: 12 }, (_, i) => ({
            seq: i + 1,
            action: "answer",
            stage: "scope",
            answer: question.requirements[0],
            feedback: { question: question.rubric[0].prompt },
          })),
        };
        openInterview(
          {
            identity: async () => "candidate",
            request: async (_endpoint, _owner, { action }) => {
              if (action === "list") return { sessions: [snapshot] };
              if (action === "read") return structuredClone(snapshot);
              if (action === "continue") {
                snapshot.stage = "data";
                snapshot.revision++;
                snapshot.prompt =
                  question.requirements[0] +
                  "\n\n" +
                  question.rubric.find((row) => row.key === "data").prompt;
                return structuredClone(snapshot);
              }
              if (action === "hint") {
                snapshot.events.push({
                  action: "hint",
                  stage: snapshot.stage,
                  feedback: { question: "Which counter has the current value?" },
                });
                return structuredClone(snapshot);
              }
              if (action === "finish") {
                snapshot.status = "finished";
                return structuredClone(snapshot);
              }
              throw Error("Unexpected design action " + action);
            },
          },
          () => ({ kind: "design", questionId: question.id, title: question.title }),
        );
      }, designQuestion);
      await click("Resume " + designQuestion.title);
      const next = page.getByRole("button", { name: "Next stage", exact: true });
      await next.waitFor();
      const oldPrompt = page.getByText(designQuestion.brief_md.split("\n\n")[0], { exact: true });
      assert.ok(
        await oldPrompt.evaluate((node) => document.activeElement === node),
        "Resume did not focus the active question",
      );
      await page.locator(".online-event").last().scrollIntoViewIfNeeded();
      // Return only far enough to reach the stage navigation, as after reading feedback.
      await next.evaluate((button) => {
        const dialog = button.closest("dialog");
        dialog.scrollTop +=
          button.getBoundingClientRect().top - dialog.getBoundingClientRect().top - 10;
      });
      assert.ok(
        await oldPrompt.evaluate(
          (node) =>
            node.getBoundingClientRect().bottom <
            node.closest("dialog").getBoundingClientRect().top,
        ),
      );
      await next.press("Enter");
      const prompt = page.getByText(
        designQuestion.requirements[0] +
          " " +
          designQuestion.rubric.find((row) => row.key === "data").prompt,
        { exact: true },
      );
      await prompt.waitFor();
      const visible = await prompt.evaluate((node) => {
        const question = node.getBoundingClientRect(),
          dialog = node.closest("dialog").getBoundingClientRect();
        return {
          top: question.top,
          bottom: question.bottom,
          dialogTop: dialog.top,
          dialogBottom: dialog.bottom,
          focused: document.activeElement === node,
        };
      });
      assert.ok(
        visible.top >= visible.dialogTop && visible.bottom <= visible.dialogBottom,
        `${designQuestion.id} at ${viewport.width}px: data question outside the dialog: ${JSON.stringify(visible)}`,
      );
      assert.ok(
        visible.focused,
        `${designQuestion.id} at ${viewport.width}px: data question did not receive keyboard focus`,
      );
      await click("Ask for a hint");
      await page.getByText("Which counter has the current value?", { exact: true }).waitFor();
      assert.ok(await page.locator(".online-event").last().locator("h4").evaluate((node) => {
        const heading = node.getBoundingClientRect(), dialog = node.closest("dialog").getBoundingClientRect();
        return document.activeElement === node && heading.top >= dialog.top && heading.bottom <= dialog.bottom;
      }), designQuestion.id + " did not bring the new hint into view");
      assert.equal(
        await prompt.evaluate((node) => document.activeElement === node),
        false,
        "Same-stage feedback moved focus to the question",
      );
      await click("Finish interview");
      await click("All interviews");
      await click("Resume " + designQuestion.title);
      await page.getByText("Data · finished · Revision 2", { exact: true }).waitFor();
      assert.equal(await page.getByLabel("Your answer").count(), 0);
      await click("Close");
    }
  }
}


async function verifyRunDiagnostics(page, click) {
  const {id, starters} = JSON.parse(await readFile(
    new URL("../practice/questions/0002-peak-signal-window.json", import.meta.url), "utf8",
  ));
  for (const language of ["python", "cpp", "go", "java", "csharp", "rust", "javascript", "typescript"]) {
    const code = starters[language];
    const line = code.split("\n").findIndex(s => /^\s*(pass|throw|panic|todo!)/.test(s)) + 1;
    assert.ok(line > 0, language + " starter needs a test location");
    const sourceDigest = createHash("sha256").update(code).digest("hex");
    await page.evaluate(async ({id, language, code, line, sourceDigest}) => {
      const {openInterview} = await import("./panel.mjs");
      window.revealed = [];
      const draft = {kind:"coding", questionId:id, language, code,
        rerunCase:{target:"local", start() {window.reran = true;}},
        revealLine: n => window.revealed.push(n)};
      window.changeCode = value => { draft.code = value; };
      const previous = {runId:"failed", status:"finished", problemId:id, language, sourceDigest,
        report:{passed:0, total:2, cases:[
          {index:0, input:[[2,-1,4,3],2], expected:7, actual:null, error:"The program failed.", status:"error", line},
          {index:1, input:[[-4,-2,-7],2], expected:-6, actual:9007199254740992,
           actualText:"9007199254740993", status:"wrong_answer"},
        ]}};
      const run = {...previous, runId:"canceled", status:"canceled", report:null};
      openInterview({
        identity: async () => "diagnostics",
        request: async (_, owner, {action}) => {
          if (action === "list") return {sessions:[]};
          if (action === "capabilities") return {languages:[language], modes:["submit"]};
          if (action === "latest") return {run, previous};
          throw Error("Unexpected diagnostic request " + action);
        },
      }, () => draft);
    }, {id, language, code, line, sourceDigest});
    const prior = page.locator("[data-online-run] details").filter({hasText:"Previous results"});
    await prior.locator("summary").click();
    const result = await prior.innerText();
    assert.match(result, /The program failed[.]/, language);
    assert.doesNotMatch(result, /Returned null/, language);
    assert.match(result, /Returned 9007199254740993/, language);
    if (language === "python") {
      await page.evaluate(() => window.changeCode("new draft"));
      await click("Rerun case 1 locally");
      await page.getByText(/The draft or runner changed/).waitFor();
      assert.equal(await page.evaluate(() => window.reran), undefined);
      await click("Go to line " + line);
      await page.getByText(/The draft changed/).waitFor();
      assert.deepEqual(await page.evaluate(() => window.revealed), []);
      await page.evaluate(code => window.changeCode(code), code);
    }
    await click("Go to line " + line);
    assert.deepEqual(await page.evaluate(() => window.revealed), [line], language);
  }
}

async function verifyRunRecovery(page, click) {
  await page.evaluate(async () => {
    const {openInterview} = await import("./panel.mjs");
    const context = {kind:"coding", questionId:"0002-peak-signal-window", code:"return 1", language:"rust",
      rerunCase:{target:"local", start() {throw Error("Wrong language");}}};
    const report = {passed:0,total:2,cases:[
      {index:0, input:[[2,-1,4,3],2], expected:7, error:"The program failed.", status:"error", line:2},
      {index:1, input:[[-4,-2,-7],2], expected:-6, actual:7, status:"wrong_answer"},
    ]};
    const previous = {runId:"graded", problemId:context.questionId, language:"python", attemptId:"py",
      sourceDigest:"b".repeat(64), status:"finished", report};
    const canceled = {...previous, runId:"canceled", status:"canceled", report:null};
    window.recoveryRequests = [];
    const account = {
      identity: async () => "run-recovery",
      request: async (_, owner, payload) => {
        window.recoveryRequests.push(payload);
        if (payload.action === "list") return {sessions:[]};
        if (payload.action === "capabilities") return {languages:["python","rust"], modes:["tests"],
          plan:{tier:"free", runs:{remaining:1, limit:1}}};
        if (payload.action === "latest") return {run:canceled, previous};
        if (payload.action === "create") return {runId:"new", language:"rust", status:"queued"};
        if (payload.action === "cancel") return {runId:"new", language:"rust", status:"canceled"};
        if (payload.action === "read") return {runId:"new", language:"rust", status:"queued"};
        throw Error("Unexpected action " + payload.action);
      }
    };
    openInterview(account, () => context);
  });
  await page.getByText("Run status: canceled").waitFor();
  const lookup = await page.evaluate(() => window.recoveryRequests.find(p => p.action === "latest"));
  assert.equal(lookup.language, "rust");
  // An older server can return the most recent Python report even when Rust is selected.
  const prior = page.locator("[data-online-run] details").filter({hasText:"Previous results"});
  await prior.locator("summary").click();
  assert.match(await prior.innerText(), /python.*bbbbbbbbbbbb/i);
  await prior.getByText("Returned 7").waitFor();
  await prior.getByText("Line 2 in the tested draft").waitFor();
  assert.equal(await prior.getByRole("button").count(), 0);
  await click("Share code and run");
  await page.getByText("Run status: queued").waitFor();
  const creates = await page.evaluate(() => window.recoveryRequests.filter(p => p.action === "create"));
  assert.equal(creates.length, 1);
  assert.equal(creates[0].language, "rust");
  assert.equal(creates[0].attemptId, undefined, "A Rust run cannot reuse a Python attempt.");
  await click("Cancel run");
  await page.getByText("Run status: canceled").waitFor();
  await prior.locator("summary").click();
  await prior.getByText("Expected -6").waitFor();
  await click("Close");
}

async function verifyPolling(page) {
  await page.clock.install({time:new Date("2030-01-01T00:00:00Z")});
  await page.clock.pauseAt(new Date("2030-01-01T00:01:00Z"));
  await page.evaluate(async () => {
    const {openInterview} = await import("./panel.mjs");
    const run = {runId:"active",status:"queued"};
    window.reads = [];
    window.hiddenTest = true;
    Object.defineProperty(document,"hidden",{configurable:true,get:() => window.hiddenTest});
    openInterview({
      identity:async () => "test-owner",
      request:async (_,owner,{action}) => {
        if (action === "latest") return {run};
        if (action === "list") return {sessions:[]};
        if (action === "capabilities") return {languages:["python"],modes:["examples"]};
        if (action === "read") {
          window.reads.push(Date.now());
          return window.reads.length > 6 ? {...run,status:"finished"} : run;
        }
        throw Error("Unexpected action " + action);
      },
    }, () => ({kind:"coding",questionId:"0002-peak-signal-window",language:"python",code:"pass"}));
  });
  const reads = () => page.evaluate(() => window.reads);
  const refresh = page.getByRole("button",{name:"Refresh run",exact:true});
  await refresh.waitFor();
  await page.clock.runFor(60000);
  assert.deepEqual(await reads(),[], "Hidden clients must not read job status.");
  await page.evaluate(() => {
    window.hiddenTest = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(60000);
  const times = await reads();
  assert.equal(times.length,6);
  assert.deepEqual(times.slice(1).map((t,i) => t-times[i]),[1200,2000,4000,8000,14000]);
  await page.getByText(/Select Refresh run to check/).waitFor();
  await refresh.evaluate(button => button.click());
  await page.getByText("Run status: finished",{exact:true}).waitFor();
  await page.clock.runFor(60000);
  assert.equal((await reads()).length,7,"Manual refresh must issue one read.");
  assert.equal(await page.getByText(/Select Refresh run to check/).count(),0);
}


async function verifyExampleSharing(page, click) {
  await page.evaluate(async () => {
    const {openInterview} = await import("./panel.mjs");
    const examples = [{input: "values=[1]", output: "1"}, {input: "values=[-1]", output: "-1"}];
    const evidence = {source:"candidate-reported", caseIndex:0, outcome:"execution_error", actual:"Division by zero"};
    const session = {sessionId:"test", questionId:"question", kind:"coding", stage:"intake",
      status:"active", consent:{storage:true}, publicExamples:examples, revision:1,
      events:[{seq:1, stage:"debugging", action:"shareRun", evidence}]};
    const context = {kind:"coding", questionId:"question", language:"python", code:"return 0",
      localResult: {caseIndex:1, input:examples[1].input, expected:examples[1].output, actual:"0", outcome:"wrong_answer"}};
    window.shared = [];
    window.changeExample = () => { examples[1].output = "5"; };
    window.changeDraft = () => { context.code = "return 1"; };
    openInterview({
      identity: async () => "alice",
      request: async (_, owner, payload) => {
        if (payload.action === "list") return {sessions:[session]};
        if (payload.action === "capabilities") return {languages:["python"], modes:["examples"]};
        if (payload.action === "latest") return {run:null};
        if (payload.action === "finish") session.status = "finished";
        if (payload.action === "readDebrief") return {debrief:{turns:[{turn:1, stage:"debugging", run:evidence}]}};
        if (payload.action === "shareRun") window.shared.push(payload);
        return structuredClone(session);
      },
    }, () => ({...context}));
  });
  await click("Resume question");
  const toggle = page.getByText("Share an example result", {exact:true});
  await toggle.click();
  await click("Use saved result");
  const choices = page.getByRole("combobox", {name: "Public example", exact: true});
  const output = page.getByLabel("Your output or error");
  assert.equal(await choices.inputValue(), "1");
  assert.equal(await output.inputValue(), "0");
  await choices.selectOption("0");
  assert.equal(await output.inputValue(), "", "Do not attach Example 2 output to Example 1.");
  await click("Use saved result");
  assert.deepEqual(await page.evaluate(() => window.shared), []);
  await click("Share example result");
  await page.waitForFunction(() => window.shared.length === 1);
  const [event] = await page.evaluate(() => window.shared);
  assert.deepEqual([event.caseIndex, event.outcome, event.actual], [1, "wrong_answer", "0"]);
  assert.match(event.draftRevision, /^[a-f0-9]{64}$/);
  await toggle.click();
  await click("Use saved result");
  await page.evaluate(() => window.changeDraft());
  await click("Share example result");
  await page.getByText(/The draft changed/).waitFor();
  assert.equal(await page.evaluate(() => window.shared.length), 1);
  await page.evaluate(() => window.changeExample());
  await click("Refresh interview");
  await toggle.click();
  assert.equal(await page.getByRole("button", {name:"Use saved result"}).count(), 0);
  await page.locator(".online-event").getByText("Error · Division by zero", {exact:true}).waitFor();
  await click("Finish interview");
  await click("Open interview debrief");
  const debrief = page.locator("section").filter({has:page.getByRole("heading", {name:"Interview debrief"})});
  await debrief.getByText("Error · Division by zero", {exact:true}).waitFor();
  assert.equal(await page.getByText(/^Returned .*Division by zero/).count(), 0);
  await click("Close");
}
