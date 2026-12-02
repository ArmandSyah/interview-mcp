// Both clients supply a validated, current run from their own grading service.
export type CoachCase = {
  index: number;
  passed: boolean;
  input: unknown[];
  inputText?: string;
  expected: unknown;
  actual?: unknown;
  actualText?: string;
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

type Prompt = { promptId: string; question: string; followup: string };

const generalPrompt: Prompt = {
  promptId: "intermediate-value",
  question: "Which intermediate value would you check first?",
  followup:
    "Trace the example to that step. Compare the value you find with your prediction.",
};

function comparableNumber(value: unknown): value is number | bigint {
  return (
    typeof value === "bigint" ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      (!Number.isInteger(value) || Number.isSafeInteger(value)))
  );
}

// Return undefined when an unsupported value prevents us from naming the first mismatch.
function sameEntry(left: unknown, right: unknown): boolean | undefined {
  if (comparableNumber(left) && comparableNumber(right)) {
    if (typeof left === typeof right) return left === right;
    if (
      (typeof left === "number" && !Number.isInteger(left)) ||
      (typeof right === "number" && !Number.isInteger(right))
    )
      return false;
    return BigInt(left) === BigInt(right);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) {
      const equal = sameEntry(left[i], right[i]);
      if (equal !== true) return equal;
    }
    return true;
  }
  if (
    [left, right].every(
      (value) =>
        value === null ||
        typeof value === "string" ||
        typeof value === "boolean" ||
        comparableNumber(value),
    )
  )
    return left === right;
  return undefined;
}

function resultPrompt(expected: unknown, actual: unknown): Prompt {
  if (
    typeof expected === "boolean" &&
    typeof actual === "boolean" &&
    expected !== actual
  ) {
    return {
      promptId: "boolean-condition",
      question: `The expected answer is ${expected}. Which condition in this input supports that answer?`,
      followup:
        "Evaluate that condition on this input. Compare its value with the condition that controls your return.",
    };
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      if (!expected.length || !actual.length) {
        return {
          promptId: "empty-array",
          question: expected.length
            ? "Which part of the input should produce the first returned value?"
            : "Why should this input produce an empty result?",
          followup:
            "Trace the decision that produces the first value in the nonempty result. Does that decision match the question?",
        };
      }
      return {
        promptId: "array-length",
        question: `The expected array has ${expected.length} entries. Your code returned ${actual.length}. What determines how many entries this input should return?`,
        followup:
          "Write down the expected entries in order. Compare them with the entries your code produced.",
      };
    }
    for (let i = 0; i < expected.length; i++) {
      const equal = sameEntry(expected[i], actual[i]);
      if (equal === undefined) break;
      if (!equal)
        return {
          promptId: "first-array-difference",
          question: `The first difference is at index ${i} (counting from zero). Which value should this input produce there?`,
          followup: `Trace how the value at index ${i} gets into the returned array. Where does it first differ from your prediction?`,
        };
    }
  }
  if (
    comparableNumber(expected) &&
    comparableNumber(actual) &&
    sameEntry(expected, actual) === false
  ) {
    if (
      (typeof expected === "bigint" || Number.isInteger(expected)) &&
      (typeof actual === "bigint" || Number.isInteger(actual))
    ) {
      const difference = BigInt(actual) - BigInt(expected);
      if (difference === 1n || difference === -1n)
        return {
          promptId: "one-unit-difference",
          question: `The return is one ${difference > 0n ? "above" : "below"} the expected value. Which step would you trace to explain that one-unit difference?`,
          followup:
            "Work through the input to that step. Compare its value with your prediction before tracing the rest.",
        };
    }
    return {
      promptId: "numeric-result",
      question: `Your return is ${actual > expected ? "greater" : "less"} than the expected value. What result do you get if you apply the question's rule to this input by hand?`,
      followup:
        "Compare your hand calculation with the value your code returns. Which earlier value would explain the difference?",
    };
  }
  return generalPrompt;
}

export function nextCoachStep<T extends CoachCase>(
  questionId: string,
  runId: string,
  rows: T[],
  prediction?: Prediction | null,
  passingQuestion?: string,
  readValues: (row: T) => { expected: unknown; actual: unknown } = (row) => ({
    expected: row.expectedText === undefined ? row.expected : undefined,
    actual: row.actualText === undefined ? row.actual : undefined,
  }),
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

  const currentPrediction =
    prediction?.runId === runId &&
    prediction.index === row.index &&
    typeof prediction.text === "string" &&
    (prediction.caseKey === undefined || prediction.caseKey === caseKey(row));
  const readings = questionId === "0002-peak-signal-window" && Array.isArray(row.input);
  const values = readValues(row);
  let prompt: Prompt;
  if (row.error) {
    prompt = {
      promptId: "first-failing-operation",
      question: "Which operation do you expect to fail first on this input?",
      followup:
        "Trace that operation with the example input. Compare the first error with your prediction.",
    };
  } else if (
    readings && Number.isInteger(row.input[1]) &&
    comparableNumber(values.expected) && values.expected < 0 &&
    (values.actual === 0 || values.actual === 0n) &&
    !(currentPrediction && prediction.promptId === "last-adjacent-pair")
  ) {
    prompt = {
      promptId: "negative-window-sum",
      question: `Predict the largest sum you can get from exactly ${row.input[1]} consecutive readings.`,
      followup:
        "If every possible sum is negative, return the one closest to zero. Check whether any window produced the zero in your run.",
    };
  } else if (
    readings && row.input[1] === 2
  ) {
    prompt = {
      promptId: "last-adjacent-pair",
      question: "Which adjacent pair did your loop inspect last?",
      followup:
        "Find your predicted pair in the input. Is there another pair after it?",
    };
  } else if (
    currentPrediction &&
    prediction.promptId === generalPrompt.promptId
  ) {
    // Reopening a prediction created by an earlier version must show its original question.
    prompt = generalPrompt;
  } else {
    prompt = resultPrompt(values.expected, values.actual);
  }
  const bound = currentPrediction && prediction.promptId === prompt.promptId;
  const kind = !bound
    ? "offer"
    : prediction.answered === true && prediction.text.trim()
      ? "review"
      : "predict";
  return {
    kind,
    index: row.index,
    row,
    ...prompt,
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

export type PredictionRecord = {
  runId: string; revision: string; index: number; text: string;
  input: string; expected: string; original: string;
  outcomes: Array<{runId: string; revision: string; passed: boolean; actual: string}>;
};
export function savePredictionRecord(history: PredictionRecord[], prediction: Prediction | undefined,
  runId: string | undefined, revision: string | undefined, row: CoachCase | undefined): void {
  if (!prediction?.answered || !row || !runId || !revision || prediction.runId !== runId ||
      history.some(item => item.runId === runId) || prediction.index !== row.index) return;
  history.push({runId, revision, index: row.index, text: prediction.text, outcomes: [],
    input: row.inputText ?? JSON.stringify(row.input), expected: row.expectedText ?? JSON.stringify(row.expected),
    original: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")});
}
export function savePredictionOutcome(history: PredictionRecord[], prediction: Prediction, runId: string,
  revision: string, row: CoachCase): void {
  const item = history.find(item => item.runId === prediction.runId);
  if (!item || item.index !== row.index || item.outcomes.some(outcome => outcome.runId === runId)) return;
  item.outcomes.push({runId, revision, passed: row.passed,
    actual: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")});
}

// Prefer questions that share the most distinct bank tags. Break ties by question ID.
export function relatedQuestion<T extends { id: string }>(
  problem: T,
  catalog: T[],
  tags: (p: T) => string[],
): T | undefined {
  const originalTags = new Set(tags(problem));
  let best: T | undefined;
  let bestCount = 0;
  for (const candidate of catalog) {
    if (candidate.id === problem.id) continue;
    const commonTags = new Set(tags(candidate).filter(tag => originalTags.has(tag)));
    if (commonTags.size > bestCount ||
        (best && commonTags.size === bestCount && candidate.id < best.id)) {
      best = candidate;
      bestCount = commonTags.size;
    }
  }
  return best;
}
