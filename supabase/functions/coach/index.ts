import { createClient } from '@supabase/supabase-js';
import { createBillingAuth } from '../billing/store.ts';
import { createCoachHandler } from './handler.ts';
import { createOpenAiCoach } from './provider.ts';

function configuredHandler() {
  function required(name: string) {
    const value = Deno.env.get(name)?.trim();
    if (!value) throw new Error('Coach configuration missing');
    return value;
  }
  function cap(name: string) {
    const value = Number(required(name));
    if (!Number.isInteger(value) || value < 1 || value > 2147483647) throw new Error('Invalid cap');
    return value;
  }
  const origins = required('COACH_ALLOWED_ORIGINS').split(',').map((value) => value.trim());
  if (
    origins.some((value) => new URL(value).origin !== value || new URL(value).protocol !== 'https:')
  ) {
    throw new Error('Invalid origin');
  }
  const url = required('SUPABASE_URL');
  const project = new URL(url);
  if (project.protocol !== 'https:' || project.origin !== url) {
    throw new Error('Invalid project URL');
  }
  const userCap = cap('COACH_DAILY_USER_CAP');
  const globalCap = cap('COACH_DAILY_GLOBAL_CAP');
  const client = createClient(url, required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(5000) }) },
  });
  return createCoachHandler(
    origins,
    createBillingAuth(url, required('SUPABASE_ANON_KEY')),
    async (userId) => {
      const { data, error } = await client.rpc('iwb_reserve_coach', {
        account_id: userId,
        user_cap: userCap,
        global_cap: globalCap,
      });
      if (error || !['allowed', 'quota', 'inactive'].includes(data)) {
        throw new Error('Coach unavailable');
      }
      return data;
    },
    createOpenAiCoach(required('OPENAI_API_KEY'), required('COACH_OPENAI_MODEL')),
    async (args) => {
      const { data, error } = await client.rpc('iwb_chat_receipt', {
        ...args,
        user_cap: userCap,
        global_cap: globalCap,
      });
      if (error || !data) throw new Error('Chat receipt unavailable');
      return data;
    },
  );
}

let handler: (request: Request) => Promise<Response>;
try {
  handler = configuredHandler();
} catch {
  handler = () =>
    Promise.resolve(Response.json({ error: 'coach_not_configured' }, { status: 503 }));
}
Deno.serve(handler);
