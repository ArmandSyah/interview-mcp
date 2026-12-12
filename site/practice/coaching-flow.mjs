import { matchesExamples } from "./state.mjs";
import { parseExactJSON } from "./runner/exact-json.mjs";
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
      !matchesExamples(problem, report)) {
    return { kind: "run", reason: "stale" };
  }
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

// The interview form defaults to the first public example after a pass.
export function interviewResult(problem, language, session) {
  const step = coachingStep(problem, language, session);
  return publicResult(problem, session, step.kind === "passed" ? 0 : step.index);
}

// Chat follows the selected example. An author follow-up can refer to no particular input.
export function coachExample(problem, language, session) {
  return publicResult(problem, session, coachingStep(problem, language, session).index);
}

function publicResult(problem, session, caseIndex) {
  if (caseIndex === undefined || typeof session.code !== "string" || session.run?.code !== session.code) return;
  const row = session.report[caseIndex];
  const example = problem.examples[caseIndex];
  const actual = row.error || (row.actualText ?? JSON.stringify(row.actual));
  if (!example || ![example.input, example.output, actual].every(
    value => typeof value === "string" && value.trim() && value.length <= 2048,
  )) return;
  return {
    caseIndex, input: example.input, expected: example.output, actual,
    outcome: row.error ? "execution_error" : row.passed ? "passed" : "wrong_answer",
  };
}
