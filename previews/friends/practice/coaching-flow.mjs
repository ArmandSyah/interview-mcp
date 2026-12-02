// practice/runner/exact-json.mjs
function parseExactJSON(text) {
  const tokens = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const encoded = text.replace(tokens, (token) => {
    if (token.startsWith('"')) return '"s' + token.slice(1);
    return /^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token)) ? '"n' + token + '"' : token;
  });
  function decode(value) {
    if (typeof value === "string")
      return value.startsWith("n") ? BigInt(value.slice(1)) : value.slice(1);
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.slice(1), decode(v)]));
    return value;
  }
  return decode(JSON.parse(encoded));
}
function exactJSONString(value) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("The result is not a finite number.");
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) return BigInt(value).toString();
  }
  if (Array.isArray(value)) return "[" + Array.from(value, (item) => exactJSONString(item) ?? "null").join(",") + "]";
  if (value && typeof value === "object")
    return "{" + Object.entries(value).filter(([, item]) => item !== void 0).map(([key, item]) => JSON.stringify(key) + ":" + exactJSONString(item)).join(",") + "}";
  return JSON.stringify(value);
}

// ../shared/coaching/harness.ts
function caseKey(row) {
  return JSON.stringify([
    row.inputText ?? JSON.stringify(row.input),
    row.expectedText ?? JSON.stringify(row.expected)
  ]);
}
var generalPrompt = {
  promptId: "intermediate-value",
  question: "Which intermediate value would you check first?",
  followup: "Trace the example to that step. Compare the value you find with your prediction."
};
function comparableNumber(value) {
  return typeof value === "bigint" || typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value));
}
function sameEntry(left, right) {
  if (comparableNumber(left) && comparableNumber(right)) {
    if (typeof left === typeof right) return left === right;
    if (typeof left === "number" && !Number.isInteger(left) || typeof right === "number" && !Number.isInteger(right))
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
  if ([left, right].every(
    (value) => value === null || typeof value === "string" || typeof value === "boolean" || comparableNumber(value)
  ))
    return left === right;
  return void 0;
}
function resultPrompt(expected, actual) {
  if (typeof expected === "boolean" && typeof actual === "boolean" && expected !== actual) {
    return {
      promptId: "boolean-condition",
      question: `The expected answer is ${expected}. Which condition in this input supports that answer?`,
      followup: "Evaluate that condition on this input. Compare its value with the condition that controls your return."
    };
  }
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) {
      if (!expected.length || !actual.length) {
        return {
          promptId: "empty-array",
          question: expected.length ? "Which part of the input should produce the first returned value?" : "Why should this input produce an empty result?",
          followup: "Trace the decision that produces the first value in the nonempty result. Does that decision match the question?"
        };
      }
      return {
        promptId: "array-length",
        question: `The expected array has ${expected.length} entries. Your code returned ${actual.length}. What determines how many entries this input should return?`,
        followup: "Write down the expected entries in order. Compare them with the entries your code produced."
      };
    }
    for (let i = 0; i < expected.length; i++) {
      const equal = sameEntry(expected[i], actual[i]);
      if (equal === void 0) break;
      if (!equal)
        return {
          promptId: "first-array-difference",
          question: `The first difference is at index ${i} (counting from zero). Which value should this input produce there?`,
          followup: `Trace how the value at index ${i} gets into the returned array. Where does it first differ from your prediction?`
        };
    }
  }
  if (comparableNumber(expected) && comparableNumber(actual) && sameEntry(expected, actual) === false) {
    if ((typeof expected === "bigint" || Number.isInteger(expected)) && (typeof actual === "bigint" || Number.isInteger(actual))) {
      const difference = BigInt(actual) - BigInt(expected);
      if (difference === 1n || difference === -1n)
        return {
          promptId: "one-unit-difference",
          question: `The return is one ${difference > 0n ? "above" : "below"} the expected value. Which step would you trace to explain that one-unit difference?`,
          followup: "Work through the input to that step. Compare its value with your prediction before tracing the rest."
        };
    }
    return {
      promptId: "numeric-result",
      question: `Your return is ${actual > expected ? "greater" : "less"} than the expected value. What result do you get if you apply the question's rule to this input by hand?`,
      followup: "Compare your hand calculation with the value your code returns. Which earlier value would explain the difference?"
    };
  }
  return generalPrompt;
}
function nextCoachStep(questionId, runId, rows, prediction, passingQuestion, readValues = (row) => ({
  expected: row.expectedText === void 0 ? row.expected : void 0,
  actual: row.actualText === void 0 ? row.actual : void 0
})) {
  if (!runId || !rows.length) return { kind: "run", reason: "stale" };
  const previous = prediction?.answered === true && typeof prediction.text === "string" && prediction.text.trim() && prediction.runId !== runId ? rows.find(
    (row2) => row2.index === prediction.index && caseKey(row2) === prediction.caseKey
  ) : void 0;
  const compared = previous && prediction ? {
    comparison: {
      index: previous.index,
      text: prediction.text,
      passed: previous.passed
    }
  } : {};
  const row = rows.find((item) => !item.passed);
  if (!row) {
    return {
      kind: "passed",
      question: passingQuestion || "Which boundary case would you test next?",
      ...compared
    };
  }
  const currentPrediction = prediction?.runId === runId && prediction.index === row.index && typeof prediction.text === "string" && (prediction.caseKey === void 0 || prediction.caseKey === caseKey(row));
  const readings = questionId === "0002-peak-signal-window" && Array.isArray(row.input);
  const values = readValues(row);
  let prompt;
  if (row.error) {
    prompt = {
      promptId: "first-failing-operation",
      question: "Which operation do you expect to fail first on this input?",
      followup: "Trace that operation with the example input. Compare the first error with your prediction."
    };
  } else if (readings && Number.isInteger(row.input[1]) && comparableNumber(values.expected) && values.expected < 0 && (values.actual === 0 || values.actual === 0n) && !(currentPrediction && prediction.promptId === "last-adjacent-pair")) {
    prompt = {
      promptId: "negative-window-sum",
      question: `Predict the largest sum you can get from exactly ${row.input[1]} consecutive readings.`,
      followup: "If every possible sum is negative, return the one closest to zero. Check whether any window produced the zero in your run."
    };
  } else if (readings && row.input[1] === 2) {
    prompt = {
      promptId: "last-adjacent-pair",
      question: "Which adjacent pair did your loop inspect last?",
      followup: "Find your predicted pair in the input. Is there another pair after it?"
    };
  } else if (currentPrediction && prediction.promptId === generalPrompt.promptId) {
    prompt = generalPrompt;
  } else {
    prompt = resultPrompt(values.expected, values.actual);
  }
  const bound = currentPrediction && prediction.promptId === prompt.promptId;
  const kind = !bound ? "offer" : prediction.answered === true && prediction.text.trim() ? "review" : "predict";
  return {
    kind,
    index: row.index,
    row,
    ...prompt,
    ...compared
  };
}
function startPrediction(step, runId) {
  if (step.kind !== "offer" || !runId)
    throw new Error("Run the current draft before starting a prediction.");
  return {
    runId,
    index: step.index,
    promptId: step.promptId,
    caseKey: caseKey(step.row),
    text: "",
    answered: false
  };
}
var predictionLimit = 2e3;
function answerPrediction(prediction, text) {
  if (typeof text !== "string" || !text.trim() || text.length > predictionLimit)
    throw new Error("Enter a prediction of 1 to 2,000 characters.");
  return { ...prediction, text: text.trim(), answered: true };
}
function coachGuidance(step) {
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
function savePredictionRecord(history, prediction, runId, revision, row) {
  if (!prediction?.answered || !row || !runId || !revision || prediction.runId !== runId || history.some((item) => item.runId === runId) || prediction.index !== row.index) return;
  history.push({
    runId,
    revision,
    index: row.index,
    text: prediction.text,
    outcomes: [],
    input: row.inputText ?? JSON.stringify(row.input),
    expected: row.expectedText ?? JSON.stringify(row.expected),
    original: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")
  });
}
function savePredictionOutcome(history, prediction, runId, revision, row) {
  const item = history.find((item2) => item2.runId === prediction.runId);
  if (!item || item.index !== row.index || item.outcomes.some((outcome) => outcome.runId === runId)) return;
  item.outcomes.push({
    runId,
    revision,
    passed: row.passed,
    actual: row.error || (row.actualText ?? JSON.stringify(row.actual) ?? "No value")
  });
}
function relatedQuestion(problem, catalog, tags) {
  const originalTags = new Set(tags(problem));
  let best;
  let bestCount = 0;
  for (const candidate of catalog) {
    if (candidate.id === problem.id) continue;
    const commonTags = new Set(tags(candidate).filter((tag) => originalTags.has(tag)));
    if (commonTags.size > bestCount || best && commonTags.size === bestCount && candidate.id < best.id) {
      best = candidate;
      bestCount = commonTags.size;
    }
  }
  return best;
}

// practice/coaching-flow.mjs
function coachingStep(problem, language, session) {
  const { report, run, prediction } = session;
  if (!report) return { kind: "run", reason: "missing" };
  if (session.stale || !run?.id || run.questionId !== problem.id || run.language !== language || run.attemptId !== session.attemptId || run.revision !== session.revision || !Array.isArray(report) || report.length !== problem.cases.length) {
    return { kind: "run", reason: "stale" };
  }
  const matches = report.every((row, i) => row && typeof row.passed === "boolean" && (row.inputText ?? exactJSONString(row.input)) === exactJSONString(problem.cases[i].input) && (row.expectedText ?? exactJSONString(row.expected)) === exactJSONString(problem.cases[i].expected));
  if (!matches) return { kind: "run", reason: "stale" };
  return nextCoachStep(problem.id, run.id, report.map((row, index) => ({ ...row, index })), prediction, problem.followups[0], (row) => {
    try {
      return {
        expected: problem.cases[row.index].expected,
        actual: row.actualText === void 0 ? row.actual : parseExactJSON(row.actualText)
      };
    } catch {
      return { expected: void 0, actual: void 0 };
    }
  });
}
export {
  answerPrediction,
  coachGuidance,
  coachingStep,
  predictionLimit,
  relatedQuestion,
  savePredictionOutcome,
  savePredictionRecord,
  startPrediction
};
