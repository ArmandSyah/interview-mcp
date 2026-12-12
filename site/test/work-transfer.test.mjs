import assert from "node:assert/strict";
import { test } from "node:test";
import { exportWork, importWork } from "../practice/work-transfer.mjs";

function storage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i],
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}
const coding = "interview-workbench:practice:v1:";
const question = "0002-peak-signal-window";
const key = coding + question + "/rust";
const design = "iw.design.v1.design-link-aliases";
const catalog = {
  coding: new Map([[question, { caseCount: 1 }]]),
  design: new Set(["design-link-aliases"]),
};
const solution = {
  code: "fn main() {}",
  hints: 1,
  report: [{ input: [1], expected: 2, actual: 2, passed: true }],
  customInput: "[3]",
  customRun: { code: "fn main() {}", revision: "a", input: "[3]", output: "7" },
  revision: "a",
  attemptId: "b",
  run: {
    id: "c",
    code: "fn main() {}",
    attemptId: "b",
    revision: "a",
    language: "rust",
    questionId: question,
  },
};
const diagram = {
  nodes: [{ id: "a", kind: "Service", name: "API" }],
  edges: [],
  notes: { api: "GET /id" },
  hints: 1,
  guide: {
    index: 1,
    checks: {
      scope: {
        answer: "answer",
        revision: "aa",
        graph: null,
        feedback: { observation: "ok", question: "next" },
      },
    },
  },
};
test("portable records survive round trips and omit accounts, hosted answers and chat", () => {
  const original = storage();
  original.setItem("sb-project-auth-token", "private-session");
  original.setItem(
    key,
    JSON.stringify({
      ...solution,
      hostedTurns: ["private-turn"],
      chat: ["private-chat"],
      extra: "private-field",
    }),
  );
  original.setItem(design, JSON.stringify(diagram));
  original.setItem(
    design + ".checkpoint.one",
    JSON.stringify({ id: "one", label: "v1", time: 100, draft: diagram }),
  );
  original.setItem(coding + "last", question + "/rust");
  original.setItem(
    coding + "resume",
    JSON.stringify({ kind: "design", id: "design-link-aliases", title: "Test", action: "Open studio" }),
  );
  const { file, skipped } = exportWork(original, catalog);
  assert.equal(skipped, 0);
  assert(!JSON.stringify(file).includes("private"));
  const target = storage();
  assert.equal(importWork(target, file, catalog).copied, 5);
  assert.deepEqual(JSON.parse(target.getItem(key)), solution);
  assert.deepEqual(JSON.parse(target.getItem(design)), diagram);
  target.setItem(key, JSON.stringify({ code: "revised" }));
  const reverse = exportWork(target, catalog).file;
  assert.deepEqual(importWork(original, reverse, catalog), {
    copied: 0,
    unchanged: 4,
    conflicts: 1,
    failed: 0,
    unavailable: 0,
  });
  assert.equal(JSON.parse(original.getItem(key)).code, solution.code);
});
test("validate the entire file before copying, including identifiers and diagram links", () => {
  const source = storage();
  source.setItem(key, JSON.stringify(solution));
  const { file } = exportWork(source, catalog);
  for (const extra of [
    { key: "sb-any", value: "session" },
    { key: design, value: { ...diagram, notes: { data: 2 } } },
    { key: design, value: { ...diagram, edges: [{ id: "b", from: "a", to: "missing", label: "X" }] } },
    { key: design + ".checkpoint.two", value: { id: "one", time: 1, label: "a", draft: diagram } },
    { key: coding + question + "/invalid", value: solution },
    { key: design, value: { ...diagram, guide: { index: 7, checks: {} } } },
    { key: coding + question + "/python", value: solution },
    { key: coding + question + "/python", value: { code: "", previousRun: solution } },
    file.records[0],
  ]) {
    const target = storage();
    assert.throws(() => importWork(target, { ...file, records: [...file.records, extra] }, catalog));
    assert.equal(target.length, 0);
  }
});
test("a changed example count requires another run and missing questions do not block rollback", () => {
  const source = storage();
  source.setItem(key, JSON.stringify(solution));
  source.setItem(design, JSON.stringify(diagram));
  const { file } = exportWork(source, catalog);
  const target = storage();
  const result = importWork(target, file, {
    coding: new Map([[question, { caseCount: 3 }]]),
    design: new Set(),
  });
  assert.equal(result.unavailable, 1);
  assert.equal(JSON.parse(target.getItem(key)).stale, true);
  target.setItem = () => {
    throw new Error("Quota");
  };
  assert.equal(importWork(target, file, catalog).failed, 1);
});

test("transfer preserves earlier results and coach progress without copying private fields", () => {
  const original = storage();
  const earlier = { ...solution.run, id: "first", code: "old draft", revision: "old" };
  const earlierCustom = { ...solution.customRun, code: "old draft", revision: "old", stdout: "trace" };
  const history = [{
    runId: "first", revision: "old", index: 0, text: "My result is one too small.",
    input: "[1]", expected: "2", original: "1",
    outcomes: [{ runId: "c", revision: "a", passed: true, actual: "2" }],
  }];
  original.setItem(key, JSON.stringify({
    ...solution, passingRuns: 3, history,
    previousRun: { run: { ...earlier, token: "private-token" }, report: solution.report },
    previousCustomRun: { ...earlierCustom, chat: "private-chat" },
  }));
  const {file, skipped} = exportWork(original, catalog);
  assert.equal(skipped, 0);
  assert(!JSON.stringify(file).includes("private"));
  const target = storage();
  assert.equal(importWork(target, file, catalog).copied, 1);
  const saved = JSON.parse(target.getItem(key));
  assert.deepEqual(saved.previousRun, { run: earlier, report: solution.report });
  assert.deepEqual(saved.previousCustomRun, earlierCustom);
  assert.deepEqual(saved.history, history);
  assert.equal(saved.passingRuns, 3);
  assert.equal(importWork(target, file, catalog).unchanged, 1);
  saved.previousCustomRun.stdout = "different trace";
  target.setItem(key, JSON.stringify(saved));
  assert.equal(importWork(original, exportWork(target, catalog).file, catalog).conflicts, 1);
  assert.equal(JSON.parse(original.getItem(key)).previousCustomRun.stdout, "trace");
});

test("older results transfer without a copy of the code from the run", () => {
  const source = storage();
  const target = storage();
  const older = structuredClone(solution);
  delete older.run.code;
  older.previousRun = { run: { ...older.run, id: "prior" }, report: older.report };
  source.setItem(key, JSON.stringify(older));
  const { file, skipped } = exportWork(source, catalog);
  assert.equal(skipped, 0);
  assert.equal(importWork(target, file, catalog).copied, 1);
  assert.deepEqual(JSON.parse(target.getItem(key)), older);
});
