import { checkNetwork, gatewayRequest } from './gateway.ts';
import { createClient } from '@supabase/supabase-js';
import { HttpError, readBody } from '../_shared/body.ts';
import { createBillingAuth } from '../billing/store.ts';

const encoder = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha = /^[0-9a-f]{64}$/;
const supported = ['python', 'cpp', 'go', 'java', 'csharp', 'rust', 'javascript', 'typescript'];
const modes = ['examples', 'tests', 'submit'];
const allowed = new Set(
  (Deno.env.get('COACH_ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
);
const project = Deno.env.get('SUPABASE_URL') ?? '';
const authenticate = createBillingAuth(project, Deno.env.get('SUPABASE_ANON_KEY') ?? '');
const enabled = Deno.env.get('CODE_RUNS_ENABLED') === 'true';
const secret = Deno.env.get('CODE_RUNS_ENCRYPTION_KEY') ?? '';
const configured = enabled && /^[A-Za-z0-9+/]{43}=$/.test(secret);

function string(value: unknown, pattern: RegExp): string {
  if (typeof value !== 'string' || !pattern.test(value)) {
    throw new HttpError(400, 'invalid_request');
  }
  return value;
}
async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function encrypt(source: string, requestId: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(requestId) },
    key,
    encoder.encode(source),
  );
  const encrypted = new Uint8Array(12 + data.byteLength);
  encrypted.set(iv);
  encrypted.set(new Uint8Array(data), 12);
  let binary = '';
  for (const b of encrypted) binary += String.fromCharCode(b);
  return btoa(binary);
}
export async function handle(req: Request) {
  const origin = req.headers.get('origin');
  const headers = new Headers({
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  });
  const reply = (status: number, value: unknown) => Response.json(value, { status, headers });
  if (origin && !allowed.has(origin)) return reply(403, { error: 'origin_not_allowed' });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
  try {
    const path = new URL(req.url).pathname;
    const network = path.endsWith('/code-runs/network');
    const submit = path.endsWith('/code-runs/submit');
    if ((network || submit) && !gatewayRequest(req, Deno.env.get('IWB_GATEWAY_TOKEN'))) {
      return reply(403, { error: 'gateway_required' });
    }
    if (network) {
      const service = createClient(project, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      return await checkNetwork(req, async (address_hash) => {
        const { data, error } = await service.rpc('iwb_check_submission_network', { address_hash });
        if (error) throw error;
        return data;
      });
    }
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
    const user = token ? await authenticate(req, token) : null;
    if (!user) return reply(401, { error: 'sign_in_required' });
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return reply(415, { error: 'json_required' });
    }
    let body;
    try {
      body = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(await readBody(req, 610_000)),
      );
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, 'invalid_json');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'invalid_request');
    }
    const { action } = body;
    if ((action === 'create') !== submit) return reply(403, { error: 'gateway_required' });
    const db = createClient(project, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    if (action === 'latest') {
      if (body.language != null && !supported.includes(body.language)) {
        return reply(422, { error: 'unsupported_language' });
      }
      const { data, error } = await db.rpc('iwb_latest_language_run', {
        requested_language: body.language ?? null,
        candidate: user.userId,
        problem: string(body.problemId, /^[0-9]{4}-[a-z0-9-]{1,100}$/),
        interview: body.sessionId == null ? null : string(body.sessionId, uuid),
      });
      if (error) throw new Error('database_unavailable');
      return reply(200, data);
    }
    let languages: string[] = [];
    if (configured && (action === 'capabilities' || action === 'create')) {
      const { data, error } = await db.rpc('iwb_microvm_languages', { heartbeat: [] });
      if (error) throw new Error('database_unavailable');
      languages = supported.filter((lang) => Array.isArray(data) && data.includes(lang));
    }
    const available = action === 'create'
      ? languages.includes(body.language)
      : languages.length > 0;
    if (action === 'capabilities') {
      const { data: plan, error } = await db.rpc('iwb_plan', {
        account: user.userId,
        review_cap: Number(Deno.env.get('COACH_DAILY_USER_CAP') ?? '20'),
      });
      if (error) throw new Error('database_unavailable');
      return reply(200, {
        languages,
        plan,
        modes: available ? modes : [],
        runtime: 'Firecracker',
        available,
      });
    }
    let args: Record<string, unknown>;
    if (action === 'read' || action === 'cancel') {
      args = { runId: string(body.runId, uuid) };
    } else if (action === 'create') {
      if (!supported.includes(body.language)) return reply(422, { error: 'unsupported_language' });
      if (!modes.includes(body.mode) || body.consent !== true || typeof body.source !== 'string') {
        throw new HttpError(400, 'invalid_request');
      }
      if (encoder.encode(body.source).length > 100_000) {
        return reply(413, { error: 'source_too_large' });
      }
      const requestId = string(body.requestId, uuid).toLowerCase();
      args = {
        requestId,
        problemId: string(body.problemId, /^[0-9]{4}-[a-z0-9-]{1,100}$/),
        language: body.language,
        mode: body.mode,
        draftRevision: string(body.draftRevision, /^[A-Za-z0-9:._-]{1,128}$/),
        sourceDigest: await digest(body.source),
      };
      for (const field of ['attemptId', 'sessionId']) {
        if (body[field] != null) args[field] = string(body[field], uuid).toLowerCase();
      }
      if (body.questionRevision != null) args.questionRevision = string(body.questionRevision, sha);
      const fingerprint = await digest(JSON.stringify(args));
      args = {
        ...args,
        fingerprint,
        workerAvailable: available,
        ciphertext: available ? await encrypt(body.source, requestId) : null,
      };
    } else throw new HttpError(400, 'unknown_action');
    const { data, error } = await db.rpc('iwb_code_run', { action, candidate: user.userId, args });
    if (error || !data) throw new Error('database_unavailable');
    if (data.error) {
      const status: Record<string, number> = {
        capacity: 429,
        execution_unavailable: 503,
        not_found: 404,
        revision_conflict: 409,
        request_conflict: 409,
        session_ineligible: 409,
        subscription_required: 403,
      };
      if (data.error === 'capacity') headers.set('Retry-After', '5');
      return reply(status[data.error] ?? 400, { error: data.error });
    }
    return reply(
      action === 'create' && ['queued', 'running'].includes(data.status) ? 202 : 200,
      data,
    );
  } catch (error) {
    return error instanceof HttpError
      ? reply(error.status, { error: error.code })
      : reply(503, { error: 'service_unavailable' });
  }
}
