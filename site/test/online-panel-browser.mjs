// Exercise shared browser and Electron controls under deterministic account and network changes.
import assert from "node:assert/strict";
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
    };
    let user = "alice",
      onChange,
      languages = ["python"];
    const events = [{ seq: 1, stage: "intake", action: "start" }];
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
            if (payload.action === "capabilities")
              return { languages, modes: ["examples", "tests", "submit"] };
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
  const target = await storage.evaluate(el => el.closest("label").getBoundingClientRect().height);
  assert.ok(target >= 48, "Account consent target height was " + target);
  assert.equal(await storage.isChecked(), false);
  await storage.focus();
  await page.keyboard.press("Space");
  assert.equal(await storage.isChecked(), true);
  await page.keyboard.press("Space");
  await click("Share code and run");
  await page.getByText("1 of 1 tests passed.").waitFor();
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
  assert.equal(await page.getByLabel("Run mode").inputValue(), "submit");
  await page.getByText(/This result is for an earlier draft/).waitFor();
  await page.getByText(/Input \[1\].*Expected 7.*Returned 3/).waitFor();
  const answer = page.getByLabel("Your answer");
  await answer.fill("My pending answer");
  await click("Share answer");
  await page.getByText(/Another device changed this interview/).waitFor();
  assert.equal(await answer.inputValue(), "My pending answer");
  await page.getByText("Approach · active · Revision 2").waitFor();
  await click("Share answer");
  await page.waitForFunction(() => typeof window.completeOld === "function");
  await page.evaluate(() => {
    window.accountSwitch("bob");
    window.completeOld();
  });
  await page.getByText("No interviews on this page.").waitFor();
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
  assert.deepEqual(errors, []);
  console.log(
    "Shared online interview controls passed standalone grading, capabilities, conflicting edits, and account changes.",
  );
} finally {
  await browser.close();
}
