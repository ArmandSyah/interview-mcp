create or replace function iwb_private.code_run_view(r iwb_private.code_runs) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_strip_nulls(jsonb_build_object('runId',r.id,'sessionId',r.session_id,'attemptId',r.attempt_id,
    'problemId',r.problem_id,'questionRevision',r.question_revision,'draftRevision',r.draft_revision,
    'language',r.language,'mode',r.mode,'sourceDigest',r.source_hash,'status',r.status,'completedCases',r.completed_cases,
    'allowance',case when r.status='finished' then 'used' when r.status in ('canceled','unavailable') then 'released' else 'reserved' end))
    || case when r.report is null then '{}'::jsonb else jsonb_build_object('report',r.report) end;
$$;

create or replace function public.iwb_code_run(action text, candidate uuid, args jsonb) returns jsonb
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
  if args->>'workerAvailable'='false' then return '{"error":"execution_unavailable"}'; end if;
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
  if (select count(*) from iwb_private.code_runs where owner_id=candidate and status not in ('unavailable','canceled') and created_at>now()-interval '1 day')>=100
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

-- One purchased review per finished interview. Reading it never consumes another unit.
create table iwb_private.interview_debriefs (
  session_id uuid primary key references iwb_private.interview_sessions on delete cascade,
  evidence_seqs int[] not null,
  document jsonb not null,
  created_at timestamptz not null default now()
);
alter table iwb_private.interview_debriefs enable row level security;
revoke all on iwb_private.interview_debriefs from public,anon,authenticated;

create function public.iwb_interview_debrief(owner_arg uuid, session_arg uuid, selected int[],
  user_cap integer, global_cap integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  s iwb_private.interview_sessions;
  saved iwb_private.interview_debriefs;
  source jsonb;
  turns jsonb;
  related jsonb;
  document jsonb;
  selection int[];
  reservation text;
begin
  select * into s from iwb_private.interview_sessions
    where id=session_arg and owner_id=owner_arg for update;
  if not found then return '{"error":"session_not_found"}'; end if;
  select array_agg(distinct n order by n) into selection from unnest(selected) n;
  select * into saved from iwb_private.interview_debriefs where session_id=s.id;
  if found then
    if selected is not null and selection is distinct from saved.evidence_seqs then
      return '{"error":"debrief_selection_changed"}';
    end if;
    return jsonb_build_object('debrief',saved.document);
  end if;
  if selected is null then return '{"debrief":null}'; end if;
  if s.status<>'finished' then return '{"error":"finish_required"}'; end if;
  if coalesce(cardinality(selection),0) not between 1 and 6 then return '{"error":"invalid_evidence"}'; end if;
  select payload into strict source from public.iwb_content
    where (kind,problem_id,revision)=(s.kind,s.question_id,s.question_revision);
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('turn',e.seq,'stage',e.body->'stage',
      'answer',e.body->'answer','diagram',e.body->'diagram','run',e.body->'evidence',
      'observation',feedback.item->'observation', 'question',feedback.item->'question',
      'feedbackSource',feedback.item->'source','feedbackTurn',coalesce(review.seq,e.seq))) order by e.seq)
    into turns from iwb_private.interview_events e
    left join lateral (
      select reviewed.seq,coalesce(reviewed.deferred_feedback,reviewed.body->'feedback') as item
      from iwb_private.interview_events reviewed
      where reviewed.session_id=e.session_id and reviewed.body->>'action'='reviewReady'
        and (reviewed.body->>'answerSeq')::int=e.seq order by reviewed.seq desc limit 1
    ) review on true
    cross join lateral (select coalesce(review.item,e.deferred_feedback,e.body->'feedback') as item) feedback
    where e.session_id=s.id and e.seq=any(selection)
      and e.body->>'action' in ('answer','revise','attachRun','shareRun');
  if coalesce(jsonb_array_length(turns),0)<>cardinality(selection) then return '{"error":"invalid_evidence"}'; end if;
  select jsonb_build_object('id',c.problem_id,'title',c.payload->>'title','kind',c.kind)
    into related from public.iwb_content c
    cross join lateral (
      select count(*) n from (
        select jsonb_array_elements_text(coalesce(c.payload->'tags','[]') || coalesce(c.payload->'pattern_tags','[]'))
        intersect
        select jsonb_array_elements_text(coalesce(source->'tags','[]') || coalesce(source->'pattern_tags','[]'))
      ) common
    ) overlap_count
    where c.kind=s.kind and c.available and c.problem_id<>s.question_id and overlap_count.n>0
    order by overlap_count.n desc,c.problem_id limit 1;
  document:=jsonb_strip_nulls(jsonb_build_object('questionId',s.question_id,'title',source->>'title',
    'questionRevision',s.question_revision,'turns',turns,'related',related,
    'practiceDecision',case when s.kind='design' then source#>>'{scenarios,0}'
      else source#>>'{follow_up_questions,0}' end));
  reservation:=public.iwb_reserve_coach(owner_arg,user_cap,global_cap);
  if reservation='inactive' then return '{"error":"subscription_required"}'; end if;
  if reservation<>'allowed' then return '{"error":"quota"}'; end if;
  insert into iwb_private.interview_debriefs(session_id,evidence_seqs,document) values(s.id,selection,document);
  return jsonb_build_object('debrief',document);
end;
$$;
revoke all on function public.iwb_interview_debrief(uuid,uuid,int[],integer,integer) from public,anon,authenticated;
grant execute on function public.iwb_interview_debrief(uuid,uuid,int[],integer,integer) to service_role;

-- Leave earlier timestamps unknown. Measure new work with the database clock.
alter table iwb_private.code_runs add column started_at timestamptz, add column ended_at timestamptz;
create function iwb_private.time_code_run() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='running' and new.started_at is null then new.started_at:=clock_timestamp(); end if;
  if new.status in ('finished','unavailable','canceled') then new.ended_at:=clock_timestamp(); end if;
  return new;
end;
$$;
create trigger time_code_run before update of status on iwb_private.code_runs for each row
  when (old.status is distinct from new.status) execute function iwb_private.time_code_run();
