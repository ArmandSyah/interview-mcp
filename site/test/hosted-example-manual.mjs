import { solutionEditor } from "./solution-editor.mjs";
// Run manually against the built website. All service calls stay on loopback.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../../", import.meta.url));
const base = process.env.PRACTICE_QA_URL || "http://127.0.0.1:4173/practice/";
assert(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Use a local website for this test.",
);
const project = "https://coachqa.supabase.co";
const owner = "11111111-1111-4111-8111-111111111111";
const user = {
  id: owner,
  role: "authenticated",
  aud: "authenticated",
  email: "synthetic@example.invalid",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const token =
  encode({ alg: "HS256", typ: "JWT" }) +
  "." +
  encode({
    sub: owner,
    exp: Math.floor(Date.now() / 1000) + 3600,
    role: "authenticated",
  }) +
  ".fixture";
const processes = [];
async function start(command, args, regex, env = process.env) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  processes.push(child);
  return new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(
      () => reject(Error("Timed out starting " + command + ": " + output)),
      15000,
    );
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(Error(command + " stopped (" + code + "): " + output));
    });
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (data) => {
        output += String(data);
        const match = regex.exec(output);
        if (match) {
          clearTimeout(timeout);
          resolve(match[1]);
        }
      });
  });
}
let browser;
try {
  const runtime = await start(
    process.env.COACH_PYTHON || root + "services/coach_flow/.venv/bin/python",
    [
      "-m",
      "uvicorn",
      "services.coach_flow.app:app",
      "--host",
      "127.0.0.1",
      "--port",
      "0",
      "--no-access-log",
    ],
    /Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/,
    { ...process.env, COACH_BEDROCK_MODEL_ID: "" },
  );
  const edge = await start(
    process.env.DENO || "deno",
    [
      "run",
      "--allow-net=127.0.0.1",
      "--config=supabase/deno.json",
      "site/test/fixtures/coach-turn.ts",
      runtime,
      new URL(base).origin,
    ],
    /READY (http:\/\/127\.0\.0\.1:\d+)/,
  );
  browser = await chromium.launch();
  const context = await browser.newContext();
  const calls = [],
    errors = [],
    unexpected = [];
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    const reply = (status, body) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": new URL(base).origin },
        body: JSON.stringify(body),
      });
    if (url.origin === new URL(base).origin) {
      if (url.pathname.endsWith("coach-config.json"))
        return reply(200, {
          project,
          publicKey: "sb_publishable_fixture",
          exampleEnabled: true,
          chatEnabled: false,
        });
      return route.continue();
    }
    if (url.origin === project) {
      if (url.pathname === "/auth/v1/token")
        return reply(200, {
          access_token: token,
          refresh_token: "fixture",
          token_type: "bearer",
          expires_in: 3600,
          user,
        });
      if (url.pathname === "/auth/v1/logout") return reply(200, {});
      if (url.pathname === "/functions/v1/coach-turn") {
        const input = req.postDataJSON();
        calls.push(input);
        const result = await fetch(edge, {
          method: "POST",
          body: JSON.stringify(input),
          headers: {
            authorization: req.headers().authorization,
            origin: new URL(base).origin,
            "Content-Type": "application/json",
          },
        });
        return reply(result.status, await result.json());
      }
    }
    unexpected.push(url.origin + url.pathname);
    return route.abort();
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(base + "#0002-peak-signal-window/javascript");
  const code =
    "function peak_signal_window() { return 3; } // private demo draft";
  await solutionEditor(page).fill(code);
  await click("Run examples");
  await page
    .getByRole("button", { name: "Discuss failed example", exact: true })
    .waitFor();
  await click("Practice coach");
  await page.getByText("Sign in for hosted coaching", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-only");
  await click("Sign in");
  await click("Ask the hosted coach");
  const preview = JSON.parse(
    await page.locator("pre").filter({ hasText: '"turnId"' }).innerText(),
  );
  assert.equal(calls.length, 0);
  await click("Share this example");
  await page
    .getByLabel("Your prediction for the hosted question")
    .fill("The loop stopped one pair early.");
  await click("Save prediction on this device");
  assert.deepEqual(calls, [preview]);
  assert.equal(preview.actualText, "3");
  assert.equal(preview.exampleIndex, 0);
  assert(!JSON.stringify(preview).includes(code));
  await page.reload();
  await click("Practice coach");
  await page
    .getByText("Your prediction: The loop stopped one pair early.")
    .waitFor();
  await solutionEditor(page).fill(code + "\n");
  await page.getByText("This question belongs to an earlier run.").waitFor();
  await page.getByText("Coaching account", { exact: true }).click();
  await click("Sign out");
  await page
    .getByText("Sign in for hosted coaching", { exact: true })
    .waitFor();
  assert.equal(
    await page
      .getByText("Your prediction: The loop stopped one pair early.")
      .count(),
    0,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(await (await fetch(edge + "/status")).json(), {
    authentications: 1,
    invocations: 1,
    reservations: 1,
  });
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: browser consent, Edge admission, HTTP runtime, prediction, reload, revision change and sign-out. One invocation. No external requests.",
  );
} finally {
  try {
    await browser?.close();
  } finally {
    for (const child of processes.reverse())
      if (child.exitCode === null && !child.signalCode && child.pid) {
        const stopped = once(child, "exit");
        child.kill();
        await stopped;
      }
  }
}
