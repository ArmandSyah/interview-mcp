import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { publishDiscovery } from "../publish-discovery.mjs";
import { publishSamples } from "../publish-samples.mjs";

test("only public pages, free questions and their recordings appear in search and link previews", async t => {
  const root = await mkdtemp(join(tmpdir(), "iw-discovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const read = file => readFile(join(root, file), "utf8");
  for (const file of ["practice/index.html", "practice/design/index.html"])
    await cp(new URL("../" + file, import.meta.url), join(root, file));
  const coding = { id: "0002-peak-signal-window", tier: "free" };
  const design = { id: "design-link-aliases", tier: "free" };
  const limiter = { id: "design-request-admission", tier: "free" };
  const catalog = { coding: [coding], design: [design, limiter] };
  const publicUrl = "https://workbench.pages.dev/";
  const build = async options => {
    await publishSamples(root, catalog, { production: !!options.publicUrl });
    await publishDiscovery(root, catalog, options);
  };
  await build({});
  assert.match(await read("sitemap.xml"), /armandsyah.github.io\/interview-mcp\/practice\//);
  await assert.rejects(read("robots.txt"), { code: "ENOENT" });
  await build({publicUrl});
  const pages = ["", "practice/", "practice/design/", "demos/", "guides/sliding-window/", "guides/rate-limiter/"];
  assert.deepEqual(Array.from((await read("sitemap.xml")).matchAll(/<loc>([^<]+)/g), m => m[1]), pages.map(path => publicUrl + path));
  assert.ok((await read("robots.txt")).includes(publicUrl + "sitemap.xml"));
  for (const page of pages) {
    const html = await read(page + "index.html");
    assert.equal(html.match(/rel="canonical"/g)?.length, 1);
    assert.ok(html.includes(`rel="canonical" href="${publicUrl + page}"`), page);
    assert.ok(html.includes(`property="og:url" content="${publicUrl + page}"`), page);
    assert.match(html, /property="og:description" content="[^"]+"/);
  }
  assert.doesNotMatch(await read("index.html"), /account-open|checkout|sign in|Paddle/i);
  coding.tier = design.tier = "pro";
  await build({publicUrl});
  assert.doesNotMatch(await read("sitemap.xml"), /demos|sliding-window/);
  assert.doesNotMatch(await read("index.html"), /demos|sliding-window|og:image/);
  assert.match(await read("index.html"), /guides\/rate-limiter/);
  await assert.rejects(read("guides/sliding-window/index.html"), {code:"ENOENT"});
  await assert.rejects(read("demos/index.html"), {code:"ENOENT"});
  await build({staging: true});
  await assert.rejects(read("sitemap.xml"), {code:"ENOENT"});
  await assert.rejects(read("robots.txt"), {code:"ENOENT"});
  assert.doesNotMatch(await read("practice/index.html"), /canonical|property="og:/);
  assert.match(await read("guides/rate-limiter/index.html"), /100 API servers/);
});
