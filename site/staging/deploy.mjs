import { spawnSync } from "node:child_process";
import { project, branch } from "./settings.mjs";

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!/^[a-f0-9]{32}$/.test(account) || !token) throw new Error("Missing staging credentials.");

// Verify the target before uploading. The CLI must never create a project or deploy a production branch.
const response = await fetch(
  `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${project}`,
  {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  },
);
if (!response.ok) throw new Error("The staging project could not be verified.");
const { result } = await response.json();
if (
  result?.name !== project ||
  result.production_branch !== "main" ||
  branch === result.production_branch
)
  throw new Error("The project does not match the staging deployment settings.");
const upload = spawnSync(
  "staging/node_modules/.bin/wrangler",
  ["pages", "deploy", "dist-staging", "--project-name", project, "--branch", branch],
  { stdio: "inherit" },
);
if (upload.status !== 0) throw new Error("The staging upload failed.");
