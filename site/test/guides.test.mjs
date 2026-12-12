import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { publishGuides } from "../publish-guides.mjs";

const coding = "0002-peak-signal-window";
const design = "design-request-admission";
const sliding = "guides/sliding-window/";
const limit = "guides/rate-limiter/";
const catalog = () => ({
  coding: [{ id: coding, tier: "free" }],
  design: [{ id: design, tier: "free" }],
});

async function destination(t) {
  const root = await mkdtemp(join(tmpdir(), "iw-guides-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("both guides explain a catalog example and link to the question under either host path", async t => {
  const root = await destination(t);
  assert.deepEqual(await publishGuides(root, catalog()), [sliding, limit]);
  const question = JSON.parse(await readFile(new URL(`../practice/questions/${coding}.json`, import.meta.url)));
  const designs = JSON.parse(await readFile(new URL("../practice/design/briefs.json", import.meta.url)));
  const example = question.cases.find(row => JSON.stringify(row.input) === "[[-4,-2,-7],2]");
  assert.equal(example?.expected, -6);
  assert.match(designs.find(q => q.id === design).brief_md, /100 requests per second/);
  for (const [path, target, answer] of [
    [sliding, `practice/#${coding}/python`, "−6 is greater than −9"],
    [limit, `practice/design/#${design}`, "200 requests in 20 milliseconds"],
  ]) {
    const html = await readFile(join(root, path, "index.html"), "utf8");
    assert.ok(html.includes(answer), path);
    assert.equal(html.match(/<h1>/g)?.length, 1);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    assert.doesNotMatch(html, /<script|<form|(?:src|href)="https?:/);
    const link = html.match(/<a class="open" href="([^"]+)">/)[1];
    for (const base of ["https://example.org/", "https://example.org/interview-mcp/"]) {
      assert.equal(new URL(link, base + path).href, base + target);
    }
  }
});

test("changing access or removing a question removes its guide on the next partial build", async t => {
  const root = await destination(t);
  const bank = catalog();
  await publishGuides(root, bank);
  bank.design[0].tier = "pro";
  assert.deepEqual(await publishGuides(root, bank), [sliding]);
  assert.deepEqual((await readdir(join(root, "guides"))).sort(), ["guide.css", "sliding-window"]);
  bank.coding[0].tier = "pro";
  bank.design[0].tier = "free";
  assert.deepEqual(await publishGuides(root, bank), [limit]);
  assert.deepEqual((await readdir(join(root, "guides"))).sort(), ["guide.css", "rate-limiter"]);
  bank.design = [{ id: "design-link-aliases", tier: "free" }];
  assert.deepEqual(await publishGuides(root, bank), []);
  assert.deepEqual(await readdir(root), []);
});
