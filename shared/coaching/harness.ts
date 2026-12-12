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
  | { kind: "passed"; question: string; index?: number; comparison?: Comparison }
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

// A saved pass without a counter predates the rotation and counts as the first run.
export function passingRuns(count: unknown, previousPassed: boolean): number {
  return typeof count === "number" && Number.isSafeInteger(count) && count > 0
    ? count
    : Number(previousPassed);
}

type PassingContext = { count?: number; followups?: string[] };

function passingStep(questionId: string, rows: CoachCase[], context: PassingContext) {
  const prompts = context.followups ?? [];
  const position = (passingRuns(context.count, true) - 1) % (rows.length + prompts.length);
  if (position >= rows.length) return { question: prompts[position - rows.length] };
  const row = rows[position];
  return { question: passingQuestion(questionId, row), index: row.index };
}

function passingQuestion(questionId: string, row: CoachCase): string {
  const input = row.inputText ?? JSON.stringify(row.input);
  const output = row.expectedText ?? JSON.stringify(row.expected);
  // Use only values from the graded case. Never ship worked answers inside the coach.
  const [values, size] = row.input;
  if (questionId === "0008-alert-leaderboard" && Array.isArray(values) && Array.isArray(row.expected)) {
    const [first, second] = row.expected;
    const a = values.findIndex(pair => pair?.[1] === first);
    const b = values.findIndex(pair => pair?.[1] === second);
    if (a === values.length - 1 && b >= 0 && b < a && values[a][0] === values[b][0])
      return `IDs ${second} and ${first} both score ${values[a][0]}. Why does ID ${first} come first even though it arrives last?`;
    if (values.length === 2 && typeof size === "number" && size > values.length && a >= 0 && b >= 0)
      return `With k = ${size}, ID ${values[0][1]} scores ${values[0][0]} and ID ${values[1][1]} scores ${values[1][0]}. Why does the result contain just [${first}, ${second}]?`;
  }
  if (questionId === "0002-peak-signal-window" && size === 2 && Array.isArray(values) && input.length <= 100) {
    const readings = "[" + values.join(", ") + "]";
    return Number(output) < 0
      ? `For ${readings}, why would a starting maximum of zero miss the best pair?`
      : `Which pair in ${readings} gives the sum ${output}, and when does your loop check it?`;
  }
  const example = input.length <= 100 ? `the input ${input}` : `case ${row.index + 1}`;
  if (output === "[]") return `Why does ${example} produce an empty list?`;
  if (output === "true" || output === "false")
    return `Which condition makes your code return ${output} for ${example}?`;
  if (Array.isArray(row.expected) && row.expected.length > 1 && output.length <= 64)
    return `For ${example}, how does your code choose the first item in ${output}?`;
  if (output && output.length <= 64)
    return `How does your code arrive at ${output} for ${example}?`;
  return `For ${example}, which step determines the final result?`;
}

// Older predictions can lack a case key. Only the original saved report can supply it.
function predictionKey(prediction: Prediction, history?: PredictionRecord[]) {
  if (prediction.caseKey !== undefined) return prediction.caseKey;
  const saved = history?.find(item => item.runId === prediction.runId &&
    item.index === prediction.index && item.text === prediction.text);
  return saved && JSON.stringify([saved.input, saved.expected]);
}

function matchingCase(rows: CoachCase[], index: number, key?: string) {
  if (!key) return;
  const original = rows.find(row => row.index === index);
  if (original && caseKey(original) === key) return original;
  // When an update moves the example, compare it only if the match is unique.
  const matches = rows.filter(row => caseKey(row) === key);
  return matches.length === 1 ? matches[0] : undefined;
}

export function nextCoachStep<T extends CoachCase>(
  questionId: string,
  runId: string,
  rows: T[],
  prediction?: Prediction | null,
  context: PassingContext & { history?: PredictionRecord[] } = {},
  readValues: (row: T) => { expected: unknown; actual: unknown } = (row) => ({
    expected: row.expectedText === undefined ? row.expected : undefined,
    actual: row.actualText === undefined ? row.actual : undefined,
  }),
): CoachStep<T> {
  if (!runId || !rows.length) return { kind: "run", reason: "stale" };
  const key = prediction ? predictionKey(prediction, context.history) : undefined;
  const previous =
    prediction?.answered === true &&
    typeof prediction.text === "string" &&
    prediction.text.trim() &&
    prediction.runId !== runId
      ? matchingCase(rows, prediction.index, key)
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
      ...passingStep(questionId, rows, context),
      ...compared,
    };
  }

  const currentPrediction =
    prediction?.runId === runId &&
    prediction.index === row.index &&
    typeof prediction.text === "string" &&
    (key === undefined || key === caseKey(row));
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
      history.some(item => item.runId === runId) || prediction.index !== row.index ||
      (prediction.caseKey !== undefined && prediction.caseKey !== caseKey(row))) return;
  history.push({runId, revision, index: row.index, text: prediction.text, outcomes: [],
    input: row.inputText ?? JSON.stringify(row.input), expected: row.expectedText ?? JSON.stringify(row.expected),
    original: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")});
}
export function savePredictionOutcome(history: PredictionRecord[], prediction: Prediction, runId: string,
  revision: string, row: CoachCase): void {
  const item = history.find(item => item.runId === prediction.runId);
  if (!item || item.index !== prediction.index || item.text !== prediction.text ||
      JSON.stringify([item.input, item.expected]) !== caseKey(row) ||
      item.outcomes.some(outcome => outcome.runId === runId)) return;
  item.outcomes.push({runId, revision, passed: row.passed,
    actual: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")});
}
