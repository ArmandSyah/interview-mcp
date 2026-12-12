import assert from "node:assert/strict";
import test from "node:test";
import { catalogWithPlans, readCatalog } from "../../shared/question-plans.mjs";

const secret = {description:"private", brief_md:"private", hints:["private"], cases:["private"]};
const questions = {
  coding:[{id:"0001-example", title:"Coding", topics:["array"], ...secret}],
  design:[{id:"design-example", title:"Design", tags:["cache"], ...secret}],
};

test("both kinds of question require an explicit tier and preserve only public metadata for Pro", () => {
  const assignments = {coding:{"0001-example":"pro"}, design:{"design-example":"pro"}};
  const catalog = catalogWithPlans(assignments, questions);
  assert.equal(catalog.coding[0].title, "Coding");
  assert.equal(catalog.design[0].tier, "pro");
  assert.doesNotMatch(JSON.stringify(catalog), /private/);
  for (const kind of ["coding","design"]) {
    assert.throws(() => catalogWithPlans({...assignments,[kind]:{}},questions), /Reconcile/);
    const invalid = {[questions[kind][0].id]:"auto"};
    assert.throws(() => catalogWithPlans({...assignments,[kind]:invalid},questions), /Choose free or pro/);
  }
});

test("the published catalogs have an access choice for every question", () => {
  for (const catalog of Object.values(readCatalog())) {
    assert.ok(catalog.length);
    assert.ok(catalog.every(q => ["free","pro"].includes(q.tier)));
  }
});

test("the public studio excludes Pro answers and loads them only with an authorized question", async () => {
  const { build } = await import("esbuild");
  const { fileURLToPath } = await import("node:url");
  const { publicDesignAssets } = await import("../../shared/question-plans.mjs");
  const { guidedStages } = await import("../../shared/design/guided.mjs");
  const { default: designs } = await import("../practice/design/briefs.json", {with:{type:"json"}});
  const pro = designs.find(q => q.id === "design-request-admission");
  const free = designs.find(q => q.id === "design-link-aliases");
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../../shared/design/guided.mjs", import.meta.url))],
    bundle: true, write: false, format: "esm",
    plugins: [publicDesignAssets([{id:pro.id, tier:"pro"}, {id:free.id, tier:"free"}])],
  });
  const code = outputFiles[0].text;
  const guidance = {};
  for (const [key, name] of Object.entries({
    check:"interview-checks", example:"stage-examples", prediction:"predictions", trace:"original-traces",
  })) {
    const { default: data } = await import("../../shared/design/" + name + ".json", {with:{type:"json"}});
    guidance[key] = data[pro.id];
    for (const value of Object.values(guidance[key])) {
      if (typeof value === "string") assert.ok(!code.includes(value), key + " leaked " + value);
    }
  }
  const studio = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  assert.deepEqual(studio.guidedStages(free), guidedStages(free));
  assert.equal(studio.guidedStages(pro).at(-1).prediction, undefined);
  assert.deepEqual(studio.guidedStages({...pro, guidance}), guidedStages(pro));
});
