-- Local fixtures only. No real question assignments change.
begin;
do $test$
declare
  owner uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  binding uuid:=gen_random_uuid();
  coding text:='0001-category-burst-window';
  design text:='design-request-admission';
  session uuid;
  attempt uuid;
  turn uuid:=gen_random_uuid();
  output jsonb;
  start_design jsonb;
begin
  insert into auth.users(id) values(owner),(other);
  assert not has_table_privilege('authenticated','iwb_private.question_access','select');
  assert not has_table_privilege('authenticated','iwb_private.plan_policy','update');
  assert not has_function_privilege('anon','public.iwb_question(text,text)','execute');
  assert not has_function_privilege('authenticated','public.iwb_plan(uuid,integer)','execute');
  assert not has_function_privilege('authenticated','iwb_private.practice_before_plans(text,jsonb)','execute');
  assert (select count(*) from iwb_private.question_access) = (select count(*) from public.iwb_content where available);
  assert not iwb_private.may_practice(owner,'coding','unassigned-question');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
  assert public.iwb_plan(owner)->>'tier'='free';
  output:=public.iwb_practice('start_problem',jsonb_build_object('problem_id',coding));
  attempt:=(output->>'attempt_id')::uuid;
  assert attempt is not null,output::text;
  start_design:=jsonb_build_object('action','start','kind','design','questionId',design,
    'mode','guided','consent',jsonb_build_object('storage',true),'commandId',gen_random_uuid());
  output:=public.iwb_interview_session(owner,start_design);
  session:=(output->>'sessionId')::uuid;
  assert output ? 'prompt',output::text;
  update iwb_private.question_access set tier='pro',browser_payload=jsonb_build_object('id',problem_id,'description','restricted')
    where problem_id in (coding,design);
  assert not iwb_private.may_practice(owner,'coding',coding);
  assert not iwb_private.may_practice(owner,'design',design);
  begin
    perform public.iwb_question('coding',coding);
    raise exception 'Free account accessed a restricted question';
  exception when insufficient_privilege then null; end;
  begin
    perform public.iwb_practice('get_hint',jsonb_build_object('attempt_id',attempt));
    raise exception 'Prior attempt leaked restricted hints';
  exception when insufficient_privilege then null; end;
  begin
    perform public.iwb_practice('get_local_execution_plan',jsonb_build_object('attempt_id',attempt));
    raise exception 'Prior attempt leaked restricted cases';
  exception when insufficient_privilege then null; end;
  assert public.iwb_code_run('create',owner,jsonb_build_object('problemId',coding,'requestId',gen_random_uuid()))
    ->>'error'='subscription_required';
  assert public.iwb_interview_session(owner,start_design)->>'error'='subscription_required';
  assert not public.iwb_interview_session(owner,jsonb_build_object('action','read','sessionId',session)) ? 'prompt';
  assert not (public.iwb_interview_session(owner,jsonb_build_object('action','export','sessionId',session))->'interview') ? 'prompt';
  assert public.iwb_interview_session(owner,jsonb_build_object('action','export','sessionId',session))#>>'{interview,sessionId}'=session::text;
  insert into iwb_private.billing_customers(mode,account_id,binding_id) values('live',owner,binding);
  insert into iwb_private.billing_subscriptions(mode,subscription_id,binding_id,customer_id,status,price_id,price_matches,current_period_end,occurred_at)
    values('live',owner::text,binding,owner::text,'active','fixture',true,now()+interval '1 day',now());
  assert public.iwb_plan(owner)->>'tier'='pro';
  assert public.iwb_question('coding',coding)->>'description'='restricted';
  assert public.iwb_question('design',design)->>'description'='restricted';
  assert not iwb_private.may_practice(other,'design',design);
  assert public.iwb_plan(other)->>'tier'='free';
  update iwb_private.plan_policy set review_limit=1,version=2 where tier='pro';
  assert public.iwb_plan(owner)->>'version'='2';
  output:=public.iwb_coach_turn('start',owner,turn,repeat('a',64),gen_random_uuid(),20,1000);
  assert output->>'state'='dispatch',output::text;
  assert public.iwb_plan(owner)#>>'{reviews,remaining}'='0';
  perform public.iwb_coach_turn('fail',owner,turn);
  perform public.iwb_coach_turn('fail',owner,turn);
  assert public.iwb_plan(owner)#>>'{reviews,remaining}'='1';
  update iwb_private.billing_subscriptions set current_period_end=now()-interval '1 second' where binding_id=binding;
  assert public.iwb_plan(owner)->>'tier'='free';
  assert not iwb_private.may_practice(owner,'coding',coding);
  assert exists(select from public.iwb_attempts where id=attempt and owner_id=owner);
end;
$test$;
rollback;
