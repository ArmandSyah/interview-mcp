import assert from "node:assert/strict";
import { test } from "node:test";
import { runnerCapability, runSamples as sendSamples } from "../practice/runner/index.mjs";

const access = {token:"fixture", owner:"alice", account:{identity:async () => "alice"}};
const runSamples = options => sendSamples(options, async () => access);
const problem = { id: "0002-peak-signal-window", cases: [
  { input: [[1, 5], 2], expected: 6 },
  { input: [[1, 3], 2], expected: 4 },
] };
const args = { problem, language: "cpp", code: "draft", allowRemote: true };
const response = (language, cases) => Response.json({ questionId: problem.id, language, cases });

for (const language of ["cpp","go","csharp","python","typescript","rust","java","javascript"]) {
  test(language + " needs consent and a first-party microVM", async t => {
    const send = t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.ok(url.pathname.endsWith("/api/examples"));
      assert.equal(init.headers.Authorization, "Bearer fixture");
      assert.equal(init.mode, "same-origin");
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.deepEqual(JSON.parse(init.body), {questionId: problem.id, language, code: "draft"});
      return response(language, [{actual:6},{actual:3}]);
    });
    assert.equal(runnerCapability(language).mode, "microvm");
    await assert.rejects(runSamples({...args, language, allowRemote:false}), /Confirm/);
    await assert.rejects(runSamples({...args, language, signal: AbortSignal.abort()}), {name:"AbortError"});
    assert.equal(send.mock.callCount(), 0);
    assert.deepEqual(await runSamples({...args,language}), [
      {...problem.cases[0],actual:6,passed:true}, {...problem.cases[1],actual:3,passed:false}
    ]);
    assert.equal(send.mock.callCount(), 1);
  });
}

test("missing service and incorrect reports never count as a grade", async t => {
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:503}));
  await assert.rejects(runSamples(args), /unavailable/);
  send.mock.mockImplementation(async () => new Response(null,{status:429}));
  await assert.rejects(runSamples(args), /busy/);
  send.mock.mockImplementation(async () => response("go", [{actual:6},{actual:4}]));
  await assert.rejects(runSamples(args), /different question/);
  send.mock.mockImplementation(async () => response("cpp", [{actual:6}]));
  await assert.rejects(runSamples(args), /incomplete/);
  send.mock.mockImplementation(async () => response("cpp", [{error:"Timeout"},{actual:4}]));
  assert.deepEqual((await runSamples(args)).map(c=>c.passed), [false,true]);
});

test("custom input and results preserve large integers without assigning a grade", async t => {
  const precise = 576460752303423489n;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.ok(init.body.includes('"customInput":[576460752303423489]'));
    return new Response('{"questionId":"0002-peak-signal-window","language":"cpp","cases":[{"actual":576460752303423489}]}',
      {headers:{"Content-Type":"application/json"}});
  });
  const [result] = await runSamples({...args,customInput:[precise]});
  assert.equal(result.actualText,precise.toString());
  assert.equal(result.inputText,"["+precise+"]");
  assert.equal("passed" in result,false);
  assert.equal("expected" in result,false);
  assert.doesNotThrow(()=>JSON.stringify(result));
});

test("no session means no source transmission", async t => {
  const send = t.mock.method(globalThis,"fetch",async () => {throw new Error("unexpected request");});
  await assert.rejects(sendSamples(args, async () => ({})), /Sign in/);
  assert.equal(send.mock.callCount(), 0);
});

test("both clients limit fast repeats without blocking another account", async t => {
  const { beginSubmission } = await import("../../shared/online-interview/submission.mjs");
  let now = 100;
  t.mock.method(performance, "now", () => now);
  beginSubmission("alice");
  assert.throws(() => beginSubmission("alice"), /Wait 5 seconds/);
  now += 5000;
  beginSubmission("alice");
  beginSubmission("bob");
});

test("discard a result after an account switch", async t => {
  t.mock.method(globalThis, "fetch", async () => response("cpp", [{actual:6},{actual:4}]));
  await assert.rejects(sendSamples(args, async () => ({...access,owner:"bob"})), /account changed/);
});
