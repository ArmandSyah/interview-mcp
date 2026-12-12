import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";
import { test } from "node:test";
import { publish, verify } from "../production/deploy.mjs";

const project = {
  name: "workbench",
  production_branch: "main",
  subdomain: "workbench.pages.dev",
};
const ok = (result) => Response.json({ success: true, result });
function fixture(t, domain = project.subdomain) {
  const dir = mkdtempSync(join(tmpdir(), "iw-site-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "practice"));
  const write = (path, content) => writeFileSync(join(dir, path), content);
  write("index.html", `<link rel="canonical" href="https://${domain}/">`);
  write("_headers", "/*\n  X-Content-Type-Options: nosniff");
  write("404.html", "Not found");
  write("config.json", '{"paymentMode":"sandbox"}');
  write("practice/coach-config.json", "{}");
  write("practice/app.js", 'throw new Error("Never execute a downloaded asset");');
  const env = {
    CLOUDFLARE_PRODUCTION_PROJECT: project.name,
    IWB_PUBLIC_URL: "https://" + domain + "/",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
  };
  env.IWB_VERIFIED_DIGEST = verify(dir, env).digest;
  env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  env.CLOUDFLARE_API_TOKEN = "test-only";
  return { dir, env, write };
}

test("only a verified production project on main can receive a static upload", async (t) => {
  const { dir, env } = fixture(t);
  let cwd;
  await publish(
    dir,
    env,
    (url, options) => {
      assert.equal(
        url,
        "https://api.cloudflare.com/client/v4/accounts/" +
          env.CLOUDFLARE_ACCOUNT_ID +
          "/pages/projects/workbench",
      );
      assert.equal(options.redirect, "error");
      return ok(project);
    },
    (command, args, options) => {
      assert.ok(isAbsolute(command));
      assert.match(command, /staging[\\/]node_modules[\\/]\.bin[\\/]wrangler$/);
      assert.deepEqual(args, [
        "pages",
        "deploy",
        dir,
        "--project-name",
        "workbench",
        "--branch",
        "main",
      ]);
      cwd = options.cwd;
      assert.deepEqual(readdirSync(cwd), []);
      assert.equal(options.env.HOME, cwd);
      assert.equal(options.env.CLOUDFLARE_API_TOKEN, env.CLOUDFLARE_API_TOKEN);
      return { status: 0 };
    },
  );
  assert.ok(cwd && !existsSync(cwd));
});

test("reject the wrong branch, settings, credentials or modified files before any network call", async (t) => {
  const { dir, env, write } = fixture(t);
  let requests = 0;
  const noRequest = () => {
    requests++;
    return ok(project);
  };
  for (const patch of [
    { GITHUB_REF: "refs/heads/review" },
    { GITHUB_EVENT_NAME: "push" },
    { CLOUDFLARE_PRODUCTION_PROJECT: "" },
    {
      CLOUDFLARE_PRODUCTION_PROJECT: "interview-workbench-staging",
      IWB_PUBLIC_URL: "https://interview-workbench-staging.pages.dev/",
    },
    { CLOUDFLARE_PRODUCTION_PROJECT: "../other" },
    { IWB_PUBLIC_URL: "https://review.workbench.pages.dev/" },
    { IWB_PUBLIC_URL: "https://other.pages.dev/" },
    { IWB_PUBLIC_URL: "https://example.org/" },
    { IWB_VERIFIED_DIGEST: "" },
    { CLOUDFLARE_ACCOUNT_ID: "" },
    { CLOUDFLARE_API_TOKEN: "" },
  ])
    await assert.rejects(publish(dir, { ...env, ...patch }, noRequest, assert.fail));
  write("practice/app.js", "changed");
  await assert.rejects(publish(dir, env, noRequest, assert.fail), /verified build changed/);
  assert.equal(requests, 0);
});

test("server files, symlinks, and account settings fail verification", (t) => {
  const { dir, env, write } = fixture(t);
  for (const path of [
    "_worker.js",
    "practice/_WORKER.JS",
    "functions",
    "_routes.json",
    "wrangler.toml",
    ".env",
    "_redirects",
  ]) {
    const target = join(dir, path);
    if (path === "functions" || path === "practice/_WORKER.JS") mkdirSync(target);
    else write(path, "unexpected");
    assert.throws(() => verify(dir, env), /server code/);
    rmSync(target, { recursive: true });
  }
  symlinkSync("index.html", join(dir, "linked.html"));
  assert.throws(() => verify(dir, env), /regular files/);
  rmSync(join(dir, "linked.html"));
  write("practice/coach-config.json", '{"project":"unapproved"}');
  assert.throws(() => verify(dir, env), /anonymous/);
  write("practice/coach-config.json", "{}");
  write("config.json", '{"paymentMode":"live"}');
  assert.throws(() => verify(dir, env), /anonymous/);
});

test("fail closed when Cloudflare returns an unknown target or a failed upload", async (t) => {
  const { dir, env } = fixture(t);
  for (const patch of [
    { name: "other" },
    { subdomain: "other.pages.dev" },
    { production_branch: "review" },
    { source: { type: "github" } },
  ])
    await assert.rejects(
      publish(dir, env, () => ok({ ...project, ...patch }), assert.fail),
      /Direct Upload/,
    );
  await assert.rejects(
    publish(dir, env, () => new Response(null, { status: 403 }), assert.fail),
    /Could not verify/,
  );
  await assert.rejects(
    publish(
      dir,
      env,
      () => ok(project),
      () => ({ status: 1 }),
    ),
    /upload failed/,
  );
});

test("a custom domain must be active on this specific project", async (t) => {
  const name = "practice.example.org";
  const { dir, env } = fixture(t, name);
  const lookup = (domain) => (url) => {
    if (url.endsWith("/workbench")) return ok(project);
    assert.ok(url.endsWith("/workbench/domains/" + name));
    return ok(domain);
  };
  for (const domain of [
    { name, status: "pending" },
    { name: "other.example.org", status: "active" },
  ])
    await assert.rejects(publish(dir, env, lookup(domain), assert.fail), /domain is not active/);
  await publish(dir, env, lookup({ name, status: "active" }), () => ({
    status: 0,
  }));
});
