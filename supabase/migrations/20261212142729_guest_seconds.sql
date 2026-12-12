-- Reserve a full 24-second launcher timeout per case before any guest starts.
-- Only trusted services can reserve. The launcher never receives a database credential.
create table iwb_private.guest_reservations (
  reservation uuid primary key,
  owner_id uuid references auth.users(id) on delete set null,
  reserved_at timestamptz not null,
  seconds integer not null check(seconds between 24 and 600 and seconds%24=0)
);
create index guest_reservations_owner on iwb_private.guest_reservations(owner_id);
alter table iwb_private.guest_reservations enable row level security;
revoke all on iwb_private.guest_reservations from public,anon,authenticated,service_role;

create function public.iwb_reserve_guest_seconds(kind text, slot uuid, cases integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  account uuid;
  at_time timestamptz;
  midnight timestamptz;
  total integer;
  personal integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' or
     slot is null or cases is null or cases not between 1 and 25 then return false; end if;
  perform pg_advisory_xact_lock(28101393);
  if not exists(select from iwb_private.compute_limits where singleton and global_starts>0)
    then return false; end if;
  at_time:=clock_timestamp();
  midnight:=date_trunc('day',at_time,'UTC');
  if kind='examples' then
    select owner_id into account from iwb_private.compute_starts where id=slot
      and direct and not finished and started_at>at_time-interval '120 seconds' for update;
    if account is null then return false; end if;
  elsif kind='queue' then
    select r.owner_id into account from iwb_private.code_runs r
      join iwb_private.judge_examples e on e.problem_id=r.problem_id and e.revision=r.question_revision
      join public.iwb_content c on (c.kind,c.problem_id,c.revision)=('coding',r.problem_id,r.question_revision)
      where r.lease=slot and r.lease_until>at_time and r.status='running'
        and iwb_reserve_guest_seconds.cases=case when r.mode='examples' then jsonb_array_length(e.cases)
          else jsonb_array_length(c.payload->'test_cases'->'python') end
      for update of r;
    if account is null then return false; end if;
  elsif kind='probe' then
    if cases<>1 then return false; end if;
  else
    return false;
  end if;

  -- Keep yesterday's reservation IDs to reject replays across midnight.
  delete from iwb_private.guest_reservations where reserved_at < midnight-interval '24 hours';
  select coalesce(sum(seconds),0),coalesce(sum(seconds) filter(where owner_id=account),0)
    into total,personal from iwb_private.guest_reservations where reserved_at>=midnight;
  if total+24*cases>3600 or personal+24*cases>600 then return false; end if;
  insert into iwb_private.guest_reservations values(slot,account,at_time,24*cases)
    on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.iwb_reserve_guest_seconds(text,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.iwb_reserve_guest_seconds(text,uuid,integer) to service_role;
