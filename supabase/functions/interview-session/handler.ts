import { designRequirementFeedback } from '../_shared/design-requirements.mjs';
import { HttpError, readBody } from '../_shared/body.ts';
import type { Authenticate } from '../billing/contracts.ts';
import { commands, type InterviewCommand } from './contract.ts';
type Reply = {
  error?: string;
  revision?: number;
  events?: Array<{ seq: number; reviewId?: string }>;
};
type Dependencies = {
  origins: string[];
  authenticate: Authenticate;
  designContext?: (owner: string, session: string) => Promise<
    {
      revision: string;
      brief_md: string;
      requirements: string[];
      constraints: string[];
    } | null
  >;
  call: (
    owner: string,
    command: InterviewCommand & {
      _requirementCheck?: { revision: string; observation: string; question: string };
    },
  ) => Promise<Reply>;
  dispatch: (id?: string) => Promise<boolean>;
  workerSecret?: string;
  background?: (promise: Promise<unknown>) => void;
};
const statuses: Record<string, number> = {
  session_not_found: 404,
  question_not_found: 404,
  run_not_found: 404,
  catalog_changed: 409,
  command_id_reused: 409,
  stale_revision: 409,
  stale_stage: 409,
  session_closed: 409,
  finish_required: 409,
  debrief_selection_changed: 409,
  comparison_in_progress: 409,
  comparison_expired: 409,
  comparison_unavailable: 503,
  comparison_exhausted: 409,
  run_not_ready: 409,
  run_already_attached: 409,
  at_final_stage: 409,
  no_answer: 409,
  review_already_requested: 409,
  consent_required: 403,
  subscription_required: 403,
  quota: 429,
  session_limit: 429,
};
// A pull worker and the ordinary HTTP path share the durable dispatch table.
// Only a server-held secret admits a caller to the cross-account pull worker.
export function interviewHandler(deps: Dependencies) {
  return async (req: Request) => {
    const headers = new Headers({
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    });
    const reply = (status: number, body: unknown) => Response.json(body, { status, headers });
    const origin = req.headers.get('origin');
    if (origin && !deps.origins.includes(origin)) {
      return reply(403, { error: 'origin_not_allowed' });
    }
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (req.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
    try {
      if (new URL(req.url).pathname.endsWith('/drain')) {
        if (
          !deps.workerSecret || req.headers.get('authorization') !== 'Bearer ' + deps.workerSecret
        ) return reply(403, { error: 'forbidden' });
        return reply(200, { processed: await deps.dispatch() });
      }
      const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
      if (!token || token.length > 8192) return reply(401, { error: 'authentication_required' });
      const identity = await deps.authenticate(req, token);
      if (!identity) return reply(401, { error: 'authentication_required' });
      let raw: unknown;
      try {
        raw = JSON.parse(
          new TextDecoder('utf8', { fatal: true }).decode(await readBody(req, 32768)),
        );
      } catch (e) {
        if (e instanceof HttpError) return reply(e.status, { error: e.code });
        return reply(400, { error: 'invalid_request' });
      }
      const parsed = commands.safeParse(raw);
      if (!parsed.success) return reply(400, { error: 'invalid_request' });
      const command = parsed.data;
      let check;
      if (deps.designContext && (command.action === 'answer' || command.action === 'revise')) {
        const context = await deps.designContext(identity.userId, command.sessionId);
        const feedback = context && designRequirementFeedback(context, command.answer);
        if (feedback && context) check = { revision: context.revision, ...feedback };
      }
      const data = await deps.call(
        identity.userId,
        check ? { ...command, _requirementCheck: check } : command,
      );
      if (data.error) return reply(statuses[data.error] ?? 400, data);
      if (parsed.data.action === 'requestReview') {
        const job = data.events?.find((e) => e.seq === data.revision)?.reviewId;
        if (job) {
          // A lost wake-up leaves the pending row available to the scheduled drain.
          const wake = deps.dispatch(job).catch(() => false);
          if (deps.background) {
            try {
              deps.background(wake);
            } catch {
              await wake;
            }
          } else await wake;
        }
      }
      return reply(200, data);
    } catch {
      return reply(503, { error: 'interview_unavailable' });
    }
  };
}
