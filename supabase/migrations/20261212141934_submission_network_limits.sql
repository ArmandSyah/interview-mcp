-- Store one rolling minute of allowed requests per keyed address hash.
create table iwb_private.submission_networks (
  network_key text primary key check (network_key ~ '^[0-9a-f]{64}$'),
  seen timestamptz[] not null check (cardinality(seen) between 0 and 60),
  last_request timestamptz not null
);
create index submission_network_expiry on iwb_private.submission_networks(last_request);
alter table iwb_private.submission_networks enable row level security;
revoke all on iwb_private.submission_networks from public, anon, authenticated, service_role;

-- Only the gateway can initiate this check. Zero permits a request.
-- Positive results give the minimum wait in seconds. No rejected job is dispatched.
create function public.iwb_check_submission_network(address_hash text) returns integer
language plpgsql security definer set search_path='' as $$
declare
  instant timestamptz;
  recent timestamptz[];
begin
  if address_hash is null or address_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid address hash';
  end if;
  -- Clean a bounded number of stale rows. Never wait on another active network.
  delete from iwb_private.submission_networks where network_key in (
    select network_key from iwb_private.submission_networks
    where network_key <> address_hash and last_request <= statement_timestamp() - interval '1 minute'
    order by last_request limit 32 for update skip locked
  );
  -- Lock an existing row or create it atomically. Another request can remove an idle row.
  insert into iwb_private.submission_networks(network_key,seen,last_request)
    values (address_hash,'{}',clock_timestamp())
    on conflict (network_key) do update set last_request=clock_timestamp()
    returning seen into recent;
  instant := clock_timestamp();
  recent := array(select t from unnest(recent) t where t > instant - interval '1 minute' order by t);
  if cardinality(recent) >= 60 then
    return greatest(1,ceil(extract(epoch from recent[1] + interval '1 minute' - instant))::integer);
  end if;
  update iwb_private.submission_networks set seen=array_append(recent,instant), last_request=instant
    where network_key=address_hash;
  return 0;
end;
$$;
revoke all on function public.iwb_check_submission_network(text) from public,anon,authenticated;
grant execute on function public.iwb_check_submission_network(text) to service_role;
