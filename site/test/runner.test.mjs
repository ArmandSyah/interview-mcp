import assert from "node:assert/strict";
import { test } from "node:test";
import { allowanceText } from "../../shared/online-interview/submission.mjs";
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

test("only a question access denial changes the 403 advice for examples and custom input", async t => {
  const send = t.mock.method(globalThis, "fetch", async () =>
    Response.json({error:"question_access_required"}, {status:403}));
  for (const customInput of [undefined, [[1, 5], 2]]) {
    await assert.rejects(runSamples({...args, customInput}), /examples or custom input.*Pro plan.*Free question/);
  }
  send.mock.mockImplementation(async () => Response.json({error:"question_access_required"}, {status:401}));
  await assert.rejects(runSamples(args), {message:"Sign in from Online interview to run code."});
  for (const body of ['{"error":"admission_denied"}', "invalid JSON", "null", ""]) {
    send.mock.mockImplementation(async () => new Response(body, {status:403, headers:{"Content-Type":"application/json"}}));
    await assert.rejects(runSamples(args), {message:"Use a confirmed account to run code."});
  }
});

test("missing service and incorrect reports never count as a grade", async t => {
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, {status:503}));
  await assert.rejects(runSamples(args), /unavailable/);
  send.mock.mockImplementation(async () => new Response(null,{status:429}));
  await assert.rejects(runSamples(args), /busy.*5 seconds/);
  send.mock.mockImplementation(async () => new Response(null,{status:429,headers:{"Retry-After":"60"}}));
  await assert.rejects(runSamples(args), /busy.*60 seconds/);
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

test("after a lost response the same tab retries only the same owner's exact request", async t => {
  const stored = new Map();
  Object.defineProperty(globalThis, "sessionStorage", {configurable: true, value: {
    getItem: name => stored.get(name),
    setItem: (name, value) => stored.set(name, value),
    removeItem: name => stored.delete(name),
  }});
  t.after(() => { delete globalThis.sessionStorage; });
  const sent = [];
  let status = 503;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    sent.push(init.headers);
    if (status === 503) throw new Error("response lost");
    if (status !== 200) return new Response(null, {status});
    return response("cpp", [{actual: 8}]);
  });
  const exact = {...args, code:"private draft", customInput:[9007199254740993n]};
  await assert.rejects(runSamples(exact), /unavailable/);
  const key = sent[0]["Idempotency-Key"];
  assert.match(key, /^[0-9a-f-]{36}$/);
  assert.equal(sent[0]["X-Example-Retry"], undefined);
  assert.deepEqual([...stored.values()], [key]);
  assert.doesNotMatch(JSON.stringify([...stored]), /private draft|fixture|alice|9007199254740993/);

  const {runSamples: reloaded} = await import("../practice/runner/index.mjs?reload");
  const reload = () => reloaded(exact, async () => access);
  status = 202;
  await assert.rejects(reload(), /in progress/);
  assert.equal(sent[1]["Idempotency-Key"], key);
  assert.equal(sent[1]["X-Example-Retry"], "1");
  status = 429;
  await assert.rejects(reload(), /busy/);
  const bob = {...access, owner:"bob", account:{identity:async () => "bob"}};
  await assert.rejects(sendSamples(exact, async () => bob), /busy/);
  for (const change of [{code:"edited"}, {language:"go"}, {customInput:[9007199254740992n]}])
    await assert.rejects(runSamples({...exact, ...change}), /busy/);
  for (const headers of sent.slice(3)) {
    assert.notEqual(headers["Idempotency-Key"], key);
    assert.equal(headers["X-Example-Retry"], undefined);
  }
  status = 200;
  assert.equal((await reload())[0].actual, 8);
  assert.equal(sent.at(-1)["Idempotency-Key"], key);
  assert.equal(stored.size, 0);
  await reload();
  assert.notEqual(sent.at(-1)["Idempotency-Key"], key);
});

test("an expired or changed request needs an explicit new run, even after cancellation", async t => {
  const sent = [];
  const controller = new AbortController();
  let status;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    sent.push(init.headers);
    if (!status) {
      controller.abort();
      init.signal.throwIfAborted();
    }
    if (status !== 200) return new Response(null, {status});
    return response("go", [{actual:6}, {actual:4}]);
  });
  const options = {...args, language:"go", code:"another draft"};
  await assert.rejects(runSamples({...options, signal:controller.signal}), {name:"AbortError"});
  status = 410;
  await assert.rejects(runSamples(options), /new request/);
  assert.equal(sent.length, 2);
  assert.equal(sent[1]["Idempotency-Key"], sent[0]["Idempotency-Key"]);
  status = 409;
  await assert.rejects(runSamples(options), /new request/);
  assert.equal(sent.length, 3);
  assert.notEqual(sent[2]["Idempotency-Key"], sent[1]["Idempotency-Key"]);
  status = 200;
  await runSamples(options);
  assert.notEqual(sent[3]["Idempotency-Key"], sent[2]["Idempotency-Key"]);
});

test("only runs that count against the rolling limit have an expiry time", () => {
  const runs = { limit: 7, remaining: 7, resetAt: null };
  assert.equal(allowanceText({runs}, "runs"), "Hosted runs remaining 7 of 7.");
  runs.remaining = 0;
  runs.resetAt = "2030-01-01T23:30:00Z";
  assert.match(allowanceText({runs}, "runs"), /0 of 7.*oldest run stops counting on/);
  runs.resetAt = "unknown";
  assert.match(allowanceText({runs}, "runs"), /0 of 7.*Reset time unavailable/);
  runs.remaining = 8;
  assert.equal(allowanceText({runs}, "runs"), "Hosted runs · Allowance unavailable.");
  assert.equal(allowanceText(null, "reviews"), "Coach reviews · Allowance unavailable.");
});

test("an account change after confirmation blocks both examples and custom input", async t => {
  const send = t.mock.method(globalThis, "fetch", async () => { throw Error("Unexpected request"); });
  const consent = {
    owner: "alice",
    account: {
      exampleAuthorization: async () => ({ owner: "bob", token: "different-session" }),
      identity: async () => "bob",
    },
  };
  for (const customInput of [undefined, [[1, 5], 2]]) {
    await assert.rejects(sendSamples({...args, consent, customInput}), /account changed/);
    assert.equal(send.mock.callCount(), 0);
  }
});
