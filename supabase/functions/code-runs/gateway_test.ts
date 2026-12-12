import { assertEquals } from '@std/assert';
import { checkNetwork } from './gateway.ts';

const key = 'a'.repeat(64);
const hash = 'b'.repeat(64);
const api = 'https://fixture.supabase.co/functions/v1/code-runs';
function request(path: string, body: unknown, gateway = key, auth = 'Bearer session') {
  return new Request(api + path, {
    method: 'POST',
    headers: { 'X-IWB-Gateway': gateway, Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

Deno.test('the network check reserves only valid hashes and returns the database wait time', async () => {
  const calls: string[] = [];
  for (
    const [addressHash, seconds, status] of [
      ['127.0.0.1', 0, 400],
      [hash, 0, 204],
      [hash, 13, 429],
      [hash, -1, 503],
      [hash, 61, 503],
    ] as const
  ) {
    const result = await checkNetwork(request('/network', { addressHash }), (value) => {
      calls.push(value);
      return Promise.resolve(seconds);
    });
    assertEquals(result.status, status);
    assertEquals(result.headers.get('Retry-After'), status === 429 ? '13' : null);
  }
  assertEquals(calls, [hash, hash, hash, hash]);
});

Deno.test('a confirmed user cannot bypass the gateway and a gateway cannot replace a user session', async () => {
  const vars = {
    SUPABASE_URL: 'https://fixture.supabase.co',
    SUPABASE_ANON_KEY: 'fixture',
    SUPABASE_SERVICE_ROLE_KEY: 'fixture-service',
    IWB_GATEWAY_TOKEN: key,
    CODE_RUNS_ENABLED: 'false',
  };
  const previous = Object.keys(vars).map((name) => [name, Deno.env.get(name)] as const);
  const original = globalThis.fetch;
  const calls: string[] = [];
  try {
    for (const [name, value] of Object.entries(vars)) Deno.env.set(name, value);
    globalThis.fetch = (input) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      calls.push(path);
      if (path === '/auth/v1/user') {
        return Promise.resolve(Response.json({
          id: '11111111-1111-4111-8111-111111111111',
          role: 'authenticated',
          email: 'test@example.invalid',
          email_confirmed_at: '2026-01-01T00:00:00Z',
          is_anonymous: false,
        }));
      }
      if (path === '/rest/v1/rpc/iwb_check_submission_network') {
        return Promise.resolve(Response.json(42));
      }
      throw new Error('Unexpected request');
    };
    const { handle } = await import('./handler.ts');
    for (const path of ['/submit', '/network']) {
      for (const bad of ['', 'c'.repeat(64)]) {
        assertEquals((await handle(request(path, {}, bad))).status, 403);
      }
    }
    assertEquals((await handle(request('/submit', { action: 'create' }, key, ''))).status, 401);
    assertEquals(calls, []);
    const result = await handle(request('/network', { addressHash: hash }));
    assertEquals(result.status, 429);
    assertEquals(result.headers.get('Retry-After'), '42');
    assertEquals((await handle(request('', { action: 'create' }, ''))).status, 403);
    assertEquals((await handle(request('/submit', { action: 'cancel' }))).status, 403);
    assertEquals(calls, [
      '/rest/v1/rpc/iwb_check_submission_network',
      '/auth/v1/user',
      '/auth/v1/user',
    ]);
    Deno.env.delete('IWB_GATEWAY_TOKEN');
    assertEquals((await handle(request('/submit', { action: 'create' }))).status, 403);
  } finally {
    globalThis.fetch = original;
    for (const [name, value] of previous) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
});
