import { assertEquals, assertRejects } from '@std/assert';
import { createTurnHandler } from './handler.ts';
import { allowedPrompts, published, runtimeEvidence } from './contract.ts';
import { createRuntime } from './agentcore.ts';
const owner = crypto.randomUUID();
const problemId = '0002-peak-signal-window';
const input = {
  operation: 'start',
  turnId: crypto.randomUUID(),
  localAttemptId: crypto.randomUUID(),
  draftRevision: crypto.randomUUID(),
  testedRevision: '',
  problemId,
  language: 'python',
  exampleIndex: 0,
  outcome: 'wrong_answer' as const,
  actualText: '3',
  shareExample: true,
  catalogVersion: published[problemId].version,
};
input.testedRevision = input.draftRevision;
const site = 'https://practice.example';
function request(body: unknown, token = 'valid', origin = site) {
  return new Request('https://test.invalid', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, origin },
    body: JSON.stringify(body),
  });
}
Deno.test('denied, stale, malformed or unauthorized evidence never reserves a turn', async () => {
  const calls: string[] = [];
  const handler = createTurnHandler(
    [site],
    new Set([owner]),
    (_r, t) =>
      Promise.resolve(t === 'valid' ? { userId: owner, email: 'tester@example.invalid' } : null),
    () => {
      calls.push('store');
      throw Error();
    },
    () => {
      calls.push('provider');
      throw Error();
    },
  );
  for (
    const [changes, status] of [
      [{ shareExample: false }, 403],
      [{ testedRevision: crypto.randomUUID() }, 409],
      [{ catalogVersion: '0'.repeat(64) }, 409],
      [{ code: 'private' }, 400],
      [{ exampleIndex: 88 }, 400],
      [{ outcome: 'execution_error' }, 400],
      [{ actualText: undefined }, 400],
      [{ actualText: 'x'.repeat(5000) }, 413],
    ] as const
  ) {
    assertEquals((await handler(request({ ...input, ...changes }))).status, status);
  }
  assertEquals((await handler(request(input, 'invalid'))).status, 401);
  assertEquals((await handler(request(input, 'valid', 'https://other.example'))).status, 403);
  assertEquals(calls, []);
});
Deno.test('the edge dispatches selected evidence and returns the persisted terminal decision', async () => {
  const calls: string[] = [];
  const handler = createTurnHandler(
    [site],
    new Set([owner]),
    () => Promise.resolve({ userId: owner, email: 'verified@example.invalid' }),
    (op, id, turn, extra) => {
      calls.push(op);
      assertEquals(id, owner);
      assertEquals(turn, input.turnId);
      if (op === 'start') {
        assertEquals(String(extra?.request_hash).length, 64);
        return Promise.resolve({ state: 'dispatch' });
      }
      assertEquals(extra, { decision: 'last-adjacent-pair' });
      return Promise.resolve({
        state: 'canceled',
        turnId: turn,
        draftRevision: input.draftRevision,
      });
    },
    (evidence) => {
      calls.push('runtime');
      assertEquals(evidence, runtimeEvidence(input as Parameters<typeof runtimeEvidence>[0]));
      return Promise.resolve('last-adjacent-pair');
    },
  );
  const response = await handler(request(input));
  assertEquals(response.status, 200);
  assertEquals((await response.json()).state, 'canceled');
  assertEquals(calls, ['start', 'runtime', 'finish']);
});
Deno.test('Cognito token exchange and AgentCore invocation use separate credentials, pinned runtime, fresh sessions and bounded decisions', async () => {
  const urls: string[] = [];
  const sessions = new Set<string | null>();
  let prompt = 'last-adjacent-pair';
  const config = {
    tokenOrigin: 'https://example.auth.us-east-1.amazoncognito.com',
    clientId: 'client',
    clientSecret: 'secret',
    runtimeArn: 'arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/Coach-ab123',
    qualifier: 'pilot',
  };
  const runtime = createRuntime(config, (url, init) => {
    urls.push(String(url));
    const headers = new Headers(init?.headers);
    assertEquals(init?.redirect, 'error');
    if (urls.length === 1) {
      assertEquals(headers.get('authorization'), 'Basic ' + btoa('client:secret'));
      assertEquals(
        String(init?.body),
        'grant_type=client_credentials&scope=workbench%2Fcoach.invoke',
      );
      return Promise.resolve(
        Response.json({ token_type: 'Bearer', access_token: 'machine', expires_in: 3600 }),
      );
    }
    assertEquals(headers.get('authorization'), 'Bearer machine');
    sessions.add(headers.get('x-amzn-bedrock-agentcore-runtime-session-id'));
    assertEquals(JSON.parse(String(init?.body)), evidence);
    return Promise.resolve(Response.json({ promptId: prompt, promptVersion: 1 }));
  });
  const evidence = runtimeEvidence(input as Parameters<typeof runtimeEvidence>[0]);
  assertEquals(allowedPrompts(evidence), [
    'last-adjacent-pair',
    'intermediate-value',
    'boundary-check',
  ]);
  assertEquals(await runtime(evidence, new AbortController().signal), prompt);
  prompt = 'unknown';
  await assertRejects(() => runtime(evidence, new AbortController().signal));
  assertEquals(urls[0], config.tokenOrigin + '/oauth2/token');
  assertEquals(
    urls[1],
    'https://bedrock-agentcore.us-east-1.amazonaws.com/runtimes/' +
      encodeURIComponent(config.runtimeArn) + '/invocations?qualifier=pilot',
  );
  assertEquals(urls[2], urls[1]);
  assertEquals(sessions.size, 2);
});
