import { HttpError, readBody } from '../_shared/body.ts';
import type { Authenticate } from '../billing/contracts.ts';
import { type Evidence, published, requestSchema, runtimeEvidence } from './contract.ts';

export type Receipt = {
  state: string;
  turnId?: string;
  draftRevision?: string;
  promptId?: string;
  promptVersion?: number;
};
type Store = (
  operation: string,
  owner: string,
  turn: string,
  extra?: Record<string, unknown>,
) => Promise<Receipt>;
export function createTurnHandler(
  origins: string[],
  allowedAccounts: Set<string>,
  authenticate: Authenticate,
  store: Store,
  invoke: (evidence: Evidence, signal: AbortSignal) => Promise<string>,
) {
  return async (req: Request) => {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    });
    const respond = (status: number, data: unknown) => Response.json(data, { status, headers });
    const error = (status: number, code: string) => respond(status, { error: code });
    const origin = req.headers.get('origin');
    if (origin && !origins.includes(origin)) return error(403, 'origin_not_allowed');
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return error(405, 'method_not_allowed');
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
    if (!token || token.length > 8192) return error(401, 'authentication_required');
    try {
      const owner = (await authenticate(req, token))?.userId;
      if (!owner) return error(401, 'authentication_required');
      let raw;
      try {
        raw = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(await readBody(req, 4096)),
        );
      } catch (e) {
        if (e instanceof HttpError) return error(e.status, e.code);
        return error(400, 'invalid_request');
      }
      const parsed = requestSchema.safeParse(raw);
      if (!parsed.success) return error(400, 'invalid_request');
      const input = parsed.data;
      let receipt;
      if (input.operation === 'start') {
        if (!input.shareExample || !allowedAccounts.has(owner)) {
          return error(403, 'share_not_allowed');
        }
        if (input.testedRevision !== input.draftRevision) return error(409, 'stale_revision');
        const entry = published[input.problemId];
        if (!entry || input.exampleIndex >= entry.count) return error(400, 'unknown_example');
        if (input.catalogVersion !== entry.version) return error(409, 'catalog_changed');
        if ((input.outcome === 'wrong_answer') !== (input.actualText !== undefined)) {
          return error(400, 'invalid_report');
        }
        const evidence = runtimeEvidence(input);
        const binding = JSON.stringify([input.localAttemptId, input.draftRevision, evidence]);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(binding));
        const fingerprint = Array.from(
          new Uint8Array(digest),
          (b) => b.toString(16).padStart(2, '0'),
        ).join('');
        receipt = await store('start', owner, input.turnId, {
          request_hash: fingerprint,
          revision: input.draftRevision,
        });
        if (receipt.state === 'dispatch') {
          let prompt;
          try {
            prompt = await invoke(evidence, req.signal);
          } catch {
            receipt = await store('fail', owner, input.turnId);
          }
          if (prompt) receipt = await store('finish', owner, input.turnId, { decision: prompt });
        }
      } else receipt = await store(input.operation, owner, input.turnId);
      switch (receipt.state) {
        case 'ready':
        case 'canceled':
          return respond(200, receipt);
        case 'running':
          headers.set('Retry-After', '2');
          return respond(202, receipt);
        case 'inactive':
          return error(403, 'subscription_required');
        case 'quota':
          return error(429, 'daily_limit_reached');
        case 'conflict':
          return error(409, 'turn_id_reused');
        case 'missing':
          return error(404, 'turn_not_found');
        case 'failed':
          return error(502, 'provider_unavailable');
        default:
          return error(503, 'coach_unavailable');
      }
    } catch {
      return error(503, 'coach_unavailable');
    }
  };
}
