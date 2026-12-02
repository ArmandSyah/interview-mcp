import assert from "node:assert/strict";
import { test } from "node:test";
import { composeProgram, runnerCapability, runSamples } from "../practice/runner/index.mjs";

const marker = "__INTERVIEW_MCP_RESULT__";
const cases = [
  { input: [5], expected: 6 },
  { input: [3], expected: 4 },
];
const problem = {
  entrypoint: "plus_one",
  cases,
  programs: { cpp: ["prefix\n", "\nsuffix"] },
};
const args = { problem, language: "cpp", code: "draft", allowRemote: true };

test("requires explicit consent before transmitting a draft", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected request");
  });
  await assert.rejects(
    runSamples({ ...args, allowRemote: false }),
    /Choose Run/,
  );
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(runnerCapability("cpp").requiresConsent, true);
  assert.equal(runnerCapability("python").mode, "local");
});

test("a single anonymous request runs all public samples and preserves wrong answers", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      status: "0",
      program_output:
        "diagnostic without newline" + marker + "\n6\n" + marker + "\n3\n",
    }),
  );
  assert.deepEqual(await runSamples(args), [
    { ...cases[0], passed: true, actual: 6 },
    { ...cases[1], passed: false, actual: 3 },
  ]);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://wandbox.org/api/compile.json");
  assert.equal(request.credentials, "omit");
  const body = JSON.parse(request.body);
  assert.equal(body.save, false);
  assert.equal(body.code, "prefix\ndraft\nsuffix");
  assert.equal(Object.hasOwn(body, "expected"), false);
});

test("reports a partial execution with its error at the failing sample", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      status: "1",
      program_output: marker + "\n6\n",
      program_error: "runtime error",
    }),
  );
  assert.deepEqual(await runSamples(args), [
    { ...cases[0], passed: true, actual: 6 },
    { ...cases[1], passed: false, actual: null, error: "runtime error" },
  ]);
});

test("an HTTP service failure is distinct from a failing sample", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 429 }),
  );
  await assert.rejects(runSamples(args), /HTTP 429/);
});

test("aborting prevents submission", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("Unexpected request");
  });
  await assert.rejects(runSamples({ ...args, signal: AbortSignal.abort() }), {
    name: "AbortError",
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test("supports standard Java imports and Go package declarations", () => {
  assert.equal(
    composeProgram(
      "go",
      "package main\n",
      "package main // solution\nfunc f() {}",
      "",
    ),
    "package main\n\nfunc f() {}",
  );
  assert.equal(
    composeProgram(
      "java",
      "class Main {}\n",
      "import java.util.Queue;\nclass Solution {}",
      "",
    ),
    "import java.util.Queue;\nclass Main {}\n\nclass Solution {}",
  );
});

test("native result comparison preserves integers beyond JavaScript precision", async (t) => {
  const expected = 576460752303423489n;
  t.mock.method(globalThis, "fetch", async () => Response.json({
    status: "0",
    program_output: [String(expected), String(expected - 1n), JSON.stringify(String(expected))]
      .map(value => marker + "\n" + value + "\n").join(""),
  }));
  const grades = await runSamples({
    ...args,
    problem: {...problem, cases: Array.from({length: 3}, () => ({input: [], expected}))},
  });
  assert.deepEqual(grades.map(r => r.passed), [true, false, false]);
  assert.equal(grades[0].expectedText, expected.toString());
  assert.equal(grades[1].actualText, (expected - 1n).toString());
  assert.doesNotThrow(() => JSON.stringify(grades));
});
