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
      !Array.isArray(report) || report.length !== problem.cases.length) {
    return { kind: "run", reason: "stale" };
  }
  const matches = report.every((row, i) => row && typeof row.passed === "boolean" &&
    (row.inputText ?? exactJSONString(row.input)) === exactJSONString(problem.cases[i].input) &&
    (row.expectedText ?? exactJSONString(row.expected)) === exactJSONString(problem.cases[i].expected));
  if (!matches) return { kind: "run", reason: "stale" };
  return nextCoachStep(problem.id, run.id, report.map((row, index) => ({ ...row, index })), prediction, {count: session.passingRuns, followups: problem.followups}, row => {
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
