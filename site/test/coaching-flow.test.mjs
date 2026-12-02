import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { coachingStep, startPrediction, answerPrediction } from "../practice/coaching-flow.mjs";
import { loadSession } from "../practice/state.mjs";

const problem = JSON.parse(readFileSync(new URL("../practice/questions/0002-peak-signal-window.json", import.meta.url)));
const sample = problem.cases[0];
const row = { input: sample.input, expected: sample.expected, actual: 3, passed: false };
const otherRows = problem.cases.slice(1).map(({input, expected}) => ({ input, expected, actual: expected, passed: true }));
const report = [row, ...otherRows];
const run = { id: "run-one", revision: "revision-one", attemptId: "attempt-one", questionId: problem.id, language: "javascript" };
const draft = { attemptId: run.attemptId, revision: run.revision, run, report, hints: 0, stale: false };
const decide = session => coachingStep(problem, "javascript", session);

test("expected 7, returned 3: ask for one prediction, then compare it with the input", () => {
  const step = decide(draft);
  assert.deepEqual([step.kind, step.index, step.row.expected, step.row.actual], ["offer", 0, 7, 3]);
  assert.equal(step.question, "Which adjacent pair did your loop inspect last?");
  const prediction = { runId: run.id, index: step.index, promptId: step.promptId, text: "−1 and 4", answered: false };
  assert.equal(decide({ ...draft, prediction }).kind, "predict");
  const answered = { ...draft, prediction: { ...prediction, answered: true } };
  const before = structuredClone(answered);
  assert.match(decide(answered).followup, /pair after it/);
  assert.equal(decide(answered).kind, "review");
  assert.deepEqual(answered, before);
  assert.equal(decide({ ...answered, run: { ...run, id: "another-run" } }).kind, "offer");
});

test("offer a new run for missing, unbound, stale, or changed public results", () => {
  assert.deepEqual(decide({ ...draft, report: null }), { kind: "run", reason: "missing" });
  for (const session of [
    { ...draft, run: null }, { ...draft, stale: true }, { ...draft, revision: "edited" },
    { ...draft, run: { ...run, questionId: "other-question" } },
    { ...draft, run: { ...run, language: "python" } },
    { ...draft, run: { ...run, attemptId: "other-attempt" } },
    { ...draft, report: [] }, { ...draft, report: [{ ...row, expected: 8 }, ...otherRows] },
    { ...draft, report: [{ ...row, input: [[4, 3], 2] }, ...otherRows] },
  ]) assert.deepEqual(decide(session), { kind: "run", reason: "stale" });
});

test("execution errors ask about an operation and passing examples use the authored follow-up", () => {
  assert.equal(decide({ ...draft, report: [{ ...row, error: "TypeError" }, ...otherRows] }).promptId, "first-failing-operation");
  assert.deepEqual(decide({ ...draft, report: [{ ...row, actual: 7, passed: true }, ...otherRows] }),
    { kind: "passed", question: problem.followups[0] });
});

test("opening an earlier draft preserves its code, chat, hints, and public result", () => {
  const legacy = { code: "saved draft", hints: 1, question: "unfinished", chat: [{ role: "user", content: "Why?" }], report };
  globalThis.localStorage = { getItem: () => JSON.stringify(legacy) };
  try {
    const loaded = loadSession(problem, "javascript");
    for (const key of Object.keys(legacy)) assert.deepEqual(loaded[key], legacy[key]);
    assert.ok(loaded.attemptId && loaded.revision);
    assert.equal(loaded.stale, false);
    assert.deepEqual(decide(loaded), { kind: "run", reason: "stale" });
  } finally { delete globalThis.localStorage; }
});

test("compare the predicted example on a later run even when another example now fails first", () => {
  const original = { ...draft, report: report.map((r, index) => ({ ...r, passed: index !== 1 })) };
  const step = decide(original);
  const pending = startPrediction(step, run.id);
  assert.throws(() => answerPrediction(pending, " "), /prediction/);
  const prediction = answerPrediction(pending, "The window starts at zero.");
  const next = { ...draft, prediction, run: { ...run, id: "rerun", revision: "edited" }, revision: "edited" };
  const compared = decide(next);
  assert.equal(compared.index, 0);
  assert.deepEqual(compared.comparison, { index: 1, text: prediction.text, passed: true });
  assert.equal(decide({ ...next, stale: true }).comparison, undefined);
  const different = { ...next, prediction: { ...prediction, caseKey: "replaced example" } };
  assert.equal(decide(different).comparison, undefined);
});
