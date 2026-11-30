import { z } from 'zod';
import { HttpError, readBody } from '../_shared/body.ts';
import type { Authenticate } from '../billing/contracts.ts';

const text = (limit: number) => z.string().min(1).max(limit).refine((value) => !!value.trim());
const inputSchema = z.strictObject({
  question: text(8000),
  draft: z.string().max(10000).optional(),
  messages: z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: text(2500) }))
    .min(1).max(12),
}).refine(({ messages }) => messages.at(-1)?.role === 'user');
export type CoachInput = z.infer<typeof inputSchema>;

export function createCoachHandler(
  origins: string[],
  authenticate: Authenticate,
  reserve: (userId: string) => Promise<'allowed' | 'quota' | 'inactive'>,
  reply: (input: CoachInput, signal: AbortSignal) => Promise<string>,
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
      let input;
      try {
        const body = await readBody(request, 32768);
        input = inputSchema.parse(JSON.parse(new TextDecoder().decode(body)));
      } catch (cause) {
        if (cause instanceof HttpError) return error(cause.status, cause.code);
        return error(400, 'invalid_request');
      }
      const reservation = await reserve(identity.userId);
      if (reservation === 'inactive') return error(403, 'subscription_required');
      if (reservation === 'quota') return error(429, 'daily_limit_reached');
      if (reservation !== 'allowed') return error(503, 'coach_unavailable');
      try {
        return respond(200, { reply: await reply(input, request.signal) });
      } catch {
        return error(502, 'provider_unavailable');
      }
    } catch {
      return error(503, 'coach_unavailable');
    }
  };
}
