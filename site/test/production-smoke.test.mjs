import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { smoke } from "../production/smoke.mjs";
import { checkPreview } from "../staging/smoke.mjs";
import { origin } from "../staging/settings.mjs";

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "iw-smoke-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const env = {
    IWB_PUBLIC_URL: "https://workbench.pages.dev/",
    CLOUDFLARE_PRODUCTION_PROJECT: "workbench",
  };
  const rules = readFileSync(new URL("../production/_headers", import.meta.url), "utf8");
  const policy = rules.match(/Content-Security-Policy: (.+)/)[1];
  const files = {
    "/": '<link rel="canonical" href="https://workbench.pages.dev/">',
    "/config.json": '{"paymentMode":"sandbox"}',
    "/practice/coach-config.json": "{}",
    "/app.js": "home",
    "/practice/": "coding",
    "/practice/practice.mjs": "editor",
    "/practice/solution.js": "Monaco",
    "/practice/editor-worker.js": "worker",
    "/practice/online-panel.mjs": "interview controls",
    "/practice/catalog.json": "[]",
    "/practice/design/": "design",
    "/practice/design/briefs.json": "[]",
    "/practice/design/studio.mjs": "studio",
    "/robots.txt": "robots",
    "/sitemap.xml": "map",
    "/demos/": "gallery",
    "/guides/rate-limiter/": "rate limiter",
  };
  for (const [path, content] of Object.entries({
    ...files,
    "/404.html": "missing",
    "/_headers": rules,
  })) {
    const target = join(directory, path, path.endsWith("/") ? "index.html" : "");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  const seen = [];
  const request = (url, options) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin + "/", env.IWB_PUBLIC_URL);
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    seen.push(pathname);
    return new Response(files[pathname] ?? "missing", {
      status: pathname in files ? 200 : 404,
      headers: {
        "Content-Security-Policy": policy,
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "Content-Type": "text/javascript; charset=utf-8",
      },
    });
  };
  return { directory, env, request, seen, files };
}

test("check each public file and a real 404 without credentials, including optional routes", async (t) => {
  const { directory, env, request, seen, files } = fixture(t);
  const { checked, digest } = await smoke(directory, env, request);
  assert.equal(checked, Object.keys(files).length + 1);
  assert.deepEqual(seen.sort(), [...Object.keys(files), "/iwb-missing-page-check"].sort());
  assert.match(digest, /^[a-f0-9]{64}$/);
});

test("reject the wrong host and digest before any request", async (t) => {
  const { directory, env, request, seen } = fixture(t);
  for (const patch of [
    { IWB_PUBLIC_URL: "https://other.pages.dev" },
    { IWB_VERIFIED_DIGEST: "changed" },
  ])
    await assert.rejects(
      smoke(directory, { ...env, ...patch }, request),
      /project|verified deployment/,
    );
  assert.deepEqual(seen, []);
});

test("preview checks the callback and each coding file without sign-in or production search files", async (t) => {
  const { directory, env, request, seen, files } = fixture(t);
  env.IWB_PUBLIC_URL = origin + "/";
  const first = "/practice/questions/0001-first.json";
  const second = "/practice/questions/0002-second.json";
  for (const path of [first, second, "/auth-callback", "/auth-callback.js", "/practice/wording-report.mjs"]) {
    const target = join(directory, path === "/auth-callback" ? path + ".html" : path);
    mkdirSync(dirname(target), { recursive: true });
    files[path] = path;
    writeFileSync(target, path);
  }
  const preview = (url, options) => {
    const response = request(url, options);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  };
  const count = await checkPreview(directory, preview);
  assert.equal(count, seen.length);
  assert.deepEqual(seen.sort(), [
    ...Object.keys(files).filter(path => !["/robots.txt", "/sitemap.xml"].includes(path)),
    "/iwb-missing-page-check",
  ].sort());
  await assert.rejects(checkPreview(directory, request), /X-Robots-Tag/);
  files["/practice/solution.js"] = "old editor";
  await assert.rejects(checkPreview(directory, preview), /solution\.js.*local staging build/);
  files["/practice/solution.js"] = "Monaco";
  files[second] = "old question";
  await assert.rejects(checkPreview(directory, preview), /0002-second\.json.*local staging build/);
});

test("stop on a redirect, wrong bytes, unsafe headers, or a missing page served as 200", async (t) => {
  const { directory, env, request, seen } = fixture(t);
  for (const [path, change, reason] of [
    ["/", () => Response.redirect("https://other.example.com"), /without a redirect/],
    [
      "/practice/",
      (reply) => new Response("old", { headers: reply.headers }),
      /local production build/,
    ],
    ["/", (reply) => reply.headers.delete("Content-Security-Policy"), /Content-Security-Policy/],
    ["/", (reply) => reply.headers.delete("Referrer-Policy"), /Referrer-Policy/],
    [
      "/",
      (reply) => reply.headers.delete("X-Content-Type-Options"),
      /nosniff|X-Content-Type-Options/,
    ],
    ["/practice/coach-config.json", (reply) => reply.headers.delete("Cache-Control"), /no-store/],
    [
      "/practice/online-panel.mjs",
      (reply) => new Response("old interview controls", { headers: reply.headers }),
      /online-panel\.mjs.*local production build/,
    ],
    [
      "/practice/editor-worker.js",
      (reply) => new Response("old worker", { headers: reply.headers }),
      /editor-worker\.js.*local production build/,
    ],
    [
      "/practice/practice.mjs",
      (reply) => reply.headers.set("Content-Type", "text/html"),
      /JavaScript/,
    ],
    [
      "/iwb-missing-page-check",
      (reply) => new Response("missing", { headers: reply.headers }),
      /HTTP 404/,
    ],
  ]) {
    await assert.rejects(
      smoke(directory, env, (url, options) => {
        const reply = request(url, options);
        return new URL(url).pathname === path ? (change(reply) ?? reply) : reply;
      }),
      reason,
    );
    assert.equal(seen.at(-1), path);
  }
});
