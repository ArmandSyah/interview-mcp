import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/examples.js";
import { origin, stagingConfig } from "../staging/settings.mjs";

const published = { supabaseUrl: "https://live.supabase.co", publishableKey: "sb_publishable_live" };
const stage = {
  paymentMode: "sandbox",
  supabaseUrl: "https://qa.supabase.co",
  publishableKey: "sb_publishable_test",
  oauthProviders: "google,github",
  oauthCallbackUrl: origin + "/auth-callback.html",
};
test("staging omits production accounts, unapproved callbacks, secret keys, and checkout", () => {
  assert.deepEqual(stagingConfig(published), { paymentMode: "sandbox" });
  assert.deepEqual(stagingConfig(published, JSON.stringify(stage)), stage);
  for (const patch of [
    published,
    { publishableKey: published.publishableKey },
    { publishableKey: "sb_secret_do_not_publish" },
    { oauthCallbackUrl: "https://other.test/auth-callback.html" },
    { paddleClientToken: "test_qa" },
    { billingUrl: stage.supabaseUrl + "/functions/v1/billing" },
    { accessToken: "private" },
  ])
    assert.throws(() => stagingConfig(published, JSON.stringify({ ...stage, ...patch })));
});

const headers = { Authorization: "Bearer fake", "Content-Type": "application/json", Origin: origin, "Sec-Fetch-Site": "same-origin" };
const body =
  '{"questionId":"0001-test","language":"python","code":"#a","customInput":[9007199254740993]}';
const send = (binding, extra = {}, path = "/api/examples") =>
  onRequest({
    request: new Request(origin + path, { method: "POST", body, headers, ...extra }),
    data: { exampleToken: "a".repeat(64) },
    env: { WORKBENCH_ORIGIN: origin, WORKBENCH_EXAMPLES: binding },
  });
test("only same-origin JSON posts reach the bound Workbench service", async () => {
  let calls = 0;
  const binding = {
    fetch() {
      calls++;
      return Response.json({});
    },
  };
  assert.equal((await send()).status, 503);
  for (const Authorization of ["", "Basic fake", "Bearer a, Bearer b"])
    assert.equal((await send(binding, {headers:{...headers,Authorization}})).status, 401);
  assert.equal((await send(binding, { method: "GET", body: undefined })).status, 405);
  assert.equal((await send(binding, {}, "/api/examples?redirect=evil")).status, 403);
  assert.equal(
    (await send(binding, { headers: { ...headers, Origin: "https://different.test" } })).status,
    403,
  );
  assert.equal(
    (await send(binding, { headers: { ...headers, "Sec-Fetch-Site": "cross-site" } })).status,
    403,
  );
  assert.equal(
    (await send(binding, { headers: { ...headers, "Content-Type": "text/plain" } })).status,
    415,
  );
  assert.equal((await send(binding, { body: "a".repeat(150001) })).status, 413);
  for (const patch of [
    { url: "https://untrusted.example" },
    { code: "a".repeat(100001) },
    { customInput: {} },
    { language: "shell" },
  ]) {
    const invalid = JSON.stringify({ ...JSON.parse(body), ...patch });
    assert.equal((await send(binding, { body: invalid })).status, 422);
  }
  assert.equal(calls, 0);
});
test("the service gets exact request bytes and a token without cookies or caller URL", async () => {
  const response = await send(
    {
      fetch(url, init) {
        assert.equal(url, "https://workbench.internal/api/examples");
        assert.equal(init.redirect, "manual");
        assert.deepEqual(init.headers, { "Content-Type": "application/json", Authorization:"Bearer fake", "X-IWB-Examples":"a".repeat(64) });
        assert.equal(new TextDecoder().decode(init.body), body);
        return Response.json({ cases: [] }, { headers: { "Set-Cookie": "example=secret" } });
      },
    },
    { headers: { ...headers, Cookie: "a=b", Authorization: "Bearer fake" } },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { cases: [] });
});
test("bad gateway responses never send redirects, secrets or private errors to the browser", async () => {
  for (const [reply, expected] of [
    [Response.redirect("https://other.example"), 503],
    [new Response("private"), 503],
    [new Response("private", { status: 500 }), 503],
    [new Response("private", { status: 401 }), 401],
    [new Response("private", { status: 403 }), 403],
    [new Response("private", { status: 422 }), 422],
    [new Response("private", { status: 429 }), 429],
  ]) {
    const response = await send({ fetch: () => reply });
    assert.equal(response.status, expected);
    if (expected === 429) assert.equal(response.headers.get("Retry-After"), "5");
    assert.equal(response.headers.get("Location"), null);
    assert(!String(await response.text()).includes("private"));
  }
});

test("the examples gateway validates retry headers and returns only public status details", async () => {
  const id = crypto.randomUUID();
  const keyed = {...headers, "Idempotency-Key":id, "X-Example-Retry":"1"};
  let calls = 0, status;
  const binding = {fetch(url, init) {
    calls++;
    assert.deepEqual(init.headers, {
      "Content-Type":"application/json", Authorization:"Bearer fake", "X-IWB-Examples":"a".repeat(64),
      "Idempotency-Key":id, "X-Example-Retry":"1",
    });
    assert.equal(new TextDecoder().decode(init.body), body);
    return new Response("private", {status});
  }};
  for (const invalid of [
    {...headers, "X-Example-Retry":"1"}, {...keyed, "X-Example-Retry":"0"},
    {...keyed, "Idempotency-Key":id + ", " + id}, {...keyed, "Idempotency-Key":"invalid"},
  ]) assert.equal((await send(binding, {headers:invalid})).status, 422);
  assert.equal(calls, 0);
  for (status of [202,409,410]) {
    const result = await send(binding, {headers:{...keyed, Cookie:"a=b", "X-Owner":"fake"}});
    assert.equal(result.status, status);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    if (status === 202) assert.deepEqual(await result.json(), {state:"pending"});
    else assert.doesNotMatch(await result.text(), /private/);
  }
  assert.equal(calls, 3);
});
