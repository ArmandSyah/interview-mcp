-- Legacy workers do not advertise microVMs and cannot claim new work.
alter table iwb_private.code_runs drop constraint code_runs_language_check;
alter table iwb_private.code_runs add constraint code_runs_language_check check
  (language in ('python','cpp','go','java','csharp','rust','javascript','typescript'));

create table iwb_private.microvm_health (
  language text primary key check (language in
    ('python','cpp','go','java','csharp','rust','javascript','typescript')),
  last_seen timestamptz not null
);
alter table iwb_private.microvm_health enable row level security;
revoke all on iwb_private.microvm_health from public,anon,authenticated;
grant select,insert,update on iwb_private.microvm_health to service_role;
grant usage on schema iwb_private to service_role;

create function public.iwb_microvm_languages(heartbeat text[]) returns text[]
language plpgsql security invoker set search_path='' as $$
begin
  insert into iwb_private.microvm_health(language,last_seen)
    select distinct lang,now() from unnest(heartbeat) lang
    on conflict(language) do update set last_seen=excluded.last_seen;
  return array(select language from iwb_private.microvm_health
    where last_seen>now()-interval '60 seconds' order by language);
end; $$;
revoke all on function public.iwb_microvm_languages(text[]) from public,anon,authenticated;
grant execute on function public.iwb_microvm_languages(text[]) to service_role;

-- The canonical typed signature and grading cases live under the Python key for all languages.
-- Dispatch only to a worker that tested this language. Empty claims from older workers return null.
create or replace function public.iwb_judge_work(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r iwb_private.code_runs; source_record jsonb; examples jsonb; n int;
begin
  perform iwb_private.expire_code_runs();
  if action='claim' then
    select * into r from iwb_private.code_runs where
      (status='queued' or (status='running' and lease_until<now() and claims<2))
      and language in (select jsonb_array_elements_text(args->'languages'))
      order by created_at for update skip locked limit 1;
    if not found then return 'null'; end if;
    update iwb_private.code_runs set status='running',lease=gen_random_uuid(),claims=claims+1,
      completed_cases=0,lease_until=now()+interval '60 seconds' where id=r.id returning * into r;
    select c.payload,e.cases into source_record,examples from iwb_private.judge_examples e
      join public.iwb_content c on c.kind='coding' and c.problem_id=e.problem_id and c.revision=e.revision
      where e.problem_id=r.problem_id and e.revision=r.question_revision;
    return iwb_private.code_run_view(r) || jsonb_build_object('lease',r.lease,'encrypted',r.ciphertext,
      'requestId',r.request_id,'starter',source_record->'starter_code'->>'python',
      'cases',case when r.mode='examples' then examples else source_record->'test_cases'->'python' end,
      'examples',examples);
  end if;
  select * into r from iwb_private.code_runs where id=(args->>'runId')::uuid and lease=(args->>'lease')::uuid for update;
  if not found or r.lease_until<=now() then return '{"status":"expired"}'; end if;
  if r.status='cancel_requested' then
    update iwb_private.code_runs set status='canceled',lease=null,lease_until=null,ciphertext=null where id=r.id;
    return '{"status":"canceled"}';
  end if;
  if action='progress' then
    update iwb_private.code_runs set completed_cases=(args->>'completed')::int,lease_until=now()+interval '60 seconds'
      where id=r.id returning * into r;
  elsif action='fail' then
    update iwb_private.code_runs set status='unavailable',ciphertext=null,lease=null,lease_until=null where id=r.id returning * into r;
  elsif action='finish' then
    select case when r.mode='examples' then jsonb_array_length(e.cases) else jsonb_array_length(c.payload->'test_cases'->'python') end
      into n from iwb_private.judge_examples e join public.iwb_content c on (c.kind,c.problem_id,c.revision)=('coding',e.problem_id,e.revision)
      where e.problem_id=r.problem_id and e.revision=r.question_revision;
    if n<=0 or (args->'report'->>'total')::int is distinct from n or
      (args->'report'->>'passed')::int not between 0 and n or
      (args->'report'->>'allPassed')::boolean is distinct from ((args->'report'->>'passed')::int=n)
      then raise exception 'Invalid judge result'; end if;
    update iwb_private.code_runs set status='finished',completed_cases=n,report=args->'report',
      ciphertext=null,lease=null,lease_until=null where id=r.id returning * into r;
    if r.mode='submit' and (r.report->>'allPassed')::boolean then
      update public.iwb_attempts set status='completed',completed_at=coalesce(completed_at,now())
        where id=r.attempt_id and owner_id=r.owner_id;
    end if;
  else raise exception 'Unknown operation';
  end if;
  return iwb_private.code_run_view(r);
end; $$;
