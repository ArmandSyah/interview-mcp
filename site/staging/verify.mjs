import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { stagingConfig } from "./settings.mjs";

const get = (path) => readFile("dist-staging/" + path, "utf8");
const published = JSON.parse(await readFile("public/config.json", "utf8"));
const settings = stagingConfig(published, process.env.IWB_STAGING_CONFIG);
assert.deepEqual(JSON.parse(await get("config.json")), settings);
const account = JSON.parse(await get("practice/coach-config.json"));
if (account.project) {
  assert.equal(account.project, settings.supabaseUrl);
  assert.equal(account.publicKey, settings.publishableKey);
}
assert.deepEqual(JSON.parse(await get("_routes.json")), {
  version: 1,
  include: ["/api/examples", "/api/code-runs"],
  exclude: [],
});
const html = await get("index.html");
const releases = (page) =>
  [
    ...page.matchAll(
      /href="(https:\/\/github\.com\/ArmandSyah\/interview-mcp\/releases\/download\/[^"]+)"/g,
    ),
  ].map((match) => match[1]);
assert.deepEqual(releases(html), releases(await readFile("public/index.html", "utf8")));
assert(releases(html).some((link) => link.endsWith("SHA256SUMS.txt")));
assert(releases(html).some((link) => link.endsWith(".zip")));
assert(releases(html).some((link) => link.endsWith(".deb")));
for (const asset of [
  "auth-callback.html",
  "auth-callback.js",
  "_headers",
  "404.html",
  "practice/work-transfer.mjs",
  "practice/design/briefs.json",
  "practice/catalog.json",
  "demos/coding-prediction.webm",
  "demos/design-revision.webm",
])
  await access("dist-staging/" + asset);
console.log("Verified staging settings, function routing, callbacks, demos, installers, and checksums.");
