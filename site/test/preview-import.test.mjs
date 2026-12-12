import test from "node:test";
import assert from "node:assert/strict";
import { previewRecords, importPreview } from "../practice/preview-import.mjs";

const coding = "iw.friends.practice.v1:";
const design = "iw.friends.design.v1.design-link-aliases";
const current = "interview-workbench:practice:v1:";
const question = "0001-category-burst-window/javascript";
const draft = {nodes: [], edges: [], notes: {requirements: "notes"}, guide: {index: 3}};
const originals = {
  [coding + question]: JSON.stringify({code: "preview", history: [1], hints: 1, report: [{passed: true}]}),
  [coding + "last"]: question,
  [coding + "resume"]: JSON.stringify({kind: "design", id: "design-link-aliases", title: "Design", action: "Continue"}),
  [design]: JSON.stringify(draft),
  [design + ".checkpoint.abc"]: JSON.stringify({id: "abc", draft}),
};
function storage(values) {
  return {
    get length() { return Object.keys(values).length; },
    key: i => Object.keys(values)[i],
    getItem: key => values[key] ?? null,
    setItem: (key, value) => { values[key] = value; },
  };
}

test("import preserves complete sessions, notes, progress, checkpoints and all originals", () => {
  const db = storage({...originals, "some-account": "private", [coding + "other"]: "unknown"});
  const records = previewRecords(db);
  assert.equal(records.length, 5);
  assert.deepEqual(importPreview(db, records), {copied: 5, conflicts: 0, failed: 0, unchanged: 0});
  for (const [key, value] of Object.entries(originals)) {
    assert.equal(db.getItem(key), value);
    assert.equal(db.getItem(key.replace(coding, current).replace("iw.friends.", "iw.")), value);
  }
  assert.deepEqual(importPreview(db, records), {copied: 0, conflicts: 0, failed: 0, unchanged: 5});
});

test("a new save during the offer, an invalid record and a full disk leave both versions intact", () => {
  const db = storage({...originals, [coding + "resume"]: "{"});
  const records = previewRecords(db);
  db.setItem(current + question, "existing draft");
  db.setItem("iw.design.v1.design-link-aliases", "existing notes");
  db.setItem = () => { throw new Error("quota exceeded"); };
  assert.deepEqual(importPreview(db, records), {copied: 0, conflicts: 2, failed: 3, unchanged: 0});
  assert.equal(db.getItem(current + question), "existing draft");
  assert.equal(db.getItem("iw.design.v1.design-link-aliases"), "existing notes");
  assert.equal(db.getItem(coding + question), originals[coding + question]);
  assert.equal(db.getItem(design), originals[design]);
});
