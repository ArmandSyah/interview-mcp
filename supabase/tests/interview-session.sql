-- Run with psql -v ON_ERROR_STOP=1 on a disposable migrated Supabase database.
-- The synthetic identities, billing fixture, sessions and test mutations roll back.
begin;
do $test$
declare
  alice uuid:=gen_random_uuid(); bob uuid:=gen_random_uuid(); binding uuid:=gen_random_uuid();
  s uuid; cmd jsonb; create_cmd jsonb; common jsonb; result jsonb; old jsonb; job jsonb; lost jsonb; revision integer;
begin
  insert into auth.users(id) values(alice),(bob);
  insert into iwb_private.billing_customers(mode,account_id,binding_id) values('live',alice,binding);
  insert into iwb_private.billing_subscriptions(mode,subscription_id,binding_id,customer_id,status,price_id,price_matches,current_period_end,occurred_at)
   values('live',alice::text,binding,alice::text,'active','fixture',true,now()+interval '1 day',now());
  assert not has_function_privilege('authenticated','public.iwb_interview_session(uuid,jsonb,integer,integer)','execute');
  assert not has_function_privilege('anon','public.iwb_interview_review_job(text,uuid,uuid,jsonb)','execute');
  assert not has_table_privilege('authenticated','iwb_private.interview_events','select');
  create_cmd:=jsonb_build_object('action','start','kind','design','questionId','design-request-admission','mode','guided',
    'commandId',gen_random_uuid(),'consent',jsonb_build_object('storage',true,'model',true,'execution',false));
  result:=public.iwb_interview_session(alice,create_cmd); assert result->>'revision'='1', result::text;
  s:=(result->>'sessionId')::uuid; common:=jsonb_build_object('sessionId',s);
  assert public.iwb_interview_session(bob,common||'{"action":"read"}') ->>'error'='session_not_found';
  assert public.iwb_interview_session(bob,common||'{"action":"export"}') ->>'error'='session_not_found';
  assert public.iwb_interview_session(alice,common||'{"action":"export"}')->'interview'=result;
  cmd:=common||jsonb_build_object('commandId',gen_random_uuid(),'action','answer','answer','Use one shared counter.','expectedRevision',1);
  result:=public.iwb_interview_session(alice,cmd); assert result#>>'{events,1,feedback,quote}'='Use one shared counter.',result::text;
  assert result=public.iwb_interview_session(alice,cmd);
  assert public.iwb_interview_session(alice,cmd||'{"answer":"changed"}')->>'error'='command_id_reused';
  assert public.iwb_interview_session(alice,cmd||jsonb_build_object('commandId',gen_random_uuid()))->>'error'='stale_revision';
  old:=result;
  cmd:=common||jsonb_build_object('commandId',gen_random_uuid(),'action','requestReview','expectedRevision',2);
  result:=public.iwb_interview_session(alice,cmd,1,2147483647); assert result#>>'{events,2,state}'='pending',result::text;
  assert public.iwb_interview_session(alice,cmd,1,2147483647)=result;
  job:=public.iwb_interview_review_job('claim',(result#>>'{events,2,reviewId}')::uuid);
  assert job->>'answer'='Use one shared counter.',job::text;
  assert (job->'requirements')::text like '%100 requests per second%' and (job->'requirements')::text like '%50,000 checks%',job::text;
  update iwb_private.interview_reviews set lease_until=now()-interval '1 hour' where id=(job->>'jobId')::uuid;
  lost:=job; job:=public.iwb_interview_review_job('claim',(job->>'jobId')::uuid);
  assert public.iwb_interview_review_job('fallback',(lost->>'jobId')::uuid,(lost->>'token')::uuid) is null;
  perform public.iwb_interview_review_job('complete',(job->>'jobId')::uuid,(job->>'token')::uuid,
    '{"quote":"shared counter","observation":"You proposed shared state.","question":"Which write wins?"}');
  result:=public.iwb_interview_session(alice,common||'{"action":"read","afterSeq":3}');
  assert result#>>'{events,0,feedback,source}'='model' and result->>'revision'='4',result::text;
  cmd:=common||jsonb_build_object('action','revise','commandId',gen_random_uuid(),'expectedRevision',4,'answer','Use an atomic decrement.');
  result:=public.iwb_interview_session(alice,cmd); assert result#>>'{events,4,replacesSeq}'='2';
  assert result#>>'{events,4,feedback,question}'<>result#>>'{events,1,feedback,question}';
  cmd:=common||jsonb_build_object('action','requestReview','commandId',gen_random_uuid(),'expectedRevision',5);
  assert public.iwb_interview_session(alice,cmd,1,2147483647)->>'error'='quota';
  result:=public.iwb_interview_session(alice,cmd,2,2147483647);
  job:=public.iwb_interview_review_job('claim',(result#>>'{events,5,reviewId}')::uuid);
  assert job->>'answer'='Use an atomic decrement.';
  cmd:=common||jsonb_build_object('action','consent','commandId',gen_random_uuid(),'expectedRevision',6,
    'consent',jsonb_build_object('storage',true,'model',false,'execution',true));
  result:=public.iwb_interview_session(alice,cmd); assert result->>'revision'='7';
  assert public.iwb_interview_review_job('fallback',(job->>'jobId')::uuid,(job->>'token')::uuid) is null;
  cmd:=common||jsonb_build_object('action','finish','commandId',gen_random_uuid(),'expectedRevision',7);
  result:=public.iwb_interview_session(alice,cmd); assert result#>>'{events,7,summary,evidenceSeqs,1}'='5';
  assert result#>>'{events,7,summary,decisions,1,quote}'='Use an atomic decrement.';
  assert jsonb_array_length(result#>'{events,7,summary,unanswered}')=5;
  cmd:=common||jsonb_build_object('action','delete','commandId',gen_random_uuid(),'expectedRevision',8);
  result:=public.iwb_interview_session(alice,cmd); assert result->>'deleted'='true';
  assert public.iwb_interview_session(alice,create_cmd)->>'deleted'='true';
  assert public.iwb_interview_session(alice,common||'{"action":"read"}')->>'error'='session_not_found';
  assert not exists(select from iwb_private.interview_events where session_id=s);
  -- Purge inactive records and all their private events. Keep recent interviews.
  old:=public.iwb_interview_session(alice,create_cmd||jsonb_build_object('commandId',gen_random_uuid()));
  result:=public.iwb_interview_session(alice,create_cmd||jsonb_build_object('commandId',gen_random_uuid()));
  update iwb_private.interview_sessions set updated_at=now()-interval '31 days' where id=(old->>'sessionId')::uuid;
  perform iwb_private.expire_online_interviews();
  assert not exists(select from iwb_private.interview_receipts where session_id=(old->>'sessionId')::uuid);
  assert not exists(select from iwb_private.interview_events where session_id=(old->>'sessionId')::uuid);
  assert exists(select from iwb_private.interview_sessions where id=(result->>'sessionId')::uuid);
end $test$;

-- The Edge function calculates the comparison from the question pinned to this owner.
-- The database commits it with the answer, and keeps the first receipt on retries.
do $requirement$
declare
  candidate uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); result jsonb; session_id uuid;
  report jsonb; submission jsonb; contextual jsonb; receipt jsonb; event jsonb; mode text;
begin
  insert into auth.users(id) values(candidate),(stranger);
  assert not has_function_privilege('authenticated','public.iwb_interview_design_context(uuid,uuid)','execute');
  foreach mode in array array['guided','mock'] loop
    result:=public.iwb_interview_session(candidate,jsonb_build_object('action','start','kind','design',
      'questionId','design-request-admission','mode',mode,'commandId',gen_random_uuid(),
      'consent','{"storage":true,"model":false,"execution":false}'::jsonb));
    session_id:=(result->>'sessionId')::uuid;
    contextual:=public.iwb_interview_design_context(candidate,session_id);
    assert contextual->>'revision'=result->>'questionRevision' and contextual->>'brief_md' like '%100 requests per second%',contextual::text;
    assert public.iwb_interview_design_context(stranger,session_id) is null;
    submission:=jsonb_build_object('action','answer','commandId',gen_random_uuid(),'sessionId',session_id,
      'expectedRevision',1,'answer','Allow 60 requests per account per minute. Both regions share that limit.');
    report:=jsonb_build_object('revision',contextual->>'revision','observation','The question sets a shared quota of 100 requests per second.',
      'question','How does 60 requests per minute fit that quota?');
    receipt:=public.iwb_interview_session(candidate,submission||jsonb_build_object('_requirementCheck',report));
    assert receipt#>>'{events,1,answer}'=submission->>'answer';
    assert public.iwb_interview_session(candidate,submission)=receipt;
    if mode='guided' then
      assert receipt#>>'{events,1,feedback,observation}'=report->>'observation';
    else
      assert not ((receipt#>'{events,1}') ? 'feedback');
    end if;
    result:=public.iwb_interview_session(candidate,jsonb_build_object('action','revise','commandId',gen_random_uuid(),
      'sessionId',session_id,'expectedRevision',2,'answer','Allow 6000 requests per minute per customer.',
      '_requirementCheck',report || '{"revision":"wrong revision"}'::jsonb));
    event:=result#>'{events,2}';
    assert event->>'replacesSeq'='2' and event->>'answerRevision'='2' and result#>>'{events,1,answer}'=submission->>'answer';
    if mode='guided' then assert event#>>'{feedback,observation}'<>report->>'observation'; end if;
    result:=public.iwb_interview_session(candidate,jsonb_build_object('action','finish','commandId',gen_random_uuid(),
      'sessionId',session_id,'expectedRevision',3));
    if mode='mock' then assert result#>>'{events,3,summary,deferredFeedback,0,question}'=report->>'question'; end if;
    assert public.iwb_interview_session(candidate,jsonb_build_object('action','export','sessionId',session_id))->'interview'=result;
  end loop;
end $requirement$;

do $coding$
declare
  candidate uuid:=gen_random_uuid(); attempt uuid:=gen_random_uuid(); run_id uuid:=gen_random_uuid();
  common jsonb; result jsonb; ex jsonb; cmd jsonb; ctx jsonb; artifact jsonb;
  q text:='0002-peak-signal-window'; rev text;
begin
  insert into auth.users(id) values(candidate);
  result:=public.iwb_interview_session(candidate,jsonb_build_object('action','start','commandId',gen_random_uuid(),
    'kind','coding','questionId',q,'mode','guided','consent','{"storage":true,"execution":true,"model":false}'::jsonb));
  common:=jsonb_build_object('sessionId',result->>'sessionId'); rev:=result->>'questionRevision';
  assert result#>>'{publicExamples,0,output}'='7',result::text;
  assert not (result#>'{publicExamples,0}' ?| array['test_cases','expected','explanation']);
  cmd:=common||jsonb_build_object('action','shareRun','commandId',gen_random_uuid(),'expectedRevision',1,
       'caseIndex',0,'outcome','wrong_answer','actual','3','draftRevision','a');
  result:=public.iwb_interview_session(candidate,cmd);
  assert result->>'stage'='debugging' and result#>>'{events,1,evidence,source}'='candidate-reported',result::text;
  result:=public.iwb_interview_session(candidate,common||jsonb_build_object('action','answer','commandId',gen_random_uuid(),
       'expectedRevision',2,'answer','My loop stops before processing the last pair.'));
  result:=public.iwb_interview_session(candidate,cmd||jsonb_build_object('commandId',gen_random_uuid(),'expectedRevision',3,
       'outcome','passed','actual','7','draftRevision','b'));
  assert result->>'stage'='transfer' and result#>>'{events,3,feedback,relatedSeq}'='2',result::text;
  insert into public.iwb_attempts(id,owner_id,problem_id,revision) values(attempt,candidate,q,rev);
  artifact:='{"passed":2,"total":3,"allPassed":false,"cases":[{"index":0,"status":"passed","input":[[2,-1,4,3],2],"expected":7,"actual":7}]}'::jsonb;
  insert into iwb_private.code_runs(id,owner_id,request_id,session_id,attempt_id,problem_id,question_revision,
    draft_revision,language,mode,source_hash,request_hash,status,report)
    values(run_id,candidate,gen_random_uuid(),(common->>'sessionId')::uuid,attempt,q,rev,'c','python','tests',repeat('0',64),'fixture','finished',artifact);
  result:=public.iwb_interview_session(candidate,common||jsonb_build_object('action','attachRun','commandId',gen_random_uuid(),
    'expectedRevision',4,'runId',run_id));
  ctx:=public.iwb_interview_session(candidate,common||jsonb_build_object('action','attachRun','commandId',gen_random_uuid(),
    'expectedRevision',5,'runId',run_id));
  assert ctx->>'error'='run_already_attached',ctx::text;
  ex:=result#>'{events,4,evidence}';
  assert result->>'stage'='debugging' and ex->>'source'='judge-verified' and ex->>'allPassed'='false',result::text;
  assert not (ex ?| array['caseIndex','actual','expected','input']),ex::text;
end $coding$;

do $mock$
declare
  candidate uuid:=gen_random_uuid(); start_cmd jsonb; respond jsonb; owner_session jsonb;
  receipt jsonb; result jsonb; final_event jsonb;
begin
  insert into auth.users(id) values(candidate);
  start_cmd:=jsonb_build_object('action','start','kind','design','questionId','design-link-aliases','mode','mock',
    'commandId',gen_random_uuid(),'consent','{"storage":true,"model":false,"execution":false}'::jsonb);
  result:=public.iwb_interview_session(candidate,start_cmd);
  owner_session:=jsonb_build_object('sessionId',result->>'sessionId');
  respond:=owner_session||jsonb_build_object('action','answer','commandId',gen_random_uuid(),'expectedRevision',1,'answer','The publisher owns the alias.');
  receipt:=public.iwb_interview_session(candidate,respond);
  assert not ((receipt#>'{events,1}') ? 'feedback'),receipt::text;
  result:=public.iwb_interview_session(candidate,owner_session||'{"action":"export"}');
  assert result->'interview'=receipt,result::text;
  result:=public.iwb_interview_session(candidate,owner_session||jsonb_build_object('action','finish','commandId',gen_random_uuid(),'expectedRevision',2));
  final_event:=result#>'{events,2,summary,deferredFeedback,0}';
  assert final_event->>'stage'='scope' and final_event->>'evidenceSeq'='2',result::text;
  assert final_event->>'quote'='The publisher owns the alias.' and length(final_event->>'question')>0,result::text;
  assert public.iwb_interview_session(candidate,respond)=receipt, 'An earlier receipt changed after mock feedback was released';
  result:=public.iwb_interview_session(candidate,start_cmd||jsonb_build_object('commandId',gen_random_uuid()));
  owner_session:=jsonb_build_object('sessionId',result->>'sessionId');
  perform public.iwb_interview_session(candidate,respond||owner_session||jsonb_build_object('commandId',gen_random_uuid()));
  result:=public.iwb_interview_session(candidate,owner_session||jsonb_build_object('action','cancel','commandId',gen_random_uuid(),'expectedRevision',2));
  assert result->>'status'='cancelled' and not ((result#>'{events,2}') ? 'summary'),result::text;
end $mock$;
rollback;
