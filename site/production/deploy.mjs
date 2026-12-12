import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { publicOrigin } from "./settings.mjs";

const assets = fileURLToPath(new URL("../dist-production/", import.meta.url));
const wrangler = fileURLToPath(new URL("../staging/node_modules/.bin/wrangler", import.meta.url));

export function verify(directory, env) {
  const project = env.CLOUDFLARE_PRODUCTION_PROJECT;
  if (
    !project ||
    !/^[a-z0-9](?:[a-z0-9-]{0,56}[a-z0-9])?$/.test(project) ||
    project === "interview-workbench-staging"
  )
    throw new Error("Set a separate production Pages project.");
  const origin = publicOrigin(env.IWB_PUBLIC_URL);
  const domain = new URL(origin).hostname;
  if (domain.endsWith(".pages.dev") && domain !== project + ".pages.dev")
    throw new Error("The Pages origin must match the production project.");

  // Bind names, contents and public settings to the output of the verification job.
  const hash = createHash("sha256").update(JSON.stringify([project, origin]));
  function visit(relative) {
    const path = resolve(directory, relative);
    const stat = lstatSync(path);
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort()) {
        if (/^(?:\.|_worker\.js$|_routes\.json$|_redirects$|functions$|wrangler\.)/i.test(name))
          throw new Error("Unexpected Pages configuration or server code in the static build.");
        visit(join(relative, name));
      }
    } else if (stat.isFile()) {
      hash.update(JSON.stringify([relative, stat.size])).update(readFileSync(path));
    } else {
      throw new Error("The static build must contain only regular files and directories.");
    }
  }
  visit("");
  const read = (file) => readFileSync(join(directory, file), "utf8");
  if (!read("404.html").trim() || !read("_headers").trim())
    throw new Error("Missing static Pages settings.");
  if (!read("index.html").includes(`<link rel="canonical" href="${origin}/"`))
    throw new Error("The production website has a different canonical origin.");
  if (
    !isDeepStrictEqual(JSON.parse(read("config.json")), { paymentMode: "sandbox" }) ||
    !isDeepStrictEqual(JSON.parse(read("practice/coach-config.json")), {})
  )
    throw new Error("Production must use the anonymous configuration.");
  return { project, domain, digest: hash.digest("hex") };
}

export async function publish(directory, env, request = fetch, run = spawnSync) {
  if (env.GITHUB_EVENT_NAME !== "workflow_dispatch" || env.GITHUB_REF !== "refs/heads/main")
    throw new Error("Production requires a manual run on main.");
  const { project, domain, digest } = verify(directory, env);
  if (digest !== env.IWB_VERIFIED_DIGEST) throw new Error("The verified build changed.");
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = env;
  if (!/^[a-f0-9]{32}$/.test(account) || !token?.trim())
    throw new Error("Missing production credentials.");

  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${project}`;
  async function get(path) {
    const response = await request(url + path, {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Could not verify the production project.");
    const { success, result } = await response.json();
    if (!success || !result) throw new Error("Invalid Cloudflare response.");
    return result;
  }
  const target = await get("");
  if (
    target.name !== project ||
    target.production_branch !== "main" ||
    target.source ||
    target.subdomain !== project + ".pages.dev"
  )
    throw new Error("Expected a production Direct Upload project on main.");
  if (domain !== target.subdomain) {
    const custom = await get("/domains/" + domain);
    if (custom.name !== domain || custom.status !== "active")
      throw new Error("The production domain is not active on this project.");
  }

  // Wrangler looks for Functions in its working directory, even with an explicit assets path.
  const cwd = mkdtempSync(join(tmpdir(), "iw-pages-"));
  try {
    const result = run(
      wrangler,
      ["pages", "deploy", directory, "--project-name", project, "--branch", "main"],
      {
        cwd,
        stdio: "inherit",
        env: {
          PATH: process.env.PATH,
          HOME: cwd,
          CI: "true",
          WRANGLER_SEND_METRICS: "false",
          CLOUDFLARE_ACCOUNT_ID: account,
          CLOUDFLARE_API_TOKEN: token,
        },
      },
    );
    if (result.status !== 0) throw new Error("Production upload failed.");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  if (process.argv[2] === "--verify") console.log(verify(assets, process.env).digest);
  else if (process.argv[2] === "--publish") await publish(assets, process.env);
  else throw new Error("Specify --verify or --publish.");
}
