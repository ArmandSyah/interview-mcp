import { createClient } from '@supabase/supabase-js';
import { createBillingAuth } from '../billing/store.ts';
import { interviewHandler } from './handler.ts';
import {
  compareDecisions,
  ollamaReviewProvider,
  reviewProvider,
  type ReviewStore,
  runReview,
} from './review.ts';
function required(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error('Missing interview service configuration');
  return value;
}
function cap(name: string, fallback: number) {
  const value = Number(Deno.env.get(name) ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) {
    throw new Error('Invalid interview budget');
  }
  return value;
}
function configure() {
  const url = required('SUPABASE_URL');
  const origins = (Deno.env.get('COACH_ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim())
    .filter(Boolean);
  const client = createClient(url, required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }),
    },
  });
  const userCap = cap('COACH_DAILY_USER_CAP', 20), globalCap = cap('COACH_DAILY_GLOBAL_CAP', 1000);
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error('Interview database operation failed');
    return data;
  };
  const queue: ReviewStore = {
    claim: (id) => rpc('iwb_interview_review_job', { operation: 'claim', job_id: id ?? null }),
    settle: (success, j, result) =>
      rpc('iwb_interview_review_job', {
        operation: success ? 'complete' : 'fallback',
        job_id: j.jobId,
        lease_token: j.token,
        result: result ?? null,
      }),
  };
  const key = Deno.env.get('OPENAI_API_KEY'),
    model = Deno.env.get('COACH_MODEL') ?? Deno.env.get('OPENAI_MODEL');
  const ollama = Deno.env.get('INTERVIEW_OLLAMA_ORIGIN');
  const provider = ollama
    ? ollamaReviewProvider(ollama, required('INTERVIEW_OLLAMA_MODEL'))
    : key && model
    ? reviewProvider(key, model)
    : undefined;
  const runtime =
    (globalThis as { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime;
  return interviewHandler({
    origins,
    authenticate: createBillingAuth(url, required('SUPABASE_ANON_KEY')),
    designContext: (owner, session) =>
      rpc('iwb_interview_design_context', { owner_arg: owner, session_arg: session }),
    call: async (owner, command) => {
      if (command.action === 'compareDebrief') {
        if (!provider) return { error: 'comparison_unavailable' };
        const args = { owner_arg: owner, session_arg: command.sessionId };
        const compare = (operation: string, extra = {}) =>
          rpc('iwb_compare_debrief', { ...args, operation, ...extra });
        const claim = await compare('claim');
        if (!claim.lease) return claim;
        let observations;
        try {
          observations = await compareDecisions(
            provider,
            claim.title,
            claim.scenario,
            claim.answers,
          );
        } catch {
          return await compare('release', { lease: claim.lease });
        }
        return await compare('complete', { lease: claim.lease, observations });
      }
      return command.action === 'readDebrief' || command.action === 'createDebrief'
        ? rpc('iwb_interview_debrief', {
          owner_arg: owner,
          session_arg: command.sessionId,
          selected: command.action === 'createDebrief' ? command.turns : null,
          user_cap: userCap,
          global_cap: globalCap,
        })
        : rpc('iwb_interview_session', {
          owner_arg: owner,
          command,
          user_cap: userCap,
          global_cap: globalCap,
        });
    },
    workerSecret: Deno.env.get('INTERVIEW_REVIEW_WORKER_SECRET'),
    dispatch: (id) => runReview(queue, provider, id),
    background: typeof runtime?.waitUntil === 'function' ? (p) => runtime.waitUntil(p) : undefined,
  });
}
let handler;
try {
  handler = configure();
} catch {
  handler = () => Response.json({ error: 'interview_not_configured' }, { status: 503 });
}
Deno.serve(handler);
