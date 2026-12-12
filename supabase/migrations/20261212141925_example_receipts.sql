-- Keep direct request IDs separate from the shared budget and the graded queue.
-- No plaintext drafts, inputs or results belong here.
create table iwb_private.example_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  reservation_id uuid not null unique,
  started_at timestamptz not null default clock_timestamp(),
  finished boolean not null default false,
  sealed_result text check (octet_length(sealed_result) <= 1000000),
  primary key (owner_id,request_id)
);
create index example_receipts_age on iwb_private.example_receipts(started_at);
alter table iwb_private.example_receipts enable row level security;
revoke all on iwb_private.example_receipts from public,anon,authenticated,service_role;
grant select,insert,update,delete on iwb_private.example_receipts to service_role;

create function public.iwb_claim_example(
  candidate uuid, request_key uuid, digest text, retry_only boolean
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  prior iwb_private.example_receipts;
  slot uuid;
  at_time timestamptz;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Example admission requires read committed';
  end if;
  -- Read the receipt and reserve the one permitted execution in the same transaction.
  perform pg_advisory_xact_lock(28101393);
  at_time := clock_timestamp();
  delete from iwb_private.example_receipts where started_at <= at_time - interval '24 hours';
  update iwb_private.example_receipts set sealed_result=null
    where sealed_result is not null and started_at <= at_time - interval '10 minutes';
  select * into prior from iwb_private.example_receipts
    where owner_id=candidate and request_id=request_key;
  if found then
    if prior.fingerprint is distinct from digest then return '{"state":"conflict"}'; end if;
    if prior.sealed_result is not null then
      return jsonb_build_object('state','ready','sealed',prior.sealed_result);
    end if;
    if prior.finished or prior.started_at <= at_time - interval '120 seconds' then
      return '{"state":"expired"}';
    end if;
    return '{"state":"pending"}';
  end if;
  -- A delayed retry must never create work, even after its receipt was purged.
  if retry_only is not false then return '{"state":"expired"}'; end if;
  slot := public.iwb_reserve_examples(candidate);
  if slot is null then return '{"state":"capacity"}'; end if;
  insert into iwb_private.example_receipts(owner_id,request_id,fingerprint,reservation_id)
    values(candidate,request_key,digest,slot);
  return jsonb_build_object('state','accepted','reservation',slot);
end;
$$;

create function public.iwb_complete_example(
  candidate uuid, slot uuid, sealed text
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from iwb_private.example_receipts
    where owner_id=candidate and reservation_id=slot and not finished for update;
  if not found then return false; end if;
  if not public.iwb_finish_examples(slot) then return false; end if;
  update iwb_private.example_receipts set finished=true,sealed_result=sealed
    where owner_id=candidate and reservation_id=slot;
  return true;
end;
$$;

revoke all on function public.iwb_claim_example(uuid,uuid,text,boolean),
  public.iwb_complete_example(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.iwb_claim_example(uuid,uuid,text,boolean),
  public.iwb_complete_example(uuid,uuid,text) to service_role;
