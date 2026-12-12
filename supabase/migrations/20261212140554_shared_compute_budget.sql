-- The direct examples service and the queued judge share one admission lock.
-- A failed result releases its grading allowance. It still used a compute start.
-- Keep no code, test data, or question text in the short-lived accounting table.
create table iwb_private.compute_starts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  direct boolean not null,
  started_at timestamptz not null default clock_timestamp(),
  finished boolean not null default false
);
create index compute_starts_window on iwb_private.compute_starts(started_at);
create index compute_starts_owner on iwb_private.compute_starts(owner_id,started_at);
alter table iwb_private.compute_starts enable row level security;
revoke all on iwb_private.compute_starts from public,anon,authenticated,service_role;

-- Emergency ceilings are independent of the account's billing tier.
create table iwb_private.compute_limits (
  singleton boolean primary key default true check (singleton),
  global_starts integer not null check (global_starts between 0 and 2000),
  global_jobs integer not null check (global_jobs between 0 and 48),
  account_jobs integer not null check (account_jobs between 0 and 3)
);
alter table iwb_private.compute_limits enable row level security;
revoke all on iwb_private.compute_limits from public,anon,authenticated,service_role;
insert into iwb_private.compute_limits values(true,2000,48,3);

-- Existing runs already used the service. A deleted interview must not restore the budget.
insert into iwb_private.compute_starts(id,owner_id,direct,started_at)
  select id,owner_id,false,created_at from iwb_private.code_runs
  where created_at>now()-interval '24 hours';

create function iwb_private.compute_available(account uuid) returns boolean
language plpgsql set search_path='' as $$
declare
  policy iwb_private.plan_policy;
  limits iwb_private.compute_limits;
  at_time timestamptz;
  account_starts int;
  all_starts int;
  account_active int;
  all_active int;
  recent boolean;
begin
  -- The count must see transactions that committed while this connection waited.
  if current_setting('transaction_isolation') <> 'read committed' then return false; end if;
  perform pg_advisory_xact_lock(28101393);
  if account is null or not exists(
    select from auth.users where id=account and is_anonymous is false
      and nullif(btrim(email),'') is not null and email_confirmed_at is not null
  ) then return false; end if;
  policy:=iwb_private.current_policy(account);
  select * into limits from iwb_private.compute_limits where singleton;
  if policy.tier is null or limits.singleton is null then return false; end if;
  at_time:=clock_timestamp();
  perform iwb_private.expire_code_runs();
  delete from iwb_private.compute_starts where started_at <= at_time -
    greatest(interval '24 hours',(select max(run_period) from iwb_private.plan_policy));
  select count(*) filter (where owner_id=account and started_at>at_time-policy.run_period),
    count(*) filter (where started_at>at_time-interval '24 hours'),
    bool_or(owner_id=account and started_at>at_time-interval '5 seconds')
    into account_starts,all_starts,recent from iwb_private.compute_starts;
  if account_starts>=policy.run_limit or all_starts>=limits.global_starts or
     coalesce(recent,false) then return false; end if;
  select count(*) filter(where owner_id=account), count(*) into account_active,all_active
    from (
      select owner_id from iwb_private.code_runs where status in ('queued','running','cancel_requested')
      union all
      select owner_id from iwb_private.compute_starts where direct and not finished
        and started_at>at_time-interval '120 seconds'
    ) active;
  return account_active<limits.account_jobs and all_active<limits.global_jobs;
end;
$$;
revoke all on function iwb_private.compute_available(uuid) from public,anon,authenticated,service_role;

create function public.iwb_reserve_examples(user_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare reservation uuid;
begin
  if not iwb_private.compute_available(user_id) then return null; end if;
  insert into iwb_private.compute_starts(owner_id,direct) values(user_id,true) returning id into reservation;
  return reservation;
end;
$$;
create function public.iwb_finish_examples(reservation_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update iwb_private.compute_starts set finished=true
    where id=reservation_id and direct and not finished and started_at>clock_timestamp()-interval '120 seconds';
  return found;
end;
$$;
revoke all on function public.iwb_reserve_examples(uuid),public.iwb_finish_examples(uuid) from public,anon,authenticated;
grant execute on function public.iwb_reserve_examples(uuid),public.iwb_finish_examples(uuid) to service_role;

-- Retries use the saved result even after a worker outage or a policy change.
-- Hold a row lock during replay so concurrent deletion cannot turn it into a fresh job.
alter function public.iwb_code_run(text,uuid,jsonb) set schema iwb_private;
revoke all on function iwb_private.iwb_code_run(text,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.iwb_code_run(action text,candidate uuid,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt jsonb;
begin
  if candidate is null then return '{"error":"sign_in_required"}'; end if;
  if action in ('read','cancel') then return iwb_private.iwb_code_run(action,candidate,args); end if;
  if action is distinct from 'create' then return '{"error":"unknown_action"}'; end if;
  perform pg_advisory_xact_lock(28101393);
  perform 1 from iwb_private.code_runs where owner_id=candidate and request_id=(args->>'requestId')::uuid for update;
  if found or args->>'workerAvailable'='false' then
    return iwb_private.iwb_code_run(action,candidate,args);
  end if;
  if not iwb_private.compute_available(candidate) then return '{"error":"capacity"}'; end if;
  receipt:=iwb_private.iwb_code_run(action,candidate,args);
  if receipt->>'status'='queued' then
    insert into iwb_private.compute_starts(id,owner_id,direct)
      values((receipt->>'runId')::uuid,candidate,false);
  end if;
  return receipt;
end;
$$;
revoke all on function public.iwb_code_run(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.iwb_code_run(text,uuid,jsonb) to service_role;

-- Report the effective shared compute limit before accepting a new run.
create or replace function public.iwb_plan(account uuid, review_cap integer default null) returns jsonb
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
  select count(*), min(started_at) + p.run_period into runs,release_at
  from iwb_private.compute_starts where owner_id=account
    and started_at>now()-p.run_period;
  select requests into reviews from iwb_private.coach_daily_accounts where account_id=account and day=today;
  return jsonb_build_object('tier',p.tier,'version',p.version,'debrief',p.debrief,
    'runs',jsonb_build_object('limit',p.run_limit,'remaining',greatest(0,p.run_limit-runs),'resetAt',release_at),
    'reviews',jsonb_build_object('limit',least(p.review_limit,review_cap),
      'remaining',greatest(0,least(p.review_limit,review_cap)-coalesce(reviews,0)),
      'resetAt',(today+1)::timestamp at time zone 'UTC'));
end;
$$;
