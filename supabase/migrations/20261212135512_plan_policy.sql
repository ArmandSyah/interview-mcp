-- Keep the current rollout limits until an operator approves a change.
-- A rolling day applies to runs. Coaching and debriefs share a UTC calendar day.
create table iwb_private.plan_policy (
  tier text primary key check (tier in ('free','pro')),
  version integer not null check (version > 0),
  run_limit integer not null check (run_limit >= 0),
  run_period interval not null check (run_period > interval '0'),
  review_limit integer not null check (review_limit >= 0),
  debrief boolean not null
);
alter table iwb_private.plan_policy enable row level security;
revoke all on iwb_private.plan_policy from public, anon, authenticated;
insert into iwb_private.plan_policy values
  ('free',1,100,interval '24 hours',0,false),
  ('pro',1,100,interval '24 hours',20,true);

-- Verified Paddle events remain the only source of subscription status.
-- A sandbox subscription cannot grant live access.
create function iwb_private.current_policy(account uuid) returns iwb_private.plan_policy
language sql set search_path='' as $$
  select p.* from iwb_private.plan_policy p where p.tier = case
    when account is not null and (public.iwb_billing('status',
      jsonb_build_object('account_id',account,'mode','live'))->>'entitled')::boolean
      then 'pro' else 'free' end
$$;
revoke all on function iwb_private.current_policy(uuid) from public, anon, authenticated;

-- Both clients call the same service. A pending request holds one place.
create function public.iwb_plan(account uuid, review_cap integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  p iwb_private.plan_policy := iwb_private.current_policy(account);
  today date := (statement_timestamp() at time zone 'UTC')::date;
  runs integer;
  reviews integer;
  release_at timestamptz;
begin
  if account is null then raise exception 'Account required'; end if;
  perform iwb_private.expire_code_runs();
  select count(*), min(created_at) + p.run_period into runs,release_at
  from iwb_private.code_runs where owner_id=account and status not in ('unavailable','canceled')
    and created_at>now()-p.run_period;
  select requests into reviews from iwb_private.coach_daily_accounts where account_id=account and day=today;
  return jsonb_build_object('tier',p.tier,'version',p.version,'debrief',p.debrief,
    'runs',jsonb_build_object('limit',p.run_limit,'remaining',greatest(0,p.run_limit-runs),'resetAt',release_at),
    'reviews',jsonb_build_object('limit',least(p.review_limit,review_cap),
      'remaining',greatest(0,least(p.review_limit,review_cap)-coalesce(reviews,0)),
      'resetAt',(today+1)::timestamp at time zone 'UTC'));
end;
$$;
revoke all on function public.iwb_plan(uuid,integer) from public,anon,authenticated;
grant execute on function public.iwb_plan(uuid,integer) to service_role;

-- Preserve existing atomic increments and the operator's lower safety ceiling.
create or replace function public.iwb_reserve_coach(account_id uuid, user_cap integer, global_cap integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
  total integer;
  policy iwb_private.plan_policy := iwb_private.current_policy(account_id);
begin
  if account_id is null or user_cap is null or user_cap < 1 or global_cap is null or global_cap < 1 then
    raise exception 'Invalid coach reservation';
  end if;
  if policy.review_limit is null or policy.review_limit = 0 then return 'inactive'; end if;
  user_cap := least(user_cap, policy.review_limit);
  -- The day row serializes reservations across every worker and account.
  insert into iwb_private.coach_daily_total(day) values (today) on conflict do nothing;
  select requests into total from iwb_private.coach_daily_total where day = today for update;
  if total >= global_cap then return 'quota'; end if;
  insert into iwb_private.coach_daily_accounts as usage (account_id, day, requests)
    values ($1, today, 1) on conflict on constraint coach_daily_accounts_pkey
    do update set requests = usage.requests + 1 where usage.requests < user_cap;
  if not found then return 'quota'; end if;
  update iwb_private.coach_daily_total set requests = requests + 1 where day = today;
  return 'allowed';
end;
$$;

-- Return a failed reservation to its original accounting day, even after midnight.
create function iwb_private.refund_review(account uuid, charged date) returns void
language plpgsql set search_path='' as $$
begin
  if charged is null then return; end if;
  perform 1 from iwb_private.coach_daily_total where day=charged for update;
  update iwb_private.coach_daily_accounts set requests=requests-1
    where day=charged and account_id=account and requests>0;
  if found then
    update iwb_private.coach_daily_total set requests=requests-1 where day=charged and requests>0;
  end if;
end;
$$;
revoke all on function iwb_private.refund_review(uuid,date) from public,anon,authenticated;

alter table iwb_private.coach_turns add column charged date;
alter table iwb_private.coach_turns alter column charged set default (statement_timestamp() at time zone 'UTC')::date;
alter table iwb_private.interview_reviews add column charged date;
alter table iwb_private.interview_reviews alter column charged set default (statement_timestamp() at time zone 'UTC')::date;

create function iwb_private.refund_failed_review() returns trigger
language plpgsql set search_path='' as $$
declare owner uuid;
begin
  if tg_table_name='coach_turns' then
    if old.state='running' and new.state in ('failed','canceled') then
      perform iwb_private.refund_review(old.account_id,old.charged);
      new.charged:=null;
    end if;
  elsif new.state='pending' and old.state='cancelled' then
    new.charged:=(statement_timestamp() at time zone 'UTC')::date;
  elsif old.state in ('running','pending') and new.state='cancelled' then
    select owner_id into owner from iwb_private.interview_sessions where id=old.session_id;
    perform iwb_private.refund_review(owner,old.charged);
    new.charged:=null;
  end if;
  return new;
end;
$$;
revoke all on function iwb_private.refund_failed_review() from public,anon,authenticated;
create trigger refund_failed_turn before update of state on iwb_private.coach_turns
 for each row execute function iwb_private.refund_failed_review();
create trigger refund_cancelled_review before update of state on iwb_private.interview_reviews
 for each row execute function iwb_private.refund_failed_review();

-- A fallback uses an authored prompt. Only the worker with the current lease can finalize a job.
alter function public.iwb_interview_review_job(text,uuid,uuid,jsonb) set schema iwb_private;
revoke all on function iwb_private.iwb_interview_review_job(text,uuid,uuid,jsonb) from service_role,public,anon,authenticated;
create function public.iwb_interview_review_job(operation text, job_id uuid default null, lease_token uuid default null,
  result jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt jsonb; owner uuid; charged_day date;
begin
  receipt:=iwb_private.iwb_interview_review_job(operation,job_id,lease_token,result);
  if operation='fallback' and receipt->>'state'='ready' then
    select r.charged,s.owner_id into charged_day,owner from iwb_private.interview_reviews r
      join iwb_private.interview_sessions s on r.session_id=s.id where r.id=job_id;
    perform iwb_private.refund_review(owner,charged_day);
    update iwb_private.interview_reviews set charged=null where id=job_id;
  end if;
  return receipt;
end;
$$;
revoke all on function public.iwb_interview_review_job(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_interview_review_job(text,uuid,uuid,jsonb) to service_role;
