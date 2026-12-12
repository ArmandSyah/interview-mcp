import { assertEquals, assertRejects } from '@std/assert';
import { interviewHandler } from './handler.ts';
import { compareDecisions, type ReviewJob, runReview } from './review.ts';
// Local test fixture only. Hosted functions receive read-only settings from the operator.
Deno.env.set('LANGSMITH_CONFIG_FILE', '/dev/null');
const uid = '8d6630ef-be30-43e7-84e8-ef0629dd6692';
const post = (body: unknown, url = 'http://localhost/interview-session') =>
  new Request(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer candidate' },
    body: JSON.stringify(body),
  });
Deno.test('identity comes from Auth; a caller cannot submit an owner or a trusted verdict', async () => {
  let admissions = 0;
  const handler = interviewHandler({
    origins: [],
    authenticate: () => Promise.resolve({ userId: uid, email: 'test@example.test' }),
    call: (owner) => {
      admissions++;
      assertEquals(owner, uid);
      return Promise.resolve({ revision: 1 });
    },
    dispatch: () => Promise.resolve(false),
  });
  const create = {
    action: 'start',
    commandId: uid,
    questionId: 'design-request-admission',
    kind: 'design',
    mode: 'guided',
    consent: { storage: true, model: false, execution: false },
  };
  assertEquals((await handler(post({ ...create, ownerId: uid }))).status, 400);
  assertEquals((await handler(post({ ...create, verified: true }))).status, 400);
  assertEquals((await handler(post(create))).status, 200);
  assertEquals(admissions, 1);
  assertEquals((await handler(post({}, 'http://localhost/interview-session/drain'))).status, 403);
});
Deno.test('model observations require a quote from the current answer; fallback survives invalid output', async () => {
  const job: ReviewJob = {
    jobId: uid,
    token: uid,
    attempt: 1,
    answerSeq: 2,
    title: 'Rate limiter',
    stage: 'data',
    criterion: 'Who owns the quota?',
    answer: 'One shared counter.',
  };
  const result: boolean[] = [];
  const store = {
    claim: () => Promise.resolve(job),
    settle: (ok: boolean) => {
      result.push(ok);
      return Promise.resolve();
    },
  };
  for (const quote of ['Different answer', 'shared counter']) {
    await runReview(
      store,
      () =>
        Promise.resolve(
          JSON.stringify({
            quote,
            observation: 'The count is shared.',
            question: 'How are writes ordered?',
          }),
        ),
    );
  }
  await runReview(store, undefined);
  assertEquals(result, [false, true, false]);
});

Deno.test('a committed review returns its receipt when background work is unavailable', async () => {
  const receipt = { revision: 3, events: [{ seq: 3, reviewId: uid }] };
  const claimed: Array<string | undefined> = [];
  const handle = interviewHandler({
    origins: [],
    workerSecret: 'worker-test-only',
    authenticate: () => Promise.resolve({ userId: uid, email: 'test@example.test' }),
    call: () => Promise.resolve(receipt),
    dispatch: (id) => {
      claimed.push(id);
      return Promise.resolve(true);
    },
    background: () => {
      throw new Error('waitUntil unavailable on main service');
    },
  });
  const response = await handle(
    post({ action: 'requestReview', sessionId: uid, commandId: uid, expectedRevision: 2 }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), receipt);
  const recover = new Request('http://localhost/interview-session/drain', {
    method: 'POST',
    headers: { Authorization: 'Bearer worker-test-only' },
  });
  assertEquals((await handle(recover)).status, 200);
  assertEquals(claimed, [uid, undefined]);
});

Deno.test('a design comparison cites each original answer against the same bank scenario', async () => {
  const scenario =
    'Servers in one availability zone lose access to the shared count. How many requests can they accept?';
  const answers = [{ turn: 2, answer: 'If isolated, admit zero.' }, {
    turn: 4,
    answer: 'Spend four reserved permits.',
  }];
  const responses = await compareDecisions(
    (input) => {
      assertEquals(input.criterion, scenario);
      return Promise.resolve(
        JSON.stringify({
          quote: input.answer.includes('zero') ? 'Admit zero.' : 'four reserved permits',
          observation: 'The answer gives an explicit limit.',
          question: scenario,
        }),
      );
    },
    'Design an API Rate Limiter',
    scenario,
    answers,
  );
  assertEquals(responses.map(({ turn, quote }) => [turn, quote]), [[2, 'admit zero.'], [
    4,
    'four reserved permits',
  ]]);
});

Deno.test('only server checks from the owner and pinned question reach the answer transaction', async () => {
  const answer = 'Allow 60 requests per account per minute. Both regions share that limit.';
  const revision = 'b'.repeat(64);
  const command = { action: 'answer', sessionId: uid, commandId: uid, expectedRevision: 1, answer };
  let received: unknown;
  const handler = interviewHandler({
    origins: [],
    authenticate: () => Promise.resolve({ userId: uid, email: 'a@example.test' }),
    designContext: (owner, session) => {
      assertEquals([owner, session], [uid, uid]);
      return Promise.resolve({
        brief_md: 'Enforce a quota of 100 requests per second across 100 servers.',
        constraints: ['Keep the extra time for at least 95% of checks within 10 milliseconds.'],
        requirements: [],
        revision,
      });
    },
    call: (_owner, value) => {
      received = value;
      return Promise.resolve({ revision: 2 });
    },
    dispatch: () => Promise.resolve(false),
  });
  assertEquals((await handler(post({ ...command, _requirementCheck: {} }))).status, 400);
  assertEquals(received, undefined);
  assertEquals((await handler(post(command))).status, 200);
  assertEquals(received, {
    ...command,
    _requirementCheck: {
      revision,
      observation: 'Enforce a quota of 100 requests per second across 100 servers.',
      question:
        'You used 60 requests per account per minute. How would your design work with 100 requests per second?',
    },
  });
  const corrected = {
    ...command,
    action: 'revise',
    answer: 'A customer can send 6000 requests per minute.',
  };
  assertEquals((await handler(post(corrected))).status, 200);
  assertEquals(received, corrected);
  const revised = {
    ...corrected,
    answer: 'Keep the extra time for at least 95% of checks within 0.02 seconds.',
  };
  assertEquals((await handler(post(revised))).status, 200);
  assertEquals(received, {
    ...revised,
    _requirementCheck: {
      revision,
      observation: 'Keep the extra time for at least 95% of checks within 10 milliseconds.',
      question:
        'You used 0.02 seconds where the question specifies 10 milliseconds. How would your design meet the stated requirement?',
    },
  });
});

Deno.test('model jobs never send answers to a trace or load an operator profile', async () => {
  let calls = 0;
  const provider = () => {
    calls++;
    return Promise.resolve('unreachable');
  };
  for (
    const name of [
      'LANGSMITH_TRACING',
      'LANGSMITH_TRACING_V2',
      'LANGCHAIN_TRACING',
      'LANGCHAIN_TRACING_V2',
      'LANGCHAIN_VERBOSE',
      'LANGSMITH_CONFIG_FILE',
    ]
  ) {
    const previous = Deno.env.get(name);
    try {
      Deno.env.set(name, 'true');
      await assertRejects(
        () =>
          compareDecisions(provider, 'A question', 'A scenario', [{
            turn: 1,
            answer: 'Private answer',
          }]),
        Error,
        name === 'LANGSMITH_CONFIG_FILE' ? 'LANGSMITH_CONFIG_FILE' : 'Tracing must be disabled',
      );
    } finally {
      if (previous === undefined) Deno.env.delete(name);
      else Deno.env.set(name, previous);
    }
  }
  assertEquals(calls, 0);
});

Deno.test('a feature shared by two requirements reaches the saved interview answer', async () => {
  const requirements = [
    'Let people search by model, serial number or receipt number.',
    'Show a result for each kettle. If the store needs the serial number to give an answer, explain where to find it.',
    'Record which version of the warning each customer received.',
  ];
  const revision = 'f'.repeat(64);
  const command = {
    action: 'answer',
    sessionId: uid,
    commandId: uid,
    expectedRevision: 1,
    answer: 'I will leave out the serial number.',
  };
  let received: unknown;
  const handler = interviewHandler({
    origins: [],
    authenticate: () => Promise.resolve({ userId: uid, email: 'a@example.test' }),
    designContext: () => Promise.resolve({ brief_md: '', constraints: [], requirements, revision }),
    call: (_owner, payload) => {
      received = payload;
      return Promise.resolve({ revision: 2 });
    },
    dispatch: () => Promise.resolve(false),
  });
  assertEquals((await handler(post(command))).status, 200);
  assertEquals(received, {
    ...command,
    _requirementCheck: {
      revision,
      observation: requirements.slice(0, 2).join(' '),
      question: 'How would you meet these requirements without the serial number?',
    },
  });
});
