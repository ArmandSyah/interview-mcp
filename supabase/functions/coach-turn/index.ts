import { createClient } from '@supabase/supabase-js';
import { createBillingAuth } from '../billing/store.ts';
import { createRuntime } from './agentcore.ts';
import { createTurnHandler } from './handler.ts';

function required(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error('Missing pilot configuration');
  return value;
}
function configure() {
  const url = required('SUPABASE_URL');
  if (new URL(url).origin !== url || new URL(url).protocol !== 'https:') {
    throw new Error('Invalid project');
  }
  const origins = required('COACH_ALLOWED_ORIGINS').split(',').map((s) => s.trim());
  if (origins.some((s) => new URL(s).origin !== s || new URL(s).protocol !== 'https:')) {
    throw new Error('Invalid origin');
  }
  const accounts = new Set(
    (Deno.env.get('COACH_TURN_ACCOUNTS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  );
  const caps = {
    user_cap: Number(required('COACH_DAILY_USER_CAP')),
    global_cap: Number(required('COACH_DAILY_GLOBAL_CAP')),
  };
  if (Object.values(caps).some((n) => !Number.isInteger(n) || n < 1 || n > 2147483647)) {
    throw new Error('Invalid cap');
  }
  const client = createClient(url, required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(5000) }) },
  });
  return createTurnHandler(
    origins,
    accounts,
    createBillingAuth(url, required('SUPABASE_ANON_KEY')),
    async (operation, owner_id, turn, extra = {}) => {
      const { data, error } = await client.rpc('iwb_coach_turn', {
        operation,
        owner_id,
        turn,
        ...extra,
        ...(operation === 'start' ? caps : {}),
      });
      if (error || !data) throw new Error('Turn storage unavailable');
      return data;
    },
    createRuntime({
      runtimeArn: required('COACH_RUNTIME_ARN'),
      qualifier: required('COACH_RUNTIME_QUALIFIER'),
      tokenOrigin: required('COACH_COGNITO_ORIGIN'),
      clientId: required('COACH_COGNITO_CLIENT_ID'),
      clientSecret: required('COACH_COGNITO_CLIENT_SECRET'),
    }),
  );
}
let handler;
try {
  handler = configure();
} catch {
  handler = () => Response.json({ error: 'coach_not_configured' }, { status: 503 });
}
Deno.serve(handler);
