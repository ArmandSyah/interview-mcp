alter table iwb_private.code_runs add foreign key(session_id)
  references iwb_private.interview_sessions(id) on delete cascade;
create index iwb_code_run_session on iwb_private.code_runs(session_id) where session_id is not null;

create function iwb_private.cancel_interview_runs() returns trigger
language plpgsql set search_path='' as $$
begin
  update iwb_private.code_runs set ciphertext=null,
    status=case when status='queued' then 'canceled' else 'cancel_requested' end
    where session_id=new.id and status in ('queued','running');
  return new;
end; $$;
create trigger cancel_interview_runs after update of consent,status on iwb_private.interview_sessions
for each row when ((old.consent->>'execution'='true' and new.consent->>'execution' is distinct from 'true')
  or (old.status='active' and new.status<>'active')) execute function iwb_private.cancel_interview_runs();

-- A terminal report identifies the exact draft and the installed grading software.
create function iwb_private.bind_judge_report() returns trigger
language plpgsql set search_path='' as $$
begin
  if jsonb_typeof(new.report->'passed') is distinct from 'number' or
    new.report->>'origin' is distinct from 'judge-verified' or
    coalesce(new.report->>'runtimeDigest','') !~ '^[a-f0-9]{64}$' or
    coalesce(new.report->>'driverDigest','') !~ '^[a-f0-9]{64}$' then
    raise exception 'Missing grading provenance';
  end if;
  new.report := new.report || jsonb_build_object('sourceDigest',new.source_hash,
      'questionRevision',new.question_revision,'draftRevision',new.draft_revision,'mode',new.mode);
  return new;
end; $$;
create trigger bind_judge_report before update of status on iwb_private.code_runs
for each row when (new.status='finished' and old.status<>'finished') execute function iwb_private.bind_judge_report();

-- One row per runtime. Workers write after their local guest self-test succeeds.
create table iwb_private.judge_runtime_health (
  language text primary key check (language='python'), last_seen timestamptz not null
);
alter table iwb_private.judge_runtime_health enable row level security;
revoke all on iwb_private.judge_runtime_health from public,anon,authenticated;
create function public.iwb_judge_health(heartbeat boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if heartbeat then
    insert into iwb_private.judge_runtime_health(language,last_seen) values('python',clock_timestamp())
      on conflict(language) do update set last_seen=excluded.last_seen
      where iwb_private.judge_runtime_health.last_seen<now()-interval '10 seconds';
  end if;
  return exists(select from iwb_private.judge_runtime_health where last_seen>now()-interval '60 seconds');
end; $$;
revoke all on function public.iwb_judge_health(boolean) from public,anon,authenticated;
grant execute on function public.iwb_judge_health(boolean) to service_role;

create index iwb_code_run_recovery on iwb_private.code_runs(owner_id,problem_id,session_id,created_at desc,id desc);
create function public.iwb_latest_code_run(candidate uuid,problem text,interview uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r iwb_private.code_runs;
begin
  perform iwb_private.expire_code_runs();
  select * into r from iwb_private.code_runs where owner_id=candidate and problem_id=problem
    and session_id is not distinct from interview order by created_at desc,id desc limit 1;
  return jsonb_build_object('run',case when found then iwb_private.code_run_view(r) end);
end; $$;
revoke all on function public.iwb_latest_code_run(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.iwb_latest_code_run(uuid,text,uuid) to service_role;
