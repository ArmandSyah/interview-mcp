-- Enable daily cleanup on Supabase even when the project has no model worker.
-- Local databases without Supabase Cron use the operator's external scheduler.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    return;
  end if;
  create extension if not exists pg_cron;
  perform cron.schedule('iwb-expire-online-interviews', '17 4 * * *',
                        'select iwb_private.expire_online_interviews()');
end;
$$;
