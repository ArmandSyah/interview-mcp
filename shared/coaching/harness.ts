// Both clients supply a validated, current run from their own grading service.
export type CoachCase = {
  index: number;
  passed: boolean;
  input: unknown[];
  inputText?: string;
  expected: unknown;
  expectedText?: string;
  error?: string | null;
};

export type Prediction = {
  runId: string;
  index: number;
  promptId: string;
  caseKey?: string;
  text: string;
  answered: boolean;
};

export type Comparison = { index: number; text: string; passed: boolean };
export type CoachStep<T extends CoachCase> =
  | { kind: "run"; reason: "missing" | "stale" }
  | { kind: "passed"; question: string; comparison?: Comparison }
  | {
      kind: "offer" | "predict" | "review";
      index: number;
      row: T;
      promptId: string;
      question: string;
      followup: string;
      comparison?: Comparison;
    };

function caseKey(row: CoachCase): string {
  // Keep exact integer tokens supplied by the browser runner.
  return JSON.stringify([
    row.inputText ?? JSON.stringify(row.input),
    row.expectedText ?? JSON.stringify(row.expected),
  ]);
}

export function nextCoachStep<T extends CoachCase>(
  questionId: string,
  runId: string,
  rows: T[],
  prediction?: Prediction | null,
  passingQuestion?: string,
): CoachStep<T> {
  if (!runId || !rows.length) return { kind: "run", reason: "stale" };
  const previous =
    prediction?.answered === true &&
    typeof prediction.text === "string" &&
    prediction.text.trim() &&
    prediction.runId !== runId
      ? rows.find(
          (row) =>
            row.index === prediction.index &&
            caseKey(row) === prediction.caseKey,
        )
      : undefined;
  const compared =
    previous && prediction
      ? {
          comparison: {
            index: previous.index,
            text: prediction.text,
            passed: previous.passed,
          },
        }
      : {};
  const row = rows.find((item) => !item.passed);
  if (!row) {
    return {
      kind: "passed",
      question: passingQuestion || "Which boundary case would you test next?",
      ...compared,
    };
  }

  let promptId = "intermediate-value";
  let question = "Which intermediate value would you check first?";
  let followup =
    "Trace the example to that step. Compare the value you find with your prediction.";
  if (row.error) {
    promptId = "first-failing-operation";
    question = "Which operation do you expect to fail first on this input?";
    followup =
      "Trace that operation with the example input. Compare the first error with your prediction.";
  } else if (questionId === "0002-peak-signal-window" && row.input[1] === 2) {
    promptId = "last-adjacent-pair";
    question = "Which adjacent pair did your loop inspect last?";
    followup =
      "Find your predicted pair in the input. Is there another pair after it?";
  }

  const bound =
    prediction?.runId === runId &&
    prediction.index === row.index &&
    prediction.promptId === promptId &&
    typeof prediction.text === "string" &&
    (prediction.caseKey === undefined || prediction.caseKey === caseKey(row));
  const kind = !bound
    ? "offer"
    : prediction.answered === true && prediction.text.trim()
      ? "review"
      : "predict";
  return {
    kind,
    index: row.index,
    row,
    promptId,
    question,
    followup,
    ...compared,
  };
}

export function startPrediction<T extends CoachCase>(
  step: CoachStep<T>,
  runId: string,
): Prediction {
  if (step.kind !== "offer" || !runId)
    throw new Error("Run the current draft before starting a prediction.");
  return {
    runId,
    index: step.index,
    promptId: step.promptId,
    caseKey: caseKey(step.row),
    text: "",
    answered: false,
  };
}

export const predictionLimit = 2000;

export function answerPrediction(
  prediction: Prediction,
  text: string,
): Prediction {
  if (typeof text !== "string" || !text.trim() || text.length > predictionLimit)
    throw new Error("Enter a prediction of 1 to 2,000 characters.");
  return { ...prediction, text: text.trim(), answered: true };
}

// Give the optional model the active workflow stage without copying a learner's prediction.
export function coachGuidance(step: CoachStep<CoachCase>): string {
  switch (step.kind) {
    case "run":
      return "Ask for a current run before interpreting a test result.";
    case "passed":
      return step.question;
    case "offer":
    case "predict":
      return `For case ${step.index + 1}, ask the learner: ${step.question}`;
    case "review":
      return `For case ${step.index + 1}, the learner saved a prediction. ${step.followup}`;
  }
}
