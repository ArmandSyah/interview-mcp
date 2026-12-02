-- A run is a durable job. Candidate programs have no access to these tables.
create table iwb_private.judge_examples (
  kind text generated always as ('coding') stored,
  problem_id text not null,
  revision text not null,
  cases jsonb not null check (jsonb_typeof(cases) = 'array'),
  primary key (problem_id, revision),
  foreign key (kind,problem_id,revision) references public.iwb_content(kind,problem_id,revision)
);
create table iwb_private.code_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  session_id uuid,
  attempt_id uuid not null,
  problem_id text not null,
  question_revision text not null,
  draft_revision text not null,
  language text not null check (language = 'python'),
  mode text not null check (mode in ('examples','tests','submit')),
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  request_hash text not null,
  ciphertext text,
  status text not null default 'queued' check (status in ('queued','running','cancel_requested','finished','unavailable','canceled')),
  report jsonb,
  completed_cases int not null default 0,
  lease uuid,
  lease_until timestamptz,
  claims int not null default 0,
  created_at timestamptz not null default now(),
  unique(owner_id,request_id),
  foreign key(attempt_id,owner_id) references public.iwb_attempts(id,owner_id) on delete cascade,
  foreign key(problem_id,question_revision) references iwb_private.judge_examples(problem_id,revision)
);
create index iwb_code_run_queue on iwb_private.code_runs (created_at) where status in ('queued','running','cancel_requested');
create index iwb_code_run_usage on iwb_private.code_runs (owner_id,created_at);
alter table iwb_private.judge_examples enable row level security;
alter table iwb_private.code_runs enable row level security;
revoke all on iwb_private.judge_examples, iwb_private.code_runs from public,anon,authenticated;

create function iwb_private.code_run_view(r iwb_private.code_runs) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_strip_nulls(jsonb_build_object('runId',r.id,'sessionId',r.session_id,'attemptId',r.attempt_id,
    'problemId',r.problem_id,'questionRevision',r.question_revision,'draftRevision',r.draft_revision,
    'language',r.language,'mode',r.mode,'sourceDigest',r.source_hash,'status',r.status,'completedCases',r.completed_cases))
    || case when r.report is null then '{}'::jsonb else jsonb_build_object('report',r.report) end;
$$;

create function iwb_private.expire_code_runs() returns void language sql set search_path='' as $$
  update iwb_private.code_runs set status=case when status='cancel_requested' then 'canceled' else 'unavailable' end,
    ciphertext=null,lease=null,lease_until=null
    where status in ('queued','running','cancel_requested') and
    (created_at < now()-interval '1 hour' or (lease_until < now() and (status='cancel_requested' or claims>=2)));
$$;

create function public.iwb_code_run(action text, candidate uuid, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  r iwb_private.code_runs;
  a public.iwb_attempts;
  s record;
  current_revision text;
  linked_session uuid := (args->>'sessionId')::uuid;
  linked_attempt uuid := (args->>'attemptId')::uuid;
  wanted text := args->>'problemId';
begin
  perform iwb_private.expire_code_runs();
  if action in ('read','cancel') then
    select * into r from iwb_private.code_runs where id=(args->>'runId')::uuid and owner_id=candidate for update;
    if not found then return '{"error":"not_found"}'; end if;
    if action='cancel' and r.status in ('queued','running') then
      update iwb_private.code_runs set status=case when status='queued' then 'canceled' else 'cancel_requested' end,
        ciphertext=null where id=r.id returning * into r;
    end if;
    return iwb_private.code_run_view(r);
  end if;
  if action <> 'create' then return '{"error":"unknown_action"}'; end if;
  -- Serialize admissions so a retry and the capacity checks see one decision.
  perform pg_advisory_xact_lock(28101393);
  select * into r from iwb_private.code_runs where owner_id=candidate and request_id=(args->>'requestId')::uuid;
  if found then
    if r.request_hash<>args->>'fingerprint' then return '{"error":"request_conflict"}'; end if;
    return iwb_private.code_run_view(r);
  end if;
  if linked_session is not null then
    select id,question_revision,question_id,status,kind,consent into s from iwb_private.interview_sessions
      where id=linked_session and owner_id=candidate for share;
    if not found then return '{"error":"not_found"}'; end if;
    if s.kind<>'coding' or s.question_id<>wanted or s.status<>'active' or
      coalesce((s.consent->>'execution')::boolean,false)=false then return '{"error":"session_ineligible"}'; end if;
    current_revision := s.question_revision;
    if linked_attempt is null then
      select attempt_id into linked_attempt from iwb_private.code_runs where
        session_id=linked_session and owner_id=candidate and language=args->>'language' order by created_at desc limit 1;
    end if;
  end if;
  if linked_attempt is not null then
    select * into a from public.iwb_attempts where id=linked_attempt and owner_id=candidate;
    if not found then return '{"error":"not_found"}'; end if;
    if a.problem_id<>wanted or a.language<>args->>'language' or
      (current_revision is not null and a.revision<>current_revision) then return '{"error":"revision_conflict"}'; end if;
    current_revision:=a.revision;
  end if;
  if current_revision is null then
    select revision into current_revision from public.iwb_content where kind='coding' and problem_id=wanted and available;
  end if;
  if current_revision is null or (args ? 'questionRevision' and args->>'questionRevision'<>current_revision)
    or not exists(select from iwb_private.judge_examples where problem_id=wanted and revision=current_revision)
    then return '{"error":"revision_conflict"}'; end if;
  if (select count(*) from iwb_private.code_runs where owner_id=candidate and created_at>now()-interval '1 day')>=100
     or (select count(*) from iwb_private.code_runs where created_at>now()-interval '1 day')>=2000
     or (select count(*) from iwb_private.code_runs where owner_id=candidate and status in ('queued','running','cancel_requested'))>=3
     or (select count(*) from iwb_private.code_runs where status in ('queued','running','cancel_requested'))>=48
    then return '{"error":"capacity"}'; end if;
  if linked_attempt is null then
    insert into public.iwb_attempts(owner_id,problem_id,revision,language)
      values(candidate,wanted,current_revision,args->>'language') returning id into linked_attempt;
  end if;
  insert into iwb_private.code_runs(owner_id,request_id,session_id,attempt_id,problem_id,question_revision,
      draft_revision,language,mode,source_hash,request_hash,ciphertext)
    values(candidate,(args->>'requestId')::uuid,linked_session,linked_attempt,wanted,current_revision,
      args->>'draftRevision',args->>'language',args->>'mode',args->>'sourceDigest',args->>'fingerprint',args->>'ciphertext')
    returning * into r;
  return iwb_private.code_run_view(r);
end; $$;

create function public.iwb_judge_work(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r iwb_private.code_runs; source_record jsonb; examples jsonb; n int;
begin
  perform iwb_private.expire_code_runs();
  if action='claim' then
    select * into r from iwb_private.code_runs where status='queued' or
      (status='running' and lease_until<now() and claims<2)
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

revoke all on function public.iwb_code_run(text,uuid,jsonb),public.iwb_judge_work(text,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_code_run(text,uuid,jsonb),public.iwb_judge_work(text,jsonb) to service_role;
