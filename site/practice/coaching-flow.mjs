import { exactJSONString, parseExactJSON } from "./runner/exact-json.mjs";
import { nextCoachStep } from "../../shared/coaching/harness.ts";
export { previousTitles } from "../../shared/coaching/previous-titles.ts";
export { mixedPractice, relatedQuestion, variants } from "../../shared/coaching/catalog.ts";
export { passingRuns, savePredictionOutcome, savePredictionRecord, coachGuidance, startPrediction, answerPrediction, predictionLimit } from "../../shared/coaching/harness.ts";

// Only the browser can verify a report against its current public question and draft.
export function coachingStep(problem, language, session) {
  const { report, run, prediction } = session;
  if (!report) return { kind: "run", reason: "missing" };
  if (session.stale || !run?.id || run.questionId !== problem.id || run.language !== language ||
      run.attemptId !== session.attemptId || run.revision !== session.revision ||
      (run.code !== undefined && run.code !== session.code) ||
      !Array.isArray(report) || report.length !== problem.cases.length) {
    return { kind: "run", reason: "stale" };
  }
  const matches = report.every((row, i) => row && typeof row.passed === "boolean" &&
    (row.inputText ?? exactJSONString(row.input)) === exactJSONString(problem.cases[i].input) &&
    (row.expectedText ?? exactJSONString(row.expected)) === exactJSONString(problem.cases[i].expected));
  if (!matches) return { kind: "run", reason: "stale" };
  return nextCoachStep(problem.id, run.id, report.map((row, index) => ({ ...row, index })), prediction, {count: session.passingRuns, followups: problem.followups, history: session.history}, row => {
    try {
      return {
        expected: problem.cases[row.index].expected,
        actual: row.actualText === undefined ? row.actual : parseExactJSON(row.actualText),
      };
    } catch {
      return {expected: undefined, actual: undefined};
    }
  });
}

// Use the same public case as the coach. A candidate must still confirm sharing.
export function interviewResult(problem, language, session) {
  if (typeof session.code !== "string" || session.run?.code !== session.code) return;
  const step = coachingStep(problem, language, session);
  if (step.kind === "run") return;
  const caseIndex = step.kind === "passed" ? 0 : step.index;
  const row = session.report[caseIndex];
  const example = problem.examples[caseIndex];
  const actual = row.error || (row.actualText ?? JSON.stringify(row.actual));
  if (!example || !actual || actual.length > 2048) return;
  return {
    caseIndex, input: example.input, expected: example.output, actual,
    outcome: row.error ? "execution_error" : row.passed ? "passed" : "wrong_answer",
  };
}
