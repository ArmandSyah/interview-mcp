import { chatReceipt, type ReceiptStore } from './receipt.ts';
import { z } from 'zod';
import { HttpError, readBody } from '../_shared/body.ts';
import type { Authenticate } from '../billing/contracts.ts';

const text = (limit: number) => z.string().min(1).max(limit).refine((value) => !!value.trim());
const inputSchema = z.strictObject({
  turnId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  question: text(8000),
  draft: z.string().max(10000).optional(),
  messages: z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: text(2500) }))
    .min(1).max(12),
  language: z.enum(['python', 'cpp', 'go', 'java', 'csharp', 'rust', 'javascript', 'typescript'])
    .optional(),
  example: z.strictObject({
    caseIndex: z.number().int().nonnegative(),
    input: text(2048),
    expected: text(2048),
    actual: text(2048),
    outcome: z.enum(['wrong_answer', 'passed', 'execution_error']),
  }).optional(),
}).refine(({ messages }) => messages.at(-1)?.role === 'user');
export type CoachInput = Omit<z.infer<typeof inputSchema>, 'turnId'>;

// Older clients send no turn ID. A private key lets the store record failure for this request only.
function oneTimeTurnId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createCoachHandler(
  origins: string[],
  authenticate: Authenticate,
  reserve: (userId: string) => Promise<'allowed' | 'quota' | 'inactive'>,
  reply: (input: CoachInput, signal: AbortSignal) => Promise<string>,
  store?: ReceiptStore,
) {
  return async (request: Request): Promise<Response> => {
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    const respond = (status: number, data: unknown) => Response.json(data, { status, headers });
    const error = (status: number, code: string) => respond(status, { error: code });
    const origin = request.headers.get('Origin');
    if (origin && !origins.includes(origin)) return error(403, 'origin_not_allowed');
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set(
      'Access-Control-Allow-Headers',
      'authorization, apikey, content-type, x-client-info',
    );
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return error(405, 'method_not_allowed');
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization') ?? '');
    if (!match || match[1].length > 8192) return error(401, 'authentication_required');
    try {
      const identity = await authenticate(request, match[1]);
      if (!identity) return error(401, 'authentication_required');
      let parsed;
      try {
        const body = await readBody(request, 32768);
        parsed = inputSchema.parse(JSON.parse(new TextDecoder().decode(body)));
      } catch (cause) {
        if (cause instanceof HttpError) return error(cause.status, cause.code);
        return error(400, 'invalid_request');
      }
      const { turnId, ...input } = parsed;
      if (turnId && !store) return error(503, 'coach_unavailable');
      const receipt = store
        ? await chatReceipt(store, identity.userId, turnId ?? oneTimeTurnId(), input)
        : null;
      const existing = receipt ? await receipt('start') : null;
      const reservation = existing ? existing.state : await reserve(identity.userId);
      if (reservation === 'ready') return respond(200, { reply: existing?.reply });
      if (reservation === 'running') return error(409, 'turn_in_progress');
      if (reservation === 'conflict') return error(409, 'turn_conflict');
      if (reservation === 'expired') return error(410, 'turn_expired');
      if (reservation === 'failed') return error(502, 'provider_unavailable');
      if (reservation === 'inactive') return error(403, 'subscription_required');
      if (reservation === 'quota') return error(429, 'daily_limit_reached');
      if (reservation !== (receipt ? 'dispatch' : 'allowed')) {
        return error(503, 'coach_unavailable');
      }
      let answer;
      try {
        request.signal.throwIfAborted();
        answer = await reply(input, request.signal);
      } catch {
        if (receipt) await receipt('fail');
        return error(502, 'provider_unavailable');
      }
      if (!receipt) return respond(200, { reply: answer });
      // A lost database response can mean the write succeeded. Do not mark the turn failed.
      const saved = await receipt('finish', answer);
      if (saved.state === 'failed') return error(502, 'provider_unavailable');
      if (saved.state !== 'ready') return error(503, 'coach_unavailable');
      return respond(200, { reply: saved.reply });
    } catch {
      return error(503, 'coach_unavailable');
    }
  };
}
