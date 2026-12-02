// Manual harness. Route Cognito and AgentCore transport to a loopback runtime.
import { createRuntime } from '../../../supabase/functions/coach-turn/agentcore.ts';
import { createTurnHandler, type Receipt } from '../../../supabase/functions/coach-turn/handler.ts';

const runtime = new URL(Deno.args[0]);
if (runtime.protocol !== 'http:' || runtime.hostname !== '127.0.0.1') {
  throw new Error('Expected a loopback runtime');
}
const owner = '11111111-1111-4111-8111-111111111111';
const site = Deno.args[1];
const status = { authentications: 0, invocations: 0, reservations: 0 };
const receipts = new Map<string, Receipt>();
const handler = createTurnHandler(
  [site],
  new Set([owner]),
  (_req, token) => {
    status.authentications++;
    return Promise.resolve(
      token.endsWith('.fixture') ? { userId: owner, email: 'synthetic@example.invalid' } : null,
    );
  },
  (op, id, turn, extra) => {
    if (id !== owner) throw Error('Unexpected account');
    const receipt = receipts.get(turn);
    if (op === 'start' && !receipt) {
      status.reservations++;
      receipts.set(turn, {
        state: 'running',
        turnId: turn,
        draftRevision: String(extra?.revision),
      });
      return Promise.resolve({ state: 'dispatch' });
    }
    if (!receipt) return Promise.resolve({ state: 'missing' });
    if (receipt.state === 'running' && op === 'finish') {
      Object.assign(receipt, {
        state: 'ready',
        promptId: extra?.decision,
        promptVersion: 1,
      });
    }
    if (receipt.state === 'running' && op === 'fail') receipt.state = 'failed';
    if (receipt.state === 'running' && op === 'cancel') receipt.state = 'canceled';
    return Promise.resolve(receipt);
  },
  createRuntime({
    runtimeArn: 'arn:aws:bedrock-agentcore:us-east-1:123456789012:runtime/Test-1234567890',
    qualifier: 'pilot',
    tokenOrigin: 'https://fixture.auth.us-east-1.amazoncognito.com',
    clientId: 'fixture',
    clientSecret: 'fixture',
  }, (url, opts) => {
    if (new URL(url.toString()).pathname === '/oauth2/token') {
      return Promise.resolve(
        Response.json({ access_token: 'machine-fixture', expires_in: 300, token_type: 'Bearer' }),
      );
    }
    if (new Headers(opts?.headers).get('Authorization') !== 'Bearer machine-fixture') {
      throw Error(
        'Missing machine token',
      );
    }
    status.invocations++;
    return fetch(new URL('/invocations', runtime), opts);
  }),
);
Deno.serve({
  hostname: '127.0.0.1',
  port: 0,
  onListen: ({ port }) => console.log('READY http://127.0.0.1:' + port),
}, (req) => new URL(req.url).pathname === '/status' ? Response.json(status) : handler(req));
