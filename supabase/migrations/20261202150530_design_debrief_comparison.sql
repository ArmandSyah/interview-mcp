-- A debrief includes one optional comparison of its earliest and latest selected answers.
alter table iwb_private.interview_debriefs
  add column comparison_token uuid,
  add column comparison_until timestamptz,
  add column comparison_attempts integer not null default 0;

create function public.iwb_compare_debrief(owner_arg uuid, session_arg uuid, operation text,
    lease uuid default null, observations jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  s iwb_private.interview_sessions;
  d iwb_private.interview_debriefs;
  answers jsonb;
  pair jsonb;
  evidence jsonb;
  item jsonb;
  idx integer;
begin
  select * into s from iwb_private.interview_sessions
    where id=session_arg and owner_id=owner_arg for update;
  if not found then return '{"error":"session_not_found"}'; end if;
  select * into d from iwb_private.interview_debriefs where session_id=s.id for update;
  if not found then return '{"error":"debrief_required"}'; end if;
  if d.document ? 'designComparison' then return jsonb_build_object('debrief',d.document); end if;
  if s.consent->'model' is distinct from 'true'::jsonb then return '{"error":"consent_required"}'; end if;

  select jsonb_agg(jsonb_build_object('turn',a->'turn','answer',a->'answer') order by (a->>'turn')::int)
    into answers from jsonb_array_elements(d.document->'turns') a where length(trim(a->>'answer'))>0;
  if s.kind<>'design' or coalesce(jsonb_array_length(answers),0)<2
      or nullif(d.document->>'practiceDecision','') is null then return '{"error":"two_decisions_required"}'; end if;
  pair:=jsonb_build_array(answers->0,answers->-1);

  if operation='claim' then
    if d.comparison_until>clock_timestamp() then return '{"error":"comparison_in_progress"}'; end if;
    if d.comparison_attempts>=3 then return '{"error":"comparison_exhausted"}'; end if;
    update iwb_private.interview_debriefs set comparison_token=gen_random_uuid(),
      comparison_until=clock_timestamp()+interval '90 seconds',comparison_attempts=comparison_attempts+1
      where session_id=s.id returning * into d;
    return jsonb_build_object('lease',d.comparison_token,'answers',pair,
      'title',d.document->'title','scenario',d.document->'practiceDecision');
  end if;
  if lease is null or d.comparison_token is distinct from lease or d.comparison_until<=clock_timestamp()
    then return '{"error":"comparison_expired"}'; end if;
  if operation='release' then
    update iwb_private.interview_debriefs set comparison_token=null,comparison_until=null where session_id=s.id;
    return '{"error":"comparison_unavailable"}';
  end if;
  if operation<>'complete' or jsonb_typeof(observations) is distinct from 'array'
    then return '{"error":"invalid_comparison"}'; end if;
  if jsonb_array_length(observations)<>2 then return '{"error":"invalid_comparison"}'; end if;
  for idx in 0..1 loop
    item:=observations->idx;
    evidence:=pair->idx;
    if jsonb_typeof(item)<>'object' or item->'turn' is distinct from evidence->'turn'
      or jsonb_typeof(item->'quote') is distinct from 'string'
      or length(trim(item->>'quote')) not between 1 and 500 or strpos(evidence->>'answer',item->>'quote')=0
      or jsonb_typeof(item->'observation') is distinct from 'string'
      or length(trim(item->>'observation')) not between 1 and 1600
      or (item-array['turn','quote','observation']::text[])<>'{}'::jsonb then return '{"error":"invalid_comparison"}'; end if;
  end loop;
  update iwb_private.interview_debriefs set comparison_token=null,comparison_until=null,
    document=document||jsonb_build_object('designComparison',jsonb_build_object('source','model',
      'scenario',document->'practiceDecision','observations',observations))
    where session_id=s.id returning document into d.document;
  return jsonb_build_object('debrief',d.document);
end;
$$;
revoke all on function public.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_compare_debrief(uuid,uuid,text,uuid,jsonb) to service_role;

create function iwb_private.cancel_debrief_comparison() returns trigger language plpgsql set search_path='' as $$
begin
  update iwb_private.interview_debriefs set comparison_token=null,comparison_until=null
    where session_id=new.id and comparison_token is not null;
  return new;
end;
$$;
create trigger cancel_debrief_comparison after update of consent on iwb_private.interview_sessions
  for each row when (old.consent->'model'='true'::jsonb and new.consent->'model' is distinct from 'true'::jsonb)
  execute function iwb_private.cancel_debrief_comparison();
