-- One label per stable question ID. A new ID needs an explicit assignment.
-- The browser payload contains only the candidate view, never the grading bank.
create table iwb_private.question_access (
  kind text not null check (kind in ('coding','design')),
  problem_id text not null,
  tier text not null references iwb_private.plan_policy(tier),
  browser_payload jsonb,
  primary key (kind,problem_id),
  check (browser_payload is null or (
    jsonb_typeof(browser_payload)='object' and browser_payload->>'id'=problem_id and
    not browser_payload ?| array['test_cases','canonical_solution_md','suboptimal_solutions']
  ))
);
alter table iwb_private.question_access enable row level security;
revoke all on iwb_private.question_access from public,anon,authenticated;
-- The entire bank that shipped before this migration remains available.
insert into iwb_private.question_access(kind,problem_id,tier)
select distinct kind,problem_id,'free' from public.iwb_content;

create function iwb_private.may_practice(account uuid, category text, question text) returns boolean
language sql set search_path='' as $$
  select exists(select from iwb_private.question_access q where q.kind=category and q.problem_id=question
    and case q.tier when 'free' then true else (iwb_private.current_policy(account)).tier='pro' end)
$$;
revoke all on function iwb_private.may_practice(uuid,text,text) from public,anon,authenticated;

-- The caller cannot supply an account or a tier. Only publish a reviewed candidate payload.
create function public.iwb_question(category text, question text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
     or not iwb_private.may_practice(auth.uid(),category,question) then
    raise exception 'Question requires an active plan.' using errcode='42501';
  end if;
  return (select q.browser_payload from iwb_private.question_access q
    join public.iwb_content c using(kind,problem_id) where q.kind=category and q.problem_id=question and c.available);
end;
$$;
revoke all on function public.iwb_question(text,text) from public,anon,authenticated;
grant execute on function public.iwb_question(text,text) to authenticated;

-- Gate both new sessions and content calls on existing attempts. A snapshot or
-- checkpoint belongs to the candidate and remains readable after expiry.
alter function public.iwb_practice(text,jsonb) rename to practice_before_plans;
alter function public.practice_before_plans(text,jsonb) set schema iwb_private;
revoke all on function iwb_private.practice_before_plans(text,jsonb) from public,anon,authenticated;
create function public.iwb_practice(operation text, arguments jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  account uuid:=auth.uid();
  category text;
  question text;
  data jsonb;
begin
  if operation in ('start_problem','start_design_session') then
    category:=case operation when 'start_problem' then 'coding' else 'design' end;
    question:=arguments->>'problem_id';
  elsif operation in ('get_problem_description','get_hint','get_local_execution_plan','record_local_execution') then
    category:='coding';
    if operation='get_hint' and arguments->>'attempt_id' is null then
      select problem_id into question from public.iwb_attempts where owner_id=account and status='in_progress'
        order by started_at desc,id limit 1;
    else
      select problem_id into question from public.iwb_attempts where owner_id=account and id=(arguments->>'attempt_id')::uuid;
    end if;
  elsif operation in ('get_design_session','get_design_brief','get_design_hint','finish_design_session','evaluate_design') then
    category:='design';
    select problem_id into question from public.iwb_design_sessions where owner_id=account and id=(arguments->>'session_id')::uuid;
  end if;
  if question is not null and not iwb_private.may_practice(account,category,question) then
    raise exception 'Question requires an active plan.' using errcode='42501';
  end if;
  data:=iwb_private.practice_before_plans(operation,arguments);
  if operation in ('list_problems','list_design_problems') then
    category:=case operation when 'list_problems' then 'coding' else 'design' end;
    select coalesce(jsonb_agg(item || jsonb_build_object('tier',q.tier) order by item->>'id'),'[]')
    into data from jsonb_array_elements(data) item join iwb_private.question_access q
      on q.kind=category and q.problem_id=item->>'id';
  end if;
  return data;
end;
$$;
revoke all on function public.iwb_practice(text,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_practice(text,jsonb) to authenticated;

-- Listing and exporting history must not reissue the current prompt or examples.
create function iwb_private.visible_interview(account uuid, item jsonb) returns jsonb
language sql set search_path='' as $$
  select case when iwb_private.may_practice(account,item->>'kind',item->>'questionId') then item
    else item - array['prompt','publicExamples'] end
$$;
revoke all on function iwb_private.visible_interview(uuid,jsonb) from public,anon,authenticated;
alter function public.iwb_interview_session(uuid,jsonb,integer,integer) set schema iwb_private;
revoke all on function iwb_private.iwb_interview_session(uuid,jsonb,integer,integer) from service_role,public,anon,authenticated;
create function public.iwb_interview_session(owner_arg uuid, command jsonb, user_cap integer default 20,
  global_cap integer default 1000) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  action text:=command->>'action';
  category text;
  question text;
  data jsonb;
begin
  if action='start' then
    category:=command->>'kind';
    question:=command->>'questionId';
  elsif action not in ('list','read','export','cancel','delete','consent') then
    select kind,question_id into category,question from iwb_private.interview_sessions
      where owner_id=owner_arg and id=(command->>'sessionId')::uuid;
  end if;
  if question is not null and not iwb_private.may_practice(owner_arg,category,question) then
    return '{"error":"subscription_required"}';
  end if;
  data:=iwb_private.iwb_interview_session(owner_arg,command,user_cap,global_cap);
  if data ? 'sessions' then
    return jsonb_build_object('sessions',coalesce((select jsonb_agg(iwb_private.visible_interview(owner_arg,item) order by n)
      from jsonb_array_elements(data->'sessions') with ordinality e(item,n)),'[]'::jsonb));
  elsif data ? 'interview' then
    return jsonb_set(data,'{interview}',iwb_private.visible_interview(owner_arg,data->'interview'));
  end if;
  return iwb_private.visible_interview(owner_arg,data);
end;
$$;
revoke all on function public.iwb_interview_session(uuid,jsonb,integer,integer) from public,anon,authenticated;
grant execute on function public.iwb_interview_session(uuid,jsonb,integer,integer) to service_role;

-- Existing reports remain readable regardless of plan. Only a new purchase needs access.
create or replace function public.iwb_interview_debrief(owner_arg uuid, session_arg uuid, selected int[],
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
  if not (iwb_private.current_policy(owner_arg)).debrief or
     not iwb_private.may_practice(owner_arg,s.kind,s.question_id) then
    return '{"error":"subscription_required"}';
  end if;
  reservation:=public.iwb_reserve_coach(owner_arg,user_cap,global_cap);
  if reservation='inactive' then return '{"error":"subscription_required"}'; end if;
  if reservation<>'allowed' then return '{"error":"quota"}'; end if;
  insert into iwb_private.interview_debriefs(session_id,evidence_seqs,document) values(s.id,selection,document);
  return jsonb_build_object('debrief',document);
end;
$$;

alter function public.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) set schema iwb_private;
revoke all on function iwb_private.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.iwb_compare_debrief(owner_arg uuid, session_arg uuid, operation text,
  lease uuid default null, observations jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if operation='claim' and exists(select from iwb_private.interview_sessions s
     join iwb_private.interview_debriefs d on d.session_id=s.id
     where s.owner_id=owner_arg and s.id=session_arg and not d.document ? 'designComparison'
     and (not (iwb_private.current_policy(owner_arg)).debrief or
          not iwb_private.may_practice(owner_arg,s.kind,s.question_id))) then
    return '{"error":"subscription_required"}';
  end if;
  return iwb_private.iwb_compare_debrief(owner_arg,session_arg,operation,lease,observations);
end;
$$;
revoke all on function public.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) to service_role;

-- Apply the policy under the existing admission lock, after the idempotency check.
create or replace function public.iwb_code_run(action text, candidate uuid, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  r iwb_private.code_runs;
  a public.iwb_attempts;
  s record;
  current_revision text;
  policy iwb_private.plan_policy;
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
  if not iwb_private.may_practice(candidate,'coding',wanted) then return '{"error":"subscription_required"}'; end if;
  policy:=iwb_private.current_policy(candidate);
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
  if (select count(*) from iwb_private.code_runs where owner_id=candidate and status not in ('unavailable','canceled') and created_at>now()-policy.run_period)>=policy.run_limit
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
