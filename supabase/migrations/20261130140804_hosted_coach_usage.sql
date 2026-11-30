create table iwb_private.coach_daily_total (
  day date primary key,
  requests integer not null default 0 check (requests >= 0)
);
create table iwb_private.coach_daily_accounts (
  account_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (account_id, day)
);
alter table iwb_private.coach_daily_total enable row level security;
alter table iwb_private.coach_daily_accounts enable row level security;
revoke all on iwb_private.coach_daily_total, iwb_private.coach_daily_accounts
  from public, anon, authenticated;

-- Only the Edge service can supply a verified account and the operator's caps.
create function public.iwb_reserve_coach(account_id uuid, user_cap integer, global_cap integer)
returns text language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
  total integer;
  entitlement jsonb;
begin
  if account_id is null or user_cap is null or user_cap < 1 or global_cap is null or global_cap < 1 then
    raise exception 'Invalid coach reservation';
  end if;
  entitlement := public.iwb_billing('status', jsonb_build_object('account_id', account_id, 'mode', 'live'));
  if (entitlement->>'entitled')::boolean is distinct from true then return 'inactive'; end if;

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
revoke all on function public.iwb_reserve_coach(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.iwb_reserve_coach(uuid, integer, integer) to service_role;
