import { exactJSONString } from "./runner/exact-json.mjs";

// This decision uses only the public question and one saved question/language session.
export function coachingStep(problem, language, session) {
  const { report, run, prediction } = session;
  if (!report) return { kind: "run", reason: "missing" };
  if (session.stale || !run?.id || run.questionId !== problem.id || run.language !== language ||
      run.attemptId !== session.attemptId || run.revision !== session.revision ||
      !Array.isArray(report) || report.length !== problem.cases.length) {
    return { kind: "run", reason: "stale" };
  }
  // A published example may change while an older draft remains on the device.
  const matches = report.every((row, i) => row && typeof row.passed === "boolean" &&
    (row.inputText ?? exactJSONString(row.input)) === exactJSONString(problem.cases[i].input) &&
    (row.expectedText ?? exactJSONString(row.expected)) === exactJSONString(problem.cases[i].expected));
  if (!matches) return { kind: "run", reason: "stale" };
  const index = report.findIndex(row => !row.passed);
  if (index < 0) return { kind: "passed", question: problem.followups[0] || "Which boundary case would you test next?" };

  const row = report[index];
  let promptId = "intermediate-value";
  let question = "Which intermediate value would you check first?";
  let followup = "Trace the example to that step. Compare the value you find with your prediction.";
  if (row.error) {
    promptId = "first-failing-operation";
    question = "Which operation do you expect to fail first on this input?";
    followup = "Trace that operation with the example input. Compare the first error with your prediction.";
  } else if (problem.id === "0002-peak-signal-window" && problem.cases[index].input[1] === 2) {
    promptId = "last-adjacent-pair";
    question = "Which adjacent pair did your loop inspect last?";
    followup = "Find your predicted pair in the input. Is there another pair after it?";
  }
  const bound = prediction?.runId === run.id && prediction.index === index && prediction.promptId === promptId;
  const kind = !bound ? "offer" : prediction.answered ? "review" : "predict";
  return { kind, index, row, promptId, question, followup };
}
