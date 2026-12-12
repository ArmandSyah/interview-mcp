import { solutionEditor } from "./solution-editor.mjs";
// Exercise the shipping SDK and browser client. Intercept every external request.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
const project = "https://coachqa.supabase.co";
const publicKey = "sb_publishable_test";
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "coach@example.invalid",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const encode = (data) =>
  Buffer.from(JSON.stringify(data)).toString("base64url");
const tokenFor = (id) =>
  encode({ alg: "HS256", typ: "JWT" }) +
  "." +
  encode({
    sub: id,
    aud: "authenticated",
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  }) +
  ".test";
const session = {
  access_token: tokenFor(user.id),
  refresh_token: "test-refresh",
  token_type: "bearer",
  expires_in: 3600,
  user,
};
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
page.setDefaultTimeout(8000);
const payloads = [],
  errors = [],
  unexpected = [];
let response = { status: 403, data: { error: "subscription_required" } };
let configuration = { project, publicKey };
const reply = (route, status, data) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(data),
    headers: { "Access-Control-Allow-Origin": new URL(base).origin },
  });
page.on("pageerror", (error) => errors.push(error.message));
await context.route("**/*", async (route) => {
  const request = route.request(),
    url = new URL(request.url());
  if (url.origin === new URL(base).origin) {
    if (url.pathname.endsWith("/coach-config.json"))
      return reply(route, 200, configuration);
    if (url.pathname.endsWith("/api/code-runs") && url.search === "?status")
      return reply(route, 200, { examples: true, submissions: false });
    if (url.pathname.endsWith("/api/examples")) {
      assert.equal(request.headers().authorization, "Bearer " + session.access_token);
      const { questionId, language } = request.postDataJSON();
      assert.equal(questionId, "0002-peak-signal-window");
      assert.equal(language, "javascript");
      return reply(route, 200, {
        questionId, language,
        cases: [{ actual: 7 }, { actual: 0, user_stdout: "private debug output" }, { actual: 10 }],
      });
    }
    return route.continue();
  }
  if (url.origin === project) {
    if (
      url.pathname === "/auth/v1/token" &&
      url.searchParams.get("grant_type") === "password"
    ) {
      assert.deepEqual(request.postDataJSON().email, user.email);
      return reply(route, 200, session);
    }
    if (url.pathname === "/auth/v1/logout") return reply(route, 200, {});
    if (url.pathname === "/functions/v1/code-runs") {
      assert.equal(request.headers().authorization, "Bearer " + session.access_token);
      assert.deepEqual(request.postDataJSON(), { action: "capabilities" });
      return reply(route, 200, { plan: { reviews: {
        remaining: Math.max(0, 8 - payloads.length), limit: 12, resetAt: "2030-01-02T00:00:00Z",
      } } });
    }
    if (url.pathname === "/functions/v1/coach" && request.method() === "POST") {
      assert.equal(request.headers().authorization, "Bearer " + session.access_token);
      assert.equal(request.headers().apikey, publicKey);
      assert.equal(request.headers().referer, undefined);
      payloads.push(request.postDataJSON());
      if (response.wait) await response.wait;
      return reply(route, response.status, response.data);
    }
  }
  unexpected.push(url.origin + url.pathname);
  return route.abort();
});
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const question = page.getByLabel("Your question");
const pendingQuestion = "What happens to this pending follow-up?";
const privateDraft = "# only share this when requested";
const signIn = async () => {
  await page.getByText("Sign in for hosted coaching", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password-only");
  await click("Sign in");
  await page
    .getByText(/When you ask, the hosted coach checks your subscription/)
    .waitFor();
};
const ask = async (text) => {
  await question.fill(text);
  await click("Ask coach");
};
const waitForRequest = async () => {
  const started = page.waitForRequest(project + "/functions/v1/coach");
  await ask(pendingQuestion);
  await started;
};
try {
  await page.goto(base);
  await page.getByRole("link", { name: "Merge Nearby Delivery Holds" }).click();
  await solutionEditor(page).fill(privateDraft);
  await click("Practice coach");
  await signIn();
  await page.getByText(/Coach reviews remaining 8 of 12.*Reviews reset/).waitFor();
  assert.equal(payloads.length, 0);
  await ask("What should I check first?");
  await page
    .getByText(/Your account needs an active coaching subscription/)
    .waitFor();
  assert.equal(await question.inputValue(), "What should I check first?");
  assert(!Object.hasOwn(payloads[0], "draft"));
  assert.match(payloads[0].turnId, /^[a-f0-9]{64}$/);
  response = { status: 200, data: { reply: "Which intervals overlap?" } };
  await click("Ask coach");
  await page.getByText("Which intervals overlap?", { exact: true }).waitFor();
  await page.getByText(/Coach reviews remaining 6 of 12/).waitFor();
  await page.getByText("Coaching account", { exact: true }).click();
  await page.getByLabel("Include my code draft").check();
  await ask("Can you explain this code?");
  await page.getByText("Can you explain this code?", { exact: true }).waitFor();
  assert.equal(payloads[0].turnId, payloads[1].turnId);
  assert.notEqual(payloads[2].turnId, payloads[1].turnId);
  assert.equal(payloads[2].draft, privateDraft);
  assert.deepEqual(
    payloads[2].messages.map((turn) => turn.role),
    ["user", "assistant", "user"],
  );
  assert.equal(payloads[2].messages[1].content, "Which intervals overlap?");

  let release;
  response = {
    status: 200,
    data: { reply: "STALE_REPLY" },
    wait: new Promise((resolve) => {
      release = resolve;
    }),
  };
  await waitForRequest();
  await page.getByText("Coaching account", { exact: true }).click();
  await click("Sign out");
  await page
    .getByText("Sign in for hosted coaching", { exact: true })
    .waitFor();
  release();
  await signIn();
  assert.equal(await question.inputValue(), pendingQuestion);
  assert.equal(await page.getByText("STALE_REPLY", { exact: true }).count(), 0);

  response.wait = new Promise((resolve) => {
    release = resolve;
  });
  await waitForRequest();
  await page.getByLabel("Language", { exact: true }).selectOption("javascript");
  await page.waitForURL("**/*javascript");
  await page.getByLabel("Language", { exact: true }).selectOption("python");
  await page.waitForURL("**/*python");
  await click("Practice coach");
  release();
  await question.waitFor();
  assert.equal(await question.inputValue(), pendingQuestion);
  assert.equal(await page.getByText("STALE_REPLY", { exact: true }).count(), 0);
  assert.equal(payloads.length, 5);
  assert(!Object.hasOwn(payloads[4], "draft"));
  assert.equal(payloads[3].turnId, payloads[4].turnId);

  // Recover an interrupted request across a page reload and a delayed receipt.
  await page.reload();
  await click("Practice coach");
  response = { status: 409, data: { error: "turn_in_progress" } };
  await click("Ask coach");
  await page.getByText(/The coach is still working/).waitFor();
  assert.deepEqual(payloads[5], payloads[4]);
  response = { status: 503, data: { error: "coach_unavailable" } };
  await click("Ask coach");
  await page.getByText(/Hosted coaching is unavailable/).waitFor();
  assert.deepEqual(payloads[6], payloads[4]);
  response = { status: 200, data: { reply: "Recovered reply." } };
  await click("Ask coach");
  await page.getByText("Recovered reply.", { exact: true }).waitFor();
  assert.deepEqual(payloads[7], payloads[4]);
  assert.equal(await page.getByText(pendingQuestion, { exact: true }).count(), 1);

  response = { status: 502, data: { error: "provider_unavailable" } };
  await ask("A fresh question");
  await page.getByText(/Asking again will use a new coaching request/).waitFor();
  response = { status: 409, data: { error: "turn_in_progress" } };
  await click("Ask coach");
  await page.getByText(/The coach is still working/).waitFor();
  assert.notEqual(payloads[8].turnId, payloads[9].turnId);
  response = { status: 503, data: { error: "coach_unavailable" } };
  await ask("A changed question");
  await page.getByText(/Hosted coaching is unavailable/).waitFor();
  assert.notEqual(payloads[9].turnId, payloads[10].turnId);
  await page.getByText("Coaching account", { exact: true }).click();
  await click("Sign out");
  session.user = { ...user, id: "22222222-2222-4222-8222-222222222222" };
  session.access_token = tokenFor(session.user.id);
  await signIn();
  assert.equal(await question.inputValue(), "");
  assert.equal(await page.getByText("Recovered reply.", { exact: true }).count(), 0);
  await ask("A changed question");
  await page.getByText(/Hosted coaching is unavailable/).waitFor();
  assert.notEqual(payloads[10].turnId, payloads[11].turnId);
  assert.deepEqual(payloads[11].messages, [{ role: "user", content: "A changed question" }]);

  for (const payload of payloads) {
    assert.equal(payload.language, "python");
    assert(!Object.hasOwn(payload, "example"));
  }

  // Before language and example sharing, a pending turn used this exact JSON fingerprint.
  const { question: prompt, messages, turnId } = payloads[11];
  const legacy = { question: prompt, messages };
  const fingerprint = createHash("sha256").update(JSON.stringify(legacy)).digest("hex");
  await page.evaluate(({ owner, turnId, fingerprint }) => {
    const key = "interview-workbench:practice:v1:0015-delivery-hold-clusters/python";
    const saved = JSON.parse(localStorage.getItem(key));
    saved.pendingChats = [{ owner, turnId, fingerprint }];
    localStorage.setItem(key, JSON.stringify(saved));
  }, { owner: session.user.id, turnId, fingerprint });
  configuration.interviewEnabled = true;
  await page.reload();
  await click("Practice coach");
  response = { status: 200, data: { reply: "Recovered the earlier turn." } };
  await click("Ask coach");
  await page.getByText(response.data.reply, { exact: true }).waitFor();
  assert.deepEqual(payloads.at(-1), { ...legacy, turnId });

  // Run a real editor draft against simulated public examples. Only example 2 fails.
  await page.goto(base + "#0002-peak-signal-window/javascript");
  await page.getByRole("heading", { name: "Maximum Sum of Consecutive Readings" }).waitFor();
  const editor = solutionEditor(page);
  const draft = `function peak_signal_window(signals, size) {
    let best = 0;
    for (let i = size; i <= signals.length; i++)
        best = Math.max(best, signals.slice(i - size, i).reduce((a, b) => a + b));
    return best;
}`;
  await editor.fill(draft);
  await click("Run examples");
  await click("Run in isolated VM");
  await page.getByText("2 of 3 examples passed", { exact: true }).waitFor();
  await click("Practice coach");
  const include = page.getByRole("checkbox", { name: /^Include example 2\b/ });
  const shareDraft = page.getByLabel("Include my code draft");
  const preview = page.locator(".coach-sharing dl");
  const send = async (text, language = "javascript") => {
    await ask(text);
    await page.locator(".transcript").getByText(text, { exact: true }).waitFor();
    const payload = payloads.at(-1);
    assert.equal(payload.language, language);
    assert(!JSON.stringify(payload).includes("private debug output"));
    return payload;
  };
  response = { status: 200, data: { reply: "Which initial value do you use?" } };
  assert.equal(await include.isChecked(), false);
  assert.equal(await shareDraft.isChecked(), false);
  assert.equal(await preview.isVisible(), false);
  const neither = await send("How should I start?");
  assert(!Object.hasOwn(neither, "example"));
  assert(!Object.hasOwn(neither, "draft"));

  await include.check();
  await preview.waitFor();
  assert.deepEqual(await preview.locator("dd").allTextContents(), ["signals=[-4, -2, -7], size=2", "-6", "0"]);
  const exampleOnly = await send("Why does my second example fail?");
  assert.deepEqual(exampleOnly.example, {
    caseIndex: 1, input: "signals=[-4, -2, -7], size=2", expected: "-6", actual: "0", outcome: "wrong_answer",
  });
  assert(!Object.hasOwn(exampleOnly, "draft"));
  assert(!JSON.stringify(exampleOnly).includes("let best = 0"));

  await shareDraft.check();
  assert.equal(await preview.isVisible(), false);
  const codeOnly = await send("Which line sets the initial value?");
  assert.equal(codeOnly.draft, draft);
  assert(!Object.hasOwn(codeOnly, "example"));

  // An edit invalidates the result even if the user already checked the box.
  await include.check();
  await editor.fill(draft.replace("best = 0", "best = -Infinity"));
  await page.getByText("Run the current draft to discuss its result.", { exact: true }).waitFor();
  assert.equal(await include.count(), 0);
  const stale = await send("What should I test after this change?");
  assert(!Object.hasOwn(stale, "example"));
  assert(!Object.hasOwn(stale, "draft"));

  for (const language of ["typescript", "cpp", "csharp", "go", "java", "rust"]) {
    await page.getByLabel("Language", { exact: true }).selectOption(language);
    await page.waitForURL("**/*" + language);
    await click("Practice coach");
    const payload = await send("Which edge case should I consider?", language);
    assert(!Object.hasOwn(payload, "example"));
    assert(!Object.hasOwn(payload, "draft"));
  }

  configuration = { project: "https://invalid.example", publicKey };
  await page.reload();
  await click("Practice coach");
  await page.waitForFunction(
    () =>
      !document
        .querySelector(".availability")
        ?.textContent.includes("Checking"),
  );
  assert.equal(
    await page.getByText("Coaching account", { exact: true }).count(),
    0,
  );
  assert.equal(
    await page
      .getByText("Sign in for hosted coaching", { exact: true })
      .count(),
    0,
  );
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log(
    "Hosted coach passed mocked authentication, retries, reload, account isolation, legacy replay, all eight languages, draft and example consent, stale results, cancellation, and project validation.",
  );
} finally {
  await browser.close();
}
