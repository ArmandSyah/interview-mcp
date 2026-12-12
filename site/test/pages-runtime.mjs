// Use the local Pages runtime with no upstream gateway or provider credentials.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { solutionEditor } from "./solution-editor.mjs";

const origin = "https://127.0.0.1:4389";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    baseURL: origin,
    ignoreHTTPSErrors: true,
  });
  context.setDefaultTimeout(12000);
  const errors = [];
  context.on("weberror", (event) => errors.push(event.error().message));
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const api = context.request;
  for (const path of [
    "/config.json",
    "/practice/coach-config.json",
    "/auth-callback",
  ]) {
    const response = await api.get(path);
    assert.equal(response.status(), 200, path);
    assert.equal(response.headers()["cache-control"], "no-store", path);
    assert.equal(response.headers()["referrer-policy"], "no-referrer", path);
  }
  assert.equal((await api.get("/missing-page")).status(), 404);
  for (const path of ["/api/examples", "/api/code-runs"]) {
    for (const [headers, status, error] of [
      [{ Origin: origin }, 401, "sign_in_required"],
      [{ Origin: "https://other.example" }, 403, "invalid_origin"],
      [
        { Origin: origin, Authorization: "Bearer local-fixture" },
        503,
        "gateway_unavailable",
      ],
    ]) {
      const result = await api.post(path, { headers, data: {} });
      assert.equal(result.status(), status, path + " expected " + error);
      assert.deepEqual(await result.json(), { error });
      assert.equal(result.headers()["cache-control"], "no-store");
    }
  }
  console.log(
    "The local gateway rejected anonymous and cross-origin requests on both routes.",
  );

  const page = await context.newPage();
  await page.goto("/");
  const state = await page.evaluate(() => {
    const state = crypto.randomUUID();
    const channel = new BroadcastChannel("iw-login-" + state);
    channel.onmessage = (event) => {
      window.callbackResult = event.data;
      channel.close();
    };
    return state;
  });
  const callback =
    "/auth-callback.html?state=" + state + "&code=local-test-code";
  const redirect = await api.get(callback, { maxRedirects: 0 });
  assert.equal(redirect.status(), 308);
  assert.equal(redirect.headers()["location"], callback.replace(".html", ""));
  assert.equal(redirect.headers()["cache-control"], "no-store");
  await page.evaluate((url) => window.open(url, "_blank"), callback);
  await page.waitForFunction(() => window.callbackResult !== undefined);
  assert.deepEqual(await page.evaluate(() => window.callbackResult), {
    code: "local-test-code",
  });
  console.log(
    "The Pages redirect preserved the test code and returned it to the initiating tab.",
  );

  const suffix = "?from=preview#0002-peak-signal-window/python";
  await page.goto("/previews/friends/" + suffix);
  await page.waitForURL(origin + "/practice/" + suffix);
  const editor = solutionEditor(page);
  await editor.waitFor();
  const draft =
    "# Local Pages test\ndef peak_signal_window(signals, size):\n    pass";
  await editor.fill(draft);
  await page.reload();
  assert.equal(await editor.inputValue(), draft);
  await page.goto("/practice/design/#design-request-admission");
  await page.locator("#stage-answer").waitFor();
  assert.match(
    await page.locator("body").innerText(),
    /Design an API Rate Limiter/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "The preview link, coding draft, reload and direct design link passed on local Pages.",
  );
} finally {
  await browser.close();
}
