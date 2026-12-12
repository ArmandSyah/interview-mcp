import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { onRequest as middleware } from "../functions/api/_middleware.js";
import { onRequest as submit } from "../functions/api/code-runs.js";
import { onRequest as examples } from "../functions/api/examples.js";
import { runLimitMessage } from "../../shared/online-interview/submission.mjs";

const origin = "https://site.example";
const secret = "b".repeat(64);
const project = "https://fixture.supabase.co";
const env = {
  WORKBENCH_ORIGIN: origin,
  IWB_EXAMPLES_TOKEN: "a".repeat(64),
  IWB_GATEWAY_TOKEN: secret,
  IWB_SUPABASE_URL: project,
  IWB_PUBLIC_KEY: "sb_publishable_fixture",
};
const author = "Bearer signed-in";
const source = "192.0.2.1";
const body = JSON.stringify({ action: "create", source: "private" });
function send(path, extra = {}, overrides = {}, payload = body) {
  const headers = {
    Origin: origin,
    "CF-Connecting-IP": source,
    "Sec-Fetch-Site": "same-origin",
    "Content-Type": "application/json",
    Authorization: author,
    Cookie: "session=data",
    "X-Forwarded-For": "192.0.2.2",
    "X-IWB-Gateway": "spoofed",
    "X-IWB-Examples": "spoofed",
    ...extra,
  };
  for (const key in headers) if (headers[key] === null) delete headers[key];
  const request = new Request(origin + path, {
    method: "POST",
    headers,
    body: payload,
  });
  const ctx = { request, env: { ...env, ...overrides }, data: {} };
  return middleware({
    ...ctx,
    next: () => (path === "/api/examples" ? examples(ctx) : submit(ctx)),
  });
}
test("both routes use the same private network counter and separate outgoing credentials", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    return url.endsWith("/network")
      ? new Response(null, { status: 204 })
      : Response.json(
          { status: "queued" },
          { status: 202, headers: { "Set-Cookie": "private" } },
        );
  });
  let bound;
  const result = await send(
    "/api/examples",
    {},
    {
      WORKBENCH_EXAMPLES: {
        fetch(url, init) {
          bound = init;
          return Response.json({ cases: [] });
        },
      },
    },
    JSON.stringify({
      language: "python",
      questionId: "0001-test",
      code: "print(10)",
    }),
  );
  assert.equal(result.status, 200);
  assert.deepEqual(bound.headers, {
    "X-IWB-Examples": env.IWB_EXAMPLES_TOKEN,
    "Content-Type": "application/json",
    Authorization: author,
  });
  const queued = await send("/api/code-runs", {
    Origin: null,
    "X-Forwarded-For": "192.0.2.3",
  });
  assert.equal(queued.status, 202);
  assert.equal(queued.headers.get("set-cookie"), null);
  assert.equal(queued.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 3);
  const headers = {
    "Content-Type": "application/json",
    apikey: env.IWB_PUBLIC_KEY,
    "X-IWB-Gateway": secret,
  };
  for (const { url, init } of calls.slice(0, 2)) {
    assert.equal(url, project + "/functions/v1/code-runs/network");
    assert.deepEqual(init.headers, headers);
    assert.equal(init.redirect, "error");
    assert.deepEqual(JSON.parse(init.body), {
      addressHash: createHmac("sha256", secret)
        .update("network:" + source)
        .digest("hex"),
    });
  }
  const { url, init } = calls[2];
  assert.equal(url, project + "/functions/v1/code-runs/submit");
  assert.equal(init.redirect, "manual");
  assert.deepEqual(init.headers, { ...headers, Authorization: author });
  assert.equal(new TextDecoder().decode(init.body), body);
});
test("invalid requests and configuration never contact Supabase", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  for (const [headers, settings, status] of [
    [{ Origin: "https://other.example" }, {}, 403],
    [{ "CF-Worker": "example.com" }, {}, 403],
    [{ Authorization: null }, {}, 401],
    [{ Authorization: "Bearer a, Bearer b" }, {}, 401],
    [{ "CF-Connecting-IP": null }, {}, 503],
    [{}, { IWB_SUPABASE_URL: "https://other.example" }, 503],
    [{}, { IWB_GATEWAY_TOKEN: "" }, 503],
    [{}, { IWB_PUBLIC_KEY: "sb_secret_token" }, 503],
  ])
    assert.equal(
      (await send("/api/code-runs", headers, settings)).status,
      status,
    );
  for (const token of ["", secret])
    assert.equal(
      (await send("/api/examples", {}, { IWB_EXAMPLES_TOKEN: token })).status,
      503,
    );
  assert.equal((await submit({})).status, 503);
  assert.equal(fetch.mock.callCount(), 0);
});
test("both routes preserve the server wait and stop on accounting failures", async (t) => {
  let reply;
  const fetch = t.mock.method(globalThis, "fetch", async () => reply());
  for (const path of ["/api/code-runs", "/api/examples"]) {
    reply = () =>
      new Response(null, { status: 429, headers: { "Retry-After": "27" } });
    const denial = await send(path);
    assert.equal(denial.status, 429);
    assert.match(runLimitMessage(denial.headers), /27 seconds/);
    reply = () => new Response(null, { status: 200 });
    assert.equal((await send(path)).status, 503);
    reply = () => {
      throw Error("unreachable");
    };
    assert.equal((await send(path)).status, 503);
  }
  assert.equal(fetch.mock.callCount(), 6);
});
test("the gateway rejects oversized requests and never relays redirects", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) =>
    url.endsWith("/network")
      ? new Response(null, { status: 204 })
      : Response.redirect("https://other.example"),
  );
  assert.equal(
    (await send("/api/code-runs", {}, {}, "a".repeat(610001))).status,
    413,
  );
  assert.equal(fetch.mock.callCount(), 1);
  const redirect = await send("/api/code-runs");
  assert.equal(redirect.status, 503);
  assert.equal(redirect.headers.get("location"), null);
});

test("route status checks configuration without sending a draft or consuming a start", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected");
  });
  const next = t.mock.fn();
  const check = (config, site = "same-origin") =>
    middleware({
      request: new Request(origin + "/api/code-runs?status", {
        headers: { "CF-Connecting-IP": source, "Sec-Fetch-Site": site },
      }),
      env: { ...env, ...config },
      next,
    });
  const service = { fetch: t.mock.fn() };
  for (const [config, examples] of [
    [{ WORKBENCH_EXAMPLES: service }, true],
    [{ WORKBENCH_EXAMPLES: {} }, false],
    [{}, false],
    [{ WORKBENCH_EXAMPLES: service, IWB_EXAMPLES_TOKEN: "" }, false],
  ]) {
    const response = await check(config);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { examples, submissions: true });
  }
  assert.equal(service.fetch.mock.callCount(), 0);
  assert.equal((await check({}, "cross-site")).status, 403);
  assert.equal((await check({ IWB_GATEWAY_TOKEN: "" })).status, 503);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(next.mock.callCount(), 0);
});

test("the examples gateway exposes only the question access error", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, {status: 204}));
  for (const error of ["question_access_required", "admission_denied", "private reason"]) {
    const result = await send("/api/examples", {}, {
      WORKBENCH_EXAMPLES: {
        fetch: () => Response.json({error, details: "private"}, {
          status: 403, headers: {"Set-Cookie": "secret"},
        }),
      },
    }, JSON.stringify({language:"python", questionId:"0001-test", code:"pass"}));
    assert.equal(result.status, 403);
    assert.deepEqual(await result.json(), {
      error: error === "question_access_required" ? error : "examples_unavailable",
    });
    assert.equal(result.headers.get("set-cookie"), null);
    assert.equal(result.headers.get("cache-control"), "no-store");
  }
});
