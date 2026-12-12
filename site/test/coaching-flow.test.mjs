import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { coachExample, interviewResult, coachingStep, startPrediction, answerPrediction, savePredictionRecord, savePredictionOutcome } from "../practice/coaching-flow.mjs";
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

test("a changed draft at the same revision cannot reuse a prediction or a passing result", () => {
  const code = "return 3";
  const prediction = answerPrediction(startPrediction(decide(draft), run.id), "−1 and 4");
  const saved = { ...draft, code, run: { ...run, code }, prediction };
  assert.equal(decide(saved).kind, "review");
  assert.equal(decide({ ...saved, run }).kind, "review", "Earlier runs lack a code snapshot.");
  const edited = { ...saved, code: "return 0" };
  assert.deepEqual(decide(edited), { kind: "run", reason: "stale" });
  const passed = report.map(item => ({ ...item, actual: item.expected, passed: true }));
  assert.deepEqual(decide({ ...edited, report: passed }), { kind: "run", reason: "stale" });
  assert.equal(decide(saved).kind, "review");
});

test("execution errors ask about an operation and passing examples use the authored follow-up", () => {
  assert.equal(decide({ ...draft, report: [{ ...row, error: "TypeError" }, ...otherRows] }).promptId, "first-failing-operation");
  assert.deepEqual(decide({ ...draft, report: [{ ...row, actual: 7, passed: true }, ...otherRows] }),
    { kind: "passed", index: 0, question: "Which pair in [2, -1, 4, 3] gives the sum 7, and when does your loop check it?" });
});

test("chat offers the example in the passing question and excludes unrelated reports", () => {
  const task = { ...problem, followups: ["How much extra space does your solution use?"] };
  const code = "return maximum";
  const session = {
    ...draft, code, run: { ...run, code },
    report: [{ ...row, actual: 7, passed: true }, ...otherRows],
  };
  for (const [i, index] of [0, 1, 2, undefined, 0].entries()) {
    const passed = { ...session, passingRuns: i + 1 };
    const example = coachExample(task, "javascript", passed);
    assert.equal(example?.caseIndex, index, "pass " + (i + 1));
    assert.equal(example?.input, task.examples[index]?.input);
    assert.equal(interviewResult(task, "javascript", passed).caseIndex, 0);
  }
  assert.equal(coachExample(task, "python", session), undefined);
  assert.equal(coachExample(task, "javascript", { ...session, code: "edited" }), undefined);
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

test("compare a moved example by input and expected value, including older saved predictions", () => {
  const prediction = answerPrediction(startPrediction(decide(draft), run.id), "I skipped the final pair.");
  const history = [];
  const original = { ...row, index: 0 };
  const record = example => savePredictionRecord(history, prediction, run.id, run.revision, example);
  const moved = { ...row, index: 1, actual: row.expected, passed: true };
  const rerun = (rows, saved = prediction, records = history) => coachingStep(
    { ...problem, cases: rows }, "javascript",
    { ...draft, run: { ...run, id: "rerun" }, report: rows, prediction: saved, history: records },
  );
  const legacy = { ...prediction, caseKey: undefined };
  const reordered = [otherRows[0], moved];
  record(original);
  for (const saved of [prediction, legacy]) {
    assert.deepEqual(rerun(reordered, saved).comparison, { index: 1, text: prediction.text, passed: true });
    for (const changed of [{...row, expected: 8}, {...row, input: [[2, 5], 2]}]) {
      const step = rerun([changed], saved);
      assert.equal(step.kind, "offer");
      assert.equal(step.comparison, undefined);
      savePredictionOutcome(history, saved, "wrong-case", "edited", {...changed, index: 0});
      assert.deepEqual(history[0].outcomes, []);
    }
    assert.equal(rerun([...reordered, moved], saved).comparison, undefined, "Two moved matches are ambiguous.");
  }
  assert.equal(rerun(reordered, legacy, []).comparison, undefined, "An index alone cannot identify a rerun.");
  savePredictionOutcome(history, prediction, "rerun", "edited", moved);
  savePredictionOutcome(history, prediction, "rerun", "edited", moved);
  assert.equal(history[0].index, 0);
  assert.deepEqual(history[0].outcomes, [{runId:"rerun", revision:"edited", passed:true, actual:"7"}]);
  const changedHistory = [];
  savePredictionRecord(changedHistory, prediction, run.id, run.revision, {...original, expected:8});
  assert.deepEqual(changedHistory, []);
});

test("use exact browser result types when choosing where to trace an array", () => {
  const wide = 9007199254740993n;
  const p = { id: "wide-array", cases: [{ input: [], expected: [wide, 2] }], followups: [] };
  const session = {
    ...draft, run: {...run, questionId: p.id},
    report: [{input: [], expected: [String(wide), 2], expectedText: "[9007199254740993,2]",
      actual: [String(wide), 3], actualText: "[9007199254740993,3]", passed: false}],
  };
  const decide = () => coachingStep(p, "javascript", session);
  assert.match(decide().question, /index 1 /);
  session.report[0].actualText = '["9007199254740993",3]';
  assert.match(decide().question, /index 0 /, "A string containing digits differs from an exact integer.");
  session.report[0].actualText = '[9007199254740992,3]';
  assert.match(decide().question, /index 0 /, "Do not round away a one-unit difference.");
  session.report[0].actualText = 'invalid';
  assert.equal(decide().promptId, "intermediate-value");
  assert.equal(session.report[0].expectedText, "[9007199254740993,2]");
});

test("preserve an earlier general prediction and choose a specific prompt on a new run", () => {
  const p = { id: "boolean-case", cases: [{input: [], expected: true}], followups: [] };
  const session = {
    ...draft, run: {...run, questionId: p.id},
    report: [{input: [], expected: true, actual: false, passed: false}],
    prediction: {runId: run.id, index: 0, promptId: "intermediate-value", text: "The flag is set", answered: true},
  };
  const step = coachingStep(p, "javascript", session);
  assert.equal(step.kind, "review");
  assert.equal(step.promptId, "intermediate-value");
  for (const [expected, actual, promptId] of [
    [true, false, "boolean-condition"], [[], [1], "empty-array"], [[1], [], "empty-array"],
    [[1,2,3], [1], "array-length"], [6, 5, "one-unit-difference"], [-10, -3, "numeric-result"],
    [false, 0, "intermediate-value"], [[{a:1}], [{a:2}], "intermediate-value"],
  ]) {
    const selected = coachingStep({...p, cases:[{input:[], expected}]}, "javascript", {
      ...session, run:{...session.run, id:"next"}, report:[{input:[], expected, actual, passed:false}],
    });
    assert.equal(selected.promptId, promptId);
  }
});

test("the negative bank example asks about valid window sums and preserves an older prediction", () => {
  const negativeReport = problem.cases.map(({ input, expected }, index) => ({
    input, expected, actual: index === 1 ? 0 : expected, passed: index !== 1,
  }));
  const state = { ...draft, report: negativeReport };
  const offered = decide(state);
  assert.equal(offered.index, 1);
  assert.equal(offered.promptId, "negative-window-sum");
  const prediction = answerPrediction(startPrediction(offered, run.id), "Zero is outside both valid sums.");
  const reviewed = decide({ ...state, prediction });
  assert.equal(reviewed.kind, "review");
  assert.match(reviewed.followup, /whether any window produced the zero/);
  const older = decide({ ...state, prediction: { ...prediction, promptId: "last-adjacent-pair" } });
  assert.equal(older.kind, "review");
  assert.equal(older.question, "Which adjacent pair did your loop inspect last?");
});

test("passing each public question rotates through its cases and authored questions without changing the report", () => {
  const catalog = JSON.parse(readFileSync(new URL("../practice/catalog.json", import.meta.url)));
  for (const {id} of catalog) {
    const item = JSON.parse(readFileSync(new URL("../practice/questions/" + id + ".json", import.meta.url)));
    const session = {...draft, run: {...run, questionId: id}, report: item.cases.map(c => ({...c, actual:c.expected, passed:true}))};
    const original = structuredClone(session);
    const questions = item.cases.map((_, index) => {
      const step = coachingStep(item, "javascript", {...session, passingRuns:index + 1});
      assert.equal(step.kind, "passed", id);
      assert.doesNotMatch(step.question, /undefined|boundary case would you test/, id);
      return step.question;
    });
    assert.notEqual(questions[0], questions[1], id);
    for (const [index, prompt] of item.followups.entries()) {
      const passingRuns = item.cases.length + index + 1;
      assert.equal(coachingStep(item, "javascript", {...session, passingRuns}).question, prompt, id);
    }
    assert.deepEqual(session, original, id);
  }
});

test("passing prompts use the current case after the examples change", () => {
  for (const [id, input, expected, match] of [
    ["0002-peak-signal-window", [[4, 6, 3], 2], 10, /Which pair in \[4, 6, 3\] gives the sum 10/],
    ["0008-alert-leaderboard", [[[87, 6], [87, 4]], 2], [4, 6], /IDs 6 and 4 both score 87/],
  ]) {
    const current = { ...problem, id, cases: [{ input, expected }] };
    const session = { ...draft, run: { ...run, questionId: id }, report: [
      { input, expected, passed: true, actual: expected },
    ] };
    assert.match(coachingStep(current, "javascript", session).question, match);
  }
});

test("share the first failed public example only for the current draft", () => {
  const code = "return 0";
  const session = {
    ...draft, code, run: {...run, code},
    report: [{...row, passed: true, actual: 7}, {...otherRows[0], passed: false, actual: 0}, otherRows[1]],
  };
  const pick = overrides => interviewResult(problem, "javascript", {...session, ...overrides});
  assert.deepEqual(pick(), {
    caseIndex: 1, input: problem.examples[1].input, expected: problem.examples[1].output,
    actual: "0", outcome: "wrong_answer",
  });
  const second = fields => pick({report: [session.report[0], {...session.report[1], ...fields}, session.report[2]]});
  assert.equal(second({error: "TypeError"}).outcome, "execution_error");
  assert.equal(second({actualText: "9007199254740993"}).actual, "9007199254740993");
  assert.equal(second({passed: true, actual: -6}).caseIndex, 0);
  assert.equal(second({expected: 21}), undefined);
  assert.equal(second({error: "x".repeat(2049)}), undefined);
  assert.equal(second({error: "  "}), undefined);
  assert.equal(second({actualText: 3}), undefined);
  for (const field of ["input", "output"]) {
    const oversized = structuredClone(problem);
    oversized.examples[1][field] = "x".repeat(2049);
    assert.equal(interviewResult(oversized, "javascript", session), undefined);
  }
  for (const change of [{code: "return 42"}, {revision: "edited"}, {stale: true}, {run: null},
    {attemptId: "new"}, {report: null}, {report: [row]}]) assert.equal(pick(change), undefined);
});
