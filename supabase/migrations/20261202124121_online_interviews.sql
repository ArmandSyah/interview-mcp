-- Account-owned, revisioned interviews. Only the authenticated Edge handler can
-- supply an owner to the service-role RPC. Content is immutable at a revision.
create table iwb_private.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('coding','design')),
  question_id text not null, question_revision text not null,
  mode text not null check(mode in ('guided','mock')),
  graph_version integer not null default 1, rubric_version integer not null default 1,
  feedback_version integer not null default 1,
  consent jsonb not null,
  stage text not null, revision integer not null default 1,
  status text not null default 'active' check(status in ('active','finished','cancelled')),
  updated_at timestamptz not null default now(),
  foreign key(kind,question_id,question_revision) references public.iwb_content(kind,problem_id,revision)
);
create index interview_owner_activity on iwb_private.interview_sessions(owner_id,updated_at desc,id);
create table iwb_private.interview_events (
  session_id uuid not null references iwb_private.interview_sessions on delete cascade,
  seq integer not null, body jsonb not null, deferred_feedback jsonb, primary key(session_id,seq)
);
create unique index interview_run_attachment on iwb_private.interview_events(session_id,(body#>>'{evidence,runId}'))
 where body->>'action'='attachRun';
create table iwb_private.interview_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  command_id uuid not null, binding text not null, session_id uuid not null,
  header jsonb not null, created_at timestamptz not null default now(), primary key(owner_id,command_id)
);
create index interview_receipts_session on iwb_private.interview_receipts(session_id);
-- A Postgres work queue. Enqueue and event creation share one transaction.
-- Recovery claims an expired lease with a new token; an old worker cannot publish.
create table iwb_private.interview_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references iwb_private.interview_sessions on delete cascade,
  answer_seq integer not null, state text not null default 'pending',
  token uuid, lease_until timestamptz, attempts integer not null default 0,
  unique(session_id,answer_seq)
);
create index interview_review_dispatch on iwb_private.interview_reviews(state,lease_until);
alter table iwb_private.interview_sessions enable row level security;
alter table iwb_private.interview_events enable row level security;
alter table iwb_private.interview_reviews enable row level security;
alter table iwb_private.interview_receipts enable row level security;
revoke all on iwb_private.interview_sessions,iwb_private.interview_events,iwb_private.interview_reviews,iwb_private.interview_receipts from public,anon,authenticated;

create function iwb_private.interview_stages(kind text) returns text[]
language sql immutable set search_path='' as $$
 select case kind when 'design' then array['scope','data','interfaces','path','capacity','review']
 else array['intake','approach','implementation','debugging','transfer','review'] end
$$;

create function iwb_private.interview_prompt(kind text, phase text, content jsonb) returns text
language sql immutable set search_path='' as $$
 select case when kind='design' then concat_ws(E'\n\n',
   case phase when 'scope' then split_part(content->>'brief_md',E'\n\n',1)
     when 'data' then content#>>'{requirements,0}' when 'interfaces' then content#>>'{requirements,1}'
     when 'path' then coalesce(nullif(concat_ws(' → ',content#>>'{starter_diagram,source}',content#>>'{starter_diagram,target}'),''),content#>>'{requirements,0}')
     when 'capacity' then content#>>'{constraints,0}' when 'review' then content#>>'{scenarios,1}' end,
   case when phase='path' then concat_ws(' ',content#>>'{starter_diagram,label}','Trace the operation. Which component decides the result that the caller sees?')
   else (select row->>'prompt' from jsonb_array_elements(content->'rubric') row where row->>'key'=case phase
     when 'scope' then 'requirements' when 'data' then 'data' when 'interfaces' then 'api'
     when 'capacity' then 'capacity' when 'review' then 'tradeoffs' end) end)
 else case phase when 'intake' then 'What inputs and outputs does this question specify? Give one example.'
   when 'approach' then 'Describe your approach and predict what happens on a boundary case.'
   when 'implementation' then 'What behavior will you test first? Run an example to check your prediction.'
   when 'debugging' then 'Predict one intermediate value. Which operation determines that value?'
   when 'transfer' then 'Describe a boundary case and the time and space costs of your approach.'
   else 'Which claim did you test? Which assumption still needs evidence?' end end
$$;

create function iwb_private.interview_header(s iwb_private.interview_sessions) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('sessionId',s.id,'questionId',s.question_id,'questionRevision',s.question_revision,
  'kind',s.kind,'mode',s.mode,'stage',s.stage,'revision',s.revision,'status',s.status,'consent',s.consent,
  'updatedAt',s.updated_at,'graphVersion',s.graph_version,'rubricVersion',s.rubric_version,'feedbackVersion',s.feedback_version,'title',c.payload->>'title',
  'prompt',iwb_private.interview_prompt(s.kind,s.stage,c.payload)) ||
  case when s.kind='coding' then jsonb_build_object('publicExamples',coalesce((
    select jsonb_agg(jsonb_build_object('input',example->'input','output',example->'output') order by ordinal)
      from jsonb_array_elements(c.payload->'examples') with ordinality entries(example,ordinal)), '[]'::jsonb))
  else '{}'::jsonb end
 from public.iwb_content c where (c.kind,c.problem_id,c.revision)=(s.kind,s.question_id,s.question_revision)
$$;

create function iwb_private.interview_snapshot(header jsonb, after_seq integer default null)
returns jsonb language sql stable set search_path='' as $$
 select header || jsonb_build_object('events',coalesce(jsonb_agg(e.body order by e.seq),'[]'::jsonb))
 from (
  select seq,body from iwb_private.interview_events where session_id=(header->>'sessionId')::uuid
  and seq <= (header->>'revision')::int and (after_seq is null or seq>after_seq)
  order by seq
 ) e
$$;

create function public.iwb_interview_session(owner_arg uuid, command jsonb, user_cap integer default 20,
 global_cap integer default 1000) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 a text:=command->>'action'; cid uuid:=(command->>'commandId')::uuid; sid uuid:=(command->>'sessionId')::uuid;
 s iwb_private.interview_sessions%rowtype; receipt iwb_private.interview_receipts%rowtype;
 binding text:=encode(sha256(convert_to(command::text,'UTF8')),'hex');
 h jsonb; q jsonb; ev jsonb; fb jsonb; deferred jsonb; evidence jsonb; prev jsonb; stages text[]; seqno int;
 allowed text; phrase text; k text; question text; verdict text; job uuid; run_row jsonb;
 idx integer; ex jsonb; stage_index int; consulted jsonb;
begin
 if owner_arg is null then return jsonb_build_object('error','authentication_required'); end if;
 if a='list' then
   select coalesce(jsonb_agg(item order by updated_at desc,id),'[]'::jsonb) into h from
     (select iwb_private.interview_header(i) item,i.updated_at,i.id from iwb_private.interview_sessions i
      where i.owner_id=owner_arg order by i.updated_at desc,i.id limit 50 offset coalesce((command->>'offset')::integer,0)) rows;
   return jsonb_build_object('sessions',h);
 end if;
 if a in ('read','export') then
   select * into s from iwb_private.interview_sessions where id=sid and owner_id=owner_arg;
   if not found then return jsonb_build_object('error','session_not_found'); end if;
   if a='export' then
     return jsonb_build_object('format','interview-workbench.session.v1','interview',
        iwb_private.interview_snapshot(iwb_private.interview_header(s)));
   end if;
   return iwb_private.interview_snapshot(iwb_private.interview_header(s),(command->>'afterSeq')::int);
 end if;
 if cid is null then return jsonb_build_object('error','invalid_command'); end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_arg::text,7142));
 select * into receipt from iwb_private.interview_receipts where owner_id=owner_arg and command_id=cid;
 if found then
   if binding<>receipt.binding then return jsonb_build_object('error','command_id_reused'); end if;
   if receipt.header ? 'deleted' then return receipt.header; end if;
   return iwb_private.interview_snapshot(receipt.header);
 end if;
 if a='start' then
   if (command#>>'{consent,storage}')::boolean is distinct from true then return jsonb_build_object('error','consent_required'); end if;
   if (select count(*) from iwb_private.interview_sessions where owner_id=owner_arg)>=100 then return jsonb_build_object('error','session_limit'); end if;
   select payload,revision into q,k from public.iwb_content where kind=command->>'kind'
     and problem_id=command->>'questionId' and available;
   if not found then return jsonb_build_object('error','question_not_found'); end if;
   if command ? 'questionRevision' and (command->>'questionRevision')<>k then return jsonb_build_object('error','catalog_changed'); end if;
   stages:=iwb_private.interview_stages(command->>'kind');
   insert into iwb_private.interview_sessions(owner_id,kind,question_id,question_revision,mode,stage,consent)
    values (owner_arg,command->>'kind',command->>'questionId',k,command->>'mode',stages[1],command->'consent') returning * into s;
   sid:=s.id;
   ev:=jsonb_build_object('seq',1,'action','start','stage',s.stage,'at',s.updated_at);
 else
   select * into s from iwb_private.interview_sessions where id=sid and owner_id=owner_arg for update;
   if not found then return jsonb_build_object('error','session_not_found'); end if;
   if (command->>'expectedRevision')::int is distinct from s.revision then
     return jsonb_build_object('error','stale_revision','revision',s.revision);
   end if;
   if a='delete' then
     update iwb_private.interview_receipts set header=jsonb_build_object('deleted',true,'sessionId',sid),created_at=clock_timestamp()
       where owner_id=owner_arg and session_id=sid;
     delete from iwb_private.interview_sessions where id=sid;
     h:=jsonb_build_object('deleted',true,'sessionId',sid);
     insert into iwb_private.interview_receipts(owner_id,command_id,binding,session_id,header) values(owner_arg,cid,binding,sid,h);
     return h;
   end if;
   if s.status<>'active' and a<>'consent' then return jsonb_build_object('error','session_closed'); end if;
   if s.revision >= 400 and a not in ('finish','cancel','consent') then return jsonb_build_object('error','session_limit'); end if;
   if command ? 'stage' and a<>'revisit' and command->>'stage'<>s.stage then return jsonb_build_object('error','stale_stage'); end if;
   select payload into strict q from public.iwb_content where (kind,problem_id,revision)=(s.kind,s.question_id,s.question_revision);
   stages:=iwb_private.interview_stages(s.kind);
   seqno:=s.revision+1;
   ev:=jsonb_build_object('action',a,'seq',seqno,'stage',s.stage,'at',clock_timestamp());
   question:=iwb_private.interview_prompt(s.kind,s.stage,q);
   select body || case when deferred_feedback is null then '{}'::jsonb else jsonb_build_object('feedback',deferred_feedback) end
     into prev from iwb_private.interview_events where session_id=sid and body->>'stage'=s.stage and body->>'action' in ('answer','revise') order by seq desc limit 1;
   case
    when a in ('answer','revise') then
     if a='revise' and prev is null then return jsonb_build_object('error','no_answer'); end if;
     if coalesce(length(btrim(command->>'answer')),0)=0 and coalesce(jsonb_array_length(command#>'{diagram,nodes}'),0)=0 then return jsonb_build_object('error','empty_answer'); end if;
     phrase:=left(btrim(command->>'answer'),200);
     ev:=ev || jsonb_strip_nulls(jsonb_build_object('answer',command->>'answer','diagram',command->'diagram','replacesSeq',prev->'seq','answerRevision',coalesce((prev->>'answerRevision')::int,0)+1));
     select body into consulted from iwb_private.interview_events where session_id=sid and body->>'action' in ('answer','revise') and body->>'stage'<>s.stage order by seq desc limit 1;
     fb:=jsonb_strip_nulls(jsonb_build_object('source','authored','evidenceSeq',seqno,'quote',nullif(phrase,''),
      'observation',case when a='revise' then 'Saved your revised decision with its earlier answer.' else 'Saved your decision for this stage.' end,
      'relatedSeq',consulted->'seq',
      'question', case when s.kind='design' and a='revise' then coalesce((select prompt from
        (select prompt,ord from jsonb_array_elements_text((q->'scenarios')||(q->'hints')) with ordinality prompts(prompt,ord)) authored
        where prompt is distinct from prev#>>'{feedback,question}' order by ord limit 1),question)
       when s.kind='design' then coalesce(case s.stage
       when 'scope' then q#>>'{hints,0}' when 'data' then q#>>'{scenarios,0}'
       when 'interfaces' then q#>>'{hints,1}' when 'path' then q#>>'{scenarios,1}'
       when 'capacity' then q#>>'{scenarios,0}' when 'review' then q#>>'{hints,2}' end,question)
       when s.stage='debugging' then 'Which intermediate value would verify your prediction on the next run?' else question end));
    when a in ('skip','continue','revisit') then
      if a='revisit' then
        if not (command->>'stage'=any(stages)) then return jsonb_build_object('error','unknown_stage'); end if;
        s.stage:=command->>'stage';
      else
        stage_index:=array_position(stages,s.stage);
        if stage_index=array_length(stages,1) then return jsonb_build_object('error','at_final_stage'); end if;
        s.stage:=stages[stage_index+1];
      end if;
      ev:=ev || jsonb_build_object('nextStage',s.stage);
    when a in ('hint','clarify') then
      if a='hint' then
        select count(*) into idx from iwb_private.interview_events where session_id=sid and body->>'action'='hint' and body->>'stage'=s.stage;
        ex:=coalesce(q->'hints',q->'fallback_hints','[]'::jsonb);
        phrase:=coalesce(ex->>least(idx,greatest(jsonb_array_length(ex)-1,0)),question);
      else phrase:=coalesce(q#>>'{requirements,0}',q#>>'{examples,0,explanation}',question);
      end if;
      fb:=jsonb_build_object('source','authored','observation',phrase,'question',question);
    when a in ('shareRun','attachRun') then
      if s.kind<>'coding' then return jsonb_build_object('error','wrong_interview_kind'); end if;
      if a='attachRun' then
        if (s.consent->>'execution')::boolean is distinct from true then return jsonb_build_object('error','consent_required'); end if;
        select jsonb_build_object('id',r.id,'status',r.status,'draft_revision',r.draft_revision,'report',r.report) into run_row from iwb_private.code_runs r where r.id=(command->>'runId')::uuid
          and r.owner_id=owner_arg and r.session_id=sid and r.problem_id=s.question_id and r.question_revision=s.question_revision;
        if run_row is null then return jsonb_build_object('error','run_not_found'); end if;
        if run_row->>'status'<>'finished' then return jsonb_build_object('error','run_not_ready'); end if;
        if exists(select from iwb_private.interview_events where session_id=sid and body->>'action'='attachRun'
                     and body#>>'{evidence,runId}'=run_row->>'id') then
          return jsonb_build_object('error','run_already_attached');
        end if;
        select item into ex from jsonb_array_elements(run_row#>'{report,cases}') item
             order by (item->>'status'='passed') asc,(item->>'index')::int limit 1;
        if (run_row#>>'{report,allPassed}')::boolean is false and ex->>'status'='passed' then ex:=null; end if;
        evidence:=jsonb_strip_nulls(jsonb_build_object('source','judge-verified','runId',run_row->>'id','draftRevision',run_row->>'draft_revision',
          'caseIndex',ex->'index','actual',ex->'actual','expected',ex->'expected','input',ex->'input','outcome',ex->>'status',
          'passed',run_row#>'{report,passed}','total',run_row#>'{report,total}','allPassed',run_row#>'{report,allPassed}'));
        verdict:=case when (run_row#>>'{report,allPassed}')::boolean then 'passed' else coalesce(ex->>'status','failed') end;
      else
        idx:=(command->>'caseIndex')::integer; ex:=q->'examples'->idx;
        if ex is null or idx<0 then return jsonb_build_object('error','unknown_example'); end if;
        evidence:=jsonb_build_object('source','candidate-reported','caseIndex',idx,'input',ex->'input','expected',ex->'output',
          'actual',command->'actual','outcome',command->>'outcome','draftRevision',command->>'draftRevision');
        verdict:=command->>'outcome';
      end if;
      select body into prev from iwb_private.interview_events where session_id=sid and body->'evidence'->>'caseIndex'=evidence->>'caseIndex'
        and body->'evidence'->>'source'=evidence->>'source' order by seq desc limit 1;
      ev:=ev || jsonb_build_object('evidence',evidence);
      fb:=jsonb_strip_nulls(jsonb_build_object('source','authored','evidenceSeq',seqno,'relatedSeq',prev->'seq',
        'observation',case when verdict='passed' and prev is not null then 'The new report passes this case. Compare it with the earlier run.'
        when verdict='passed' then 'The report records a pass.' when verdict='wrong_answer' then 'The reported output differs from the expected output.'
        when verdict='failed' then 'The full run did not pass. The report contains no failed public example.' when verdict='timeout' then 'The run reached its time limit.' else 'Inspect the failed operation before making a correctness claim.' end,
        'question',case when verdict='passed' then 'What boundary input could challenge the corrected approach?'
         when s.question_id='0002-peak-signal-window' and (evidence->>'caseIndex')='0' and verdict='wrong_answer' then 'Which adjacent pair did your loop inspect last?'
         else 'Predict one intermediate value before you change the implementation.' end));
      s.stage:=case when verdict='passed' then 'transfer' else 'debugging' end;
    when a='consent' then
      if (command#>>'{consent,storage}')::boolean is distinct from true then return jsonb_build_object('error','use_delete_to_remove_storage'); end if;
      s.consent:=command->'consent';
      if not (s.consent->>'model')::boolean then update iwb_private.interview_reviews set state='cancelled',token=null where session_id=sid and state in ('pending','running'); end if;
      ev:=ev || jsonb_build_object('consent',s.consent);
    when a='requestReview' then
      if (s.consent->>'model')::boolean is distinct from true then return jsonb_build_object('error','consent_required'); end if;
      if prev is null then return jsonb_build_object('error','no_answer'); end if;
      select id into job from iwb_private.interview_reviews where session_id=sid and answer_seq=(prev->>'seq')::int and state<>'cancelled';
      if job is not null then return jsonb_build_object('error','review_already_requested'); end if;
      allowed:=public.iwb_reserve_coach(owner_arg,user_cap,global_cap);
      if allowed='inactive' then return jsonb_build_object('error','subscription_required'); end if;
      if allowed<>'allowed' then return jsonb_build_object('error','quota'); end if;
      insert into iwb_private.interview_reviews(session_id,answer_seq) values(sid,(prev->>'seq')::integer)
       on conflict(session_id,answer_seq) do update set state='pending',attempts=0,token=null,lease_until=null returning id into job;
      ev:=ev || jsonb_build_object('reviewId',job,'answerSeq',prev->'seq','state','pending');
    when a in ('finish','cancel') then
      s.status:=case when a='finish' then 'finished' else 'cancelled' end;
      update iwb_private.interview_reviews set state='cancelled',token=null where session_id=sid and state in ('pending','running');
      if a='finish' then
       select jsonb_build_object('answered',coalesce(jsonb_agg(distinct e.body->>'stage') filter(where e.body->>'action' in ('answer','revise')),'[]'::jsonb),
         'evidenceSeqs',coalesce(jsonb_agg(e.seq order by e.seq) filter(where e.body->>'action' in ('answer','revise','shareRun','attachRun')),'[]'::jsonb),
         'skipped',coalesce(jsonb_agg(distinct e.body->>'stage') filter(where e.body->>'action'='skip'),'[]'::jsonb),
         'deferredFeedback',coalesce(jsonb_agg(e.deferred_feedback || jsonb_build_object('stage',e.body->'stage') order by e.seq)
           filter(where e.deferred_feedback is not null),'[]'::jsonb),
         'decisions',coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('stage',e.body->'stage','evidenceSeq',e.seq,
           'quote',nullif(left(e.body->>'answer',200),''),'diagramNodes',jsonb_array_length(e.body#>'{diagram,nodes}'))) order by e.seq)
           filter(where e.body->>'action' in ('answer','revise')),'[]'::jsonb),
         'nextQuestion',coalesce(q#>>'{follow_up_questions,0}',q#>>'{scenarios,1}','Describe one boundary case and how you would test it.')) into evidence
       from iwb_private.interview_events e where session_id=sid;
       select coalesce(jsonb_agg(phase order by position),'[]'::jsonb) into consulted
         from unnest(stages) with ordinality topics(phase,position) where not ((evidence->'answered') ? phase);
       ev:=ev || jsonb_build_object('summary',evidence || jsonb_build_object('unanswered',consulted));
      end if;
    else return jsonb_build_object('error','invalid_command');
   end case;
   update iwb_private.interview_sessions set status=s.status,stage=s.stage,consent=s.consent,revision=seqno,updated_at=clock_timestamp()
      where id=sid returning * into s;
 end if;
 if fb is not null then
   if s.mode='mock' and a in ('answer','revise','shareRun','attachRun') then deferred:=fb;
   else ev:=ev || jsonb_build_object('feedback',fb); end if;
 end if;
 insert into iwb_private.interview_events(session_id,seq,body,deferred_feedback) values(sid,s.revision,ev,deferred);
 h:=iwb_private.interview_header(s);
 insert into iwb_private.interview_receipts(owner_id,command_id,binding,session_id,header) values(owner_arg,cid,binding,sid,h);
 return iwb_private.interview_snapshot(h);
end;
$$;
revoke all on function public.iwb_interview_session(uuid,jsonb,integer,integer) from public,anon,authenticated;
grant execute on function public.iwb_interview_session(uuid,jsonb,integer,integer) to service_role;

create function public.iwb_interview_review_job(operation text, job_id uuid default null, lease_token uuid default null,
 result jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j iwb_private.interview_reviews%rowtype; s iwb_private.interview_sessions%rowtype;
 answer jsonb; q jsonb; criterion text; prior jsonb;
begin
 if operation='claim' then
   select r.* into j from iwb_private.interview_reviews r join iwb_private.interview_sessions si on si.id=r.session_id
   where (job_id is null or r.id=job_id) and (r.state='pending' or (r.state='running' and r.lease_until<clock_timestamp()))
    and si.status='active' and si.consent->>'model'='true'
   order by r.lease_until nulls first,r.id limit 1 for update of r skip locked;
   if not found then return null; end if;
   update iwb_private.interview_reviews set state='running',token=gen_random_uuid(),
    lease_until=clock_timestamp()+interval '60 seconds',attempts=attempts+1 where id=j.id returning * into j;
   select * into strict s from iwb_private.interview_sessions where id=j.session_id;
 else
   select session_id into j.session_id from iwb_private.interview_reviews where id=job_id;
   select * into s from iwb_private.interview_sessions where id=j.session_id for update;
   select * into j from iwb_private.interview_reviews where id=job_id and state='running' and token=lease_token for update;
   if not found or s.status<>'active' or s.consent->>'model'<>'true' or j.lease_until<clock_timestamp() then return null; end if;
 end if;
 select body into strict answer from iwb_private.interview_events where session_id=s.id and seq=j.answer_seq;
 select payload into strict q from public.iwb_content where (kind,problem_id,revision)=(s.kind,s.question_id,s.question_revision);
 criterion:=iwb_private.interview_prompt(s.kind,answer->>'stage',q);
 if operation='claim' then
   select jsonb_build_object('seq',e.seq,'stage',e.body->>'stage','answer',left(e.body->>'answer',1000))
   into prior from iwb_private.interview_events e where e.session_id=s.id and e.seq<j.answer_seq
   and e.body->>'action' in ('answer','revise') order by e.seq desc limit 1;
   return jsonb_strip_nulls(jsonb_build_object('jobId',j.id,'token',j.token,'attempt',j.attempts,'answerSeq',j.answer_seq,
     'title',q->>'title','criterion',criterion,'requirements',q->'requirements','stage',answer->>'stage',
     'answer',answer->>'answer','diagram',answer->'diagram','previousDecision',prior));
 end if;
 if operation not in ('complete','fallback') then raise exception 'Unknown review operation'; end if;
 if operation='complete' and (jsonb_typeof(result)<>'object' or nullif(btrim(result->>'quote'),'') is null
    or strpos(coalesce(answer->>'answer',''),result->>'quote')<1 or coalesce(length(result->>'observation'),0) not between 1 and 1600
    or coalesce(length(result->>'question'),0) not between 1 and 600) then raise exception 'Invalid review evidence'; end if;
 if operation='fallback' then
   result:=jsonb_build_object('observation','An authored follow-up is available while online review is unavailable.',
    'question',criterion,'source','authored');
 else
   result:=jsonb_build_object('observation',result->>'observation','quote',result->>'quote',
    'question',result->>'question','source','model');
 end if;
 result:=result || jsonb_build_object('evidenceSeq',j.answer_seq);
 update iwb_private.interview_reviews set state='ready',token=null,lease_until=null where id=j.id;
 update iwb_private.interview_sessions set revision=revision+1,updated_at=clock_timestamp() where id=s.id returning * into s;
 insert into iwb_private.interview_events(session_id,seq,body,deferred_feedback) values(s.id,s.revision,
   jsonb_build_object('seq',s.revision,'action','reviewReady','stage',answer->>'stage','at',s.updated_at,
     'answerSeq',j.answer_seq,'reviewId',j.id) || case when s.mode='guided' then jsonb_build_object('feedback',result) else '{}'::jsonb end,
   case when s.mode='mock' then result end);
 return jsonb_build_object('state','ready','sessionId',s.id,'revision',s.revision);
end;
$$;
revoke all on function public.iwb_interview_review_job(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_interview_review_job(text,uuid,uuid,jsonb) to service_role;

create function iwb_private.expire_online_interviews() returns void language plpgsql set search_path='' as $$
begin
  with expired as (delete from iwb_private.interview_sessions where updated_at<now()-interval '30 days' returning id)
    delete from iwb_private.interview_receipts r using expired where r.session_id=expired.id;
  delete from iwb_private.interview_receipts where header ? 'deleted' and created_at<now()-interval '30 days';
end;
$$;
revoke all on function iwb_private.expire_online_interviews() from public,anon,authenticated;

-- Install the schedule on hosted Supabase after enabling pg_cron and pg_net.
-- The job text contains secret names only; Vault resolves them on each call.
create function iwb_private.schedule_interview_maintenance() returns void language plpgsql set search_path='' as $$
begin
  if not exists(select from pg_extension where extname='pg_cron') then return; end if;
  execute $job$select cron.schedule('iwb-expire-online-interviews','17 4 * * *','select iwb_private.expire_online_interviews()')$job$;
  if not exists(select from pg_extension where extname='pg_net') or to_regclass('vault.decrypted_secrets') is null then return; end if;
  execute $job$select cron.schedule('iwb-drain-interview-reviews','* * * * *',$worker$
    select net.http_post(url => endpoint.decrypted_secret, headers=>jsonb_build_object(
      'Content-Type','application/json','Authorization','Bearer '||key.decrypted_secret),body=>'{}'::jsonb,timeout_milliseconds=>55000)
    from vault.decrypted_secrets endpoint, vault.decrypted_secrets key
    where endpoint.name='iwb_interview_drain_url' and key.name='iwb_interview_worker_secret'
    and exists(select 1 from iwb_private.interview_reviews where state='pending'
         or (state='running' and lease_until<clock_timestamp()))
  $worker$)$job$;
end;
$$;
revoke all on function iwb_private.schedule_interview_maintenance() from public,anon,authenticated;
select iwb_private.schedule_interview_maintenance();
