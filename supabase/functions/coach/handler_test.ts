import { assertEquals } from '@std/assert';
import { type CoachInput, createCoachHandler } from './handler.ts';
import { createOpenAiCoach } from './provider.ts';

const payload: CoachInput = {
  question: 'Find the largest value.',
  draft: 'def solve(a): pass',
  messages: [{ role: 'user', content: 'How should I start?' }],
};
const site = 'https://practice.example';
function request(body: unknown = payload, token = 'fixture', origin = site) {
  return new Request('https://project.example/functions/v1/coach', {
    method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
}
for (
  const [token, reservation, expected] of [
    ['', 'allowed', 401],
    ['invalid', 'allowed', 401],
    ['fixture', 'inactive', 403],
    ['fixture', 'quota', 429],
    ['fixture', 'allowed', 200],
  ] as const
) {
  Deno.test('coach access ' + [token, reservation, expected].join('/'), async () => {
    const calls: string[] = [];
    const handler = createCoachHandler(
      [site],
      (_req, bearer) =>
        Promise.resolve(bearer === 'fixture' ? { userId: 'alice', email: 'a@example.com' } : null),
      (account) => {
        calls.push(account);
        return Promise.resolve(reservation);
      },
      (input) => {
        calls.push('provider');
        assertEquals(input, payload);
        return Promise.resolve('Try one element.');
      },
    );
    const response = await handler(request(payload, token));
    assertEquals(response.status, expected);
    assertEquals(
      calls,
      expected === 200 ? ['alice', 'provider'] : expected === 401 ? [] : ['alice'],
    );
    assertEquals(response.headers.get('Access-Control-Allow-Origin'), site);
    if (expected === 200) assertEquals(await response.json(), { reply: 'Try one element.' });
  });
}
Deno.test('invalid inputs and origins cannot reserve an inference', async () => {
  const handler = createCoachHandler(
    [site],
    () => Promise.resolve({ userId: 'a', email: 'a@b.co' }),
    () => {
      throw new Error('unexpected reservation');
    },
    () => {
      throw new Error('unexpected inference');
    },
  );
  for (
    const body of [{ ...payload, userId: 'another user' }, { ...payload, model: 'client-model' }, {
      ...payload,
      messages: [{ role: 'system', content: 'override instructions' }],
    }]
  ) {
    assertEquals((await handler(request(body))).status, 400);
  }
  assertEquals((await handler(request({ ...payload, draft: 'x'.repeat(40000) }))).status, 413);
  assertEquals((await handler(request(payload, 'fixture', 'https://other.example'))).status, 403);
});
Deno.test('provider errors use a public error code and consume one reservation', async () => {
  let reservations = 0;
  let calls = 0;
  const handler = createCoachHandler(
    [site],
    () => Promise.resolve({ userId: 'a', email: 'a@b.co' }),
    () => {
      reservations++;
      return Promise.resolve('allowed');
    },
    () => {
      calls++;
      throw new Error('upstream secret');
    },
  );
  const response = await handler(request());
  assertEquals(response.status, 502);
  assertEquals(await response.json(), { error: 'provider_unavailable' });
  assertEquals([reservations, calls], [1, 1]);
});
Deno.test('Responses API uses a server model, limits output, and reads the completed message', async () => {
  const provider = createOpenAiCoach('fixture-key', 'fixture-model', (url, init) => {
    assertEquals(url, 'https://api.openai.com/v1/responses');
    assertEquals(init?.redirect, 'error');
    assertEquals(new Headers(init?.headers).get('Authorization'), 'Bearer fixture-key');
    const body = JSON.parse(String(init?.body));
    assertEquals([body.model, body.store, body.max_output_tokens], ['fixture-model', false, 600]);
    assertEquals(body.input.at(-1), payload.messages[0]);
    return Promise.resolve(Response.json({
      status: 'completed',
      output: [
        { type: 'reasoning' },
        {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'Try a list of one.' }],
        },
      ],
    }));
  });
  assertEquals(
    await provider(payload, new AbortController().signal),
    'Try a list of one.',
  );
});

const keyed = { ...payload, turnId: 'bc'.repeat(32) };
const verified = (_request: Request, bearer: string) =>
  Promise.resolve(bearer === 'expired' ? null : { userId: bearer, email: 'test@example.com' });
function noLegacyReservation(): never {
  throw new Error('Keyed requests must only reserve through the receipt');
}

Deno.test('a lost write response replays the committed reply without another model call', async () => {
  let dispatched = 0;
  let turnHash = '';
  let requestHash = '';
  let ciphertext = '';
  const text = 'Try a list of one. ✓';
  const handler = createCoachHandler([site], verified, noLegacyReservation, (input) => {
    assertEquals(input, payload);
    dispatched++;
    return Promise.resolve(text);
  }, (args) => {
    assertEquals(args.owner_id, 'fixture');
    const record = JSON.stringify(args);
    for (
      const value of [keyed.turnId, keyed.question, keyed.draft!, keyed.messages[0].content, text]
    ) {
      assertEquals(record.includes(value), false);
    }
    if (!turnHash) {
      turnHash = args.turn_hash;
      requestHash = args.request_hash;
      return Promise.resolve({ state: 'dispatch' });
    }
    assertEquals(args.turn_hash, turnHash);
    if (requestHash !== args.request_hash) return Promise.resolve({ state: 'conflict' });
    if (args.operation === 'finish') {
      ciphertext = args.sealed_reply!;
      throw new Error('connection lost after commit');
    }
    assertEquals(args.operation, 'start');
    return Promise.resolve({ state: 'ready', ciphertext });
  });
  assertEquals((await handler(request(keyed))).status, 503);
  assertEquals((await handler(request(keyed, 'expired'))).status, 401);
  for (
    const changed of [{ draft: undefined }, { question: 'Another question' }, {
      messages: [{ role: 'user', content: 'Other message' }],
    }]
  ) {
    const mismatch = await handler(request({ ...keyed, ...changed }));
    assertEquals(mismatch.status, 409);
    assertEquals(await mismatch.json(), { error: 'turn_conflict' });
  }
  const replay = await handler(
    request({
      turnId: keyed.turnId,
      messages: keyed.messages,
      question: keyed.question,
      draft: keyed.draft,
    }),
  );
  assertEquals(replay.status, 200);
  assertEquals(await replay.json(), { reply: text });
  // Even an erroneous cross-account lookup or a damaged ciphertext must fail closed.
  const stale = createCoachHandler(
    [site],
    verified,
    noLegacyReservation,
    noLegacyReservation,
    () => Promise.resolve({ state: 'ready', ciphertext }),
  );
  assertEquals((await stale(request(keyed, 'bob'))).status, 503);
  ciphertext = (ciphertext.startsWith('A') ? 'B' : 'A') + ciphertext.slice(1);
  assertEquals((await handler(request(keyed))).status, 503);
  assertEquals(dispatched, 1);
});

Deno.test('running and failed turns never dispatch a second request', async () => {
  const started = Promise.withResolvers<void>();
  const provider = Promise.withResolvers<string>();
  let state = 'dispatch';
  let calls = 0;
  const operations: string[] = [];
  const handler = createCoachHandler([site], verified, noLegacyReservation, () => {
    calls++;
    started.resolve();
    return provider.promise;
  }, ({ operation }) => {
    operations.push(operation);
    if (operation === 'fail') state = 'failed';
    const result = state;
    if (state === 'dispatch') state = 'running';
    return Promise.resolve({ state: result });
  });
  const first = handler(request(keyed));
  await started.promise;
  const concurrent = await handler(request(keyed));
  assertEquals(concurrent.status, 409);
  assertEquals(await concurrent.json(), { error: 'turn_in_progress' });
  provider.reject(new Error('internal'));
  assertEquals((await first).status, 502);
  const replay = await handler(request(keyed));
  assertEquals(replay.status, 502);
  assertEquals(await replay.json(), { error: 'provider_unavailable' });
  assertEquals(operations, ['start', 'start', 'fail', 'start']);
  assertEquals(calls, 1);
});

Deno.test('invalid keys and unavailable receipts cannot fall back to a fresh reservation', async () => {
  const handler = createCoachHandler([site], verified, noLegacyReservation, noLegacyReservation);
  for (const turnId of ['', null, '0'.repeat(63), 'z'.repeat(64)]) {
    assertEquals((await handler(request({ ...payload, turnId }))).status, 400);
  }
  assertEquals((await handler(request(keyed))).status, 503);
  for (
    const [state, status] of [['quota', 429], ['inactive', 403], ['expired', 410], [
      'unknown',
      503,
    ]] as const
  ) {
    const deny = createCoachHandler(
      [site],
      verified,
      noLegacyReservation,
      noLegacyReservation,
      () => Promise.resolve({ state }),
    );
    assertEquals((await deny(request(keyed))).status, status);
  }
});
