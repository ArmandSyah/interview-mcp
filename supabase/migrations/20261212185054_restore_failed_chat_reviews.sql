-- A failed chat costs no plan review. Count the provider attempt against both safety caps.
alter table iwb_private.coach_daily_accounts
  add column failed_chats integer not null default 0 check (failed_chats >= 0);
-- Older receipts do not identify the exact UTC reservation day. Leave their counts unchanged.
alter table iwb_private.chat_receipts add column charged date;
alter table iwb_private.chat_receipts alter column charged
  set default (statement_timestamp() at time zone 'UTC')::date;
create index running_chat_deadline on iwb_private.chat_receipts(account_id,deadline)
  where state='running';

create function iwb_private.restore_chat_review() returns trigger
language plpgsql set search_path='' as $$
begin
  update iwb_private.coach_daily_accounts
    set requests=requests-1, failed_chats=failed_chats+1
    where account_id=old.account_id and day=old.charged and requests>0;
  new.charged:=null;
  return new;
end;
$$;
revoke all on function iwb_private.restore_chat_review() from public,anon,authenticated;
create trigger restore_failed_chat before update of state on iwb_private.chat_receipts
  for each row when (old.state='running' and new.state='failed' and old.charged is not null)
  execute function iwb_private.restore_chat_review();

-- A lost response can leave a running receipt with no client to retry it.
create function iwb_private.expire_chats(owner_id uuid) returns void
language sql set search_path='' as $$
  update iwb_private.chat_receipts set state='failed'
    where account_id=owner_id and state='running' and deadline<=statement_timestamp()
$$;
revoke all on function iwb_private.expire_chats(uuid) from public,anon,authenticated;

create or replace function public.iwb_plan(account uuid, review_cap integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  p iwb_private.plan_policy := iwb_private.current_policy(account);
  today date := (statement_timestamp() at time zone 'UTC')::date;
  runs integer;
  reviews integer;
  attempts integer;
  release_at timestamptz;
begin
  if account is null then raise exception 'Account required'; end if;
  perform iwb_private.expire_code_runs();
  select count(*), min(started_at) + p.run_period into runs,release_at
  from iwb_private.compute_starts where owner_id=account
    and started_at>now()-p.run_period;
  perform iwb_private.expire_chats(account);
  select requests,requests+failed_chats into reviews,attempts from iwb_private.coach_daily_accounts where account_id=account and day=today;
  return jsonb_build_object('tier',p.tier,'version',p.version,'debrief',p.debrief,
    'runs',jsonb_build_object('limit',p.run_limit,'remaining',greatest(0,p.run_limit-runs),'resetAt',release_at),
    'reviews',jsonb_build_object('limit',least(p.review_limit,review_cap),
      'remaining',greatest(0,least(p.review_limit-coalesce(reviews,0),review_cap-coalesce(attempts,0))),
      'resetAt',(today+1)::timestamp at time zone 'UTC'));
end;
$$;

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
  -- The day row serializes reservations across every worker and account.
  insert into iwb_private.coach_daily_total(day) values (today) on conflict do nothing;
  select requests into total from iwb_private.coach_daily_total where day = today for update;
  if total >= global_cap then return 'quota'; end if;
  perform iwb_private.expire_chats(account_id);
  insert into iwb_private.coach_daily_accounts as usage (account_id, day, requests)
    values ($1, today, 1) on conflict on constraint coach_daily_accounts_pkey
    do update set requests = usage.requests + 1 where usage.requests < policy.review_limit
      and usage.requests + usage.failed_chats < user_cap;
  if not found then return 'quota'; end if;
  update iwb_private.coach_daily_total set requests = requests + 1 where day = today;
  return 'allowed';
end;
$$;
