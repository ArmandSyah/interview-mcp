-- Preserve the latest job for polling and cancellation. A retry that has not
-- passed can also show the last completed report in this interview.
create or replace function public.iwb_latest_code_run(candidate uuid,problem text,interview uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  latest iwb_private.code_runs;
  previous iwb_private.code_runs;
  result jsonb;
begin
  perform iwb_private.expire_code_runs();
  select * into latest from iwb_private.code_runs
    where owner_id=candidate and problem_id=problem and session_id is not distinct from interview
    order by created_at desc,id desc limit 1;
  if not found then return '{"run":null}'::jsonb; end if;
  result:=jsonb_build_object('run',iwb_private.code_run_view(latest));
  if latest.report->>'allPassed' is distinct from 'true' then
    select * into previous from iwb_private.code_runs
      where owner_id=candidate and problem_id=problem and session_id is not distinct from interview
        and (created_at,id)<(latest.created_at,latest.id) and status='finished' and report is not null
      order by created_at desc,id desc limit 1;
    if found then
      result:=result || jsonb_build_object('previous',iwb_private.code_run_view(previous));
    end if;
  end if;
  return result;
end; $$;
revoke all on function public.iwb_latest_code_run(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.iwb_latest_code_run(uuid,text,uuid) to service_role;
