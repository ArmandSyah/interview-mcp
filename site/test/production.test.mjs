import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { publicOrigin } from "../production/settings.mjs";

test("production accepts a Pages or custom HTTPS origin without credentials or paths", () => {
  assert.equal(publicOrigin("https://workbench.pages.dev/"), "https://workbench.pages.dev");
  assert.equal(publicOrigin("https://practice.example.org"), "https://practice.example.org");
  for (const value of [
    undefined, "", "http://example.org", "https://localhost", "https://workbench.local",
    "https://127.0.0.1", "https://[::1]", "https://-bad.example.org", "https://example.org:8443",
    "https://user:pass@example.org", "https://example.org/project", "https://example.org/../",
    "https://example.org/?token=private", "https://example.org/#private", "https://example.org/\n",
  ]) assert.throws(() => publicOrigin(value), /IWB_PUBLIC_URL/, String(value));
});

test("production builds a static site without accounts, billing, functions or staging settings", async t => {
  const workspace = await mkdtemp(join(tmpdir(), "iw-production-"));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const site = fileURLToPath(new URL("../", import.meta.url));
  const cwd = join(workspace, "site");
  const output = join(cwd, "dist-production");
  const read = path => readFile(join(output, path), "utf8");
  await mkdir(output, { recursive: true });
  await writeFile(join(output, "_worker.js"), "old worker");
  const run = (script, url, ...options) => spawnSync(process.execPath, [join(site, script), "--production", ...options], {
    cwd, encoding: "utf8",
    env: { ...process.env, IWB_PUBLIC_URL: url, IWB_STAGING_CONFIG: "invalid staging config" },
  });
  for (const script of ["build.mjs", "build-practice.mjs"]) {
    assert.match(run(script, "").stderr, /IWB_PUBLIC_URL/);
    assert.match(run(script, "https://example.org/", "--staging").stderr, /either staging or production/);
  }
  assert.equal(await read("_worker.js"), "old worker");

  await cp(join(site, "public"), join(cwd, "public"), { recursive: true });
  await writeFile(join(cwd, "public/config.json"), "invalid published config");
  for (const path of ["production", "src", "node_modules", "../shared", "../problems"]) {
    await symlink(join(site, path), join(cwd, path), "junction");
  }
  for (const script of ["build.mjs", "build-practice.mjs"]) {
    const result = run(script, "https://workbench.pages.dev/");
    assert.equal(result.status, 0, script + "\n" + result.stderr);
  }
  const files = await readdir(output, { recursive: true });
  // Cloudflare Pages Free limits each file separately. Demos can exceed the limit before the question catalog does.
  // https://developers.cloudflare.com/pages/platform/limits/
  let count = 0;
  for (const path of files) {
    const entry = await stat(join(output, path));
    if (entry.isDirectory()) continue;
    count++;
    assert.ok(entry.size <= 25 * 1024 * 1024, path + " exceeds 25 MiB (" + entry.size + " bytes)");
  }
  assert.ok(count <= 20_000, count + " files exceed the 20,000 file limit");
  for (const path of ["_worker.js", "_routes.json", "functions", "auth-callback.html", "auth-callback.js", join("practice", "hosted-session.js")]) {
    assert.ok(!files.includes(path), path);
  }
  assert.deepEqual(JSON.parse(await read("config.json")), { paymentMode: "sandbox" });
  assert.deepEqual(JSON.parse(await read("practice/coach-config.json")), {});
  assert.doesNotMatch(await read("app.js"), /supabase|paddle|billing/i);
  assert.doesNotMatch(await read("index.html"), /<form|auth-callback/i);
  for (const path of ["practice/index.html", "practice/design/index.html"]) {
    assert.match(await read(path), /id="online-interview" hidden/);
  }
  assert.match(await read("404.html"), /href="\/practice\/"/);
  const headers = await read("_headers");
  assert.match(headers, /connect-src 'self'/);
  assert.doesNotMatch(headers.split("/auth-callback")[0], /noindex/);
  for (const path of files.filter(path => path.endsWith(".html"))) {
    assert.doesNotMatch(await read(path), /noindex|\bsrc=["'](?:https?:)?\/\//i, path);
  }
});
