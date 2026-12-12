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
