-- The Edge Function hashes each turn ID and encrypts the reply before it calls this function.
create table iwb_private.chat_receipts (
  account_id uuid not null references auth.users(id) on delete cascade,
  turn_key text not null check (turn_key ~ '^[a-f0-9]{64}$'),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  state text not null check (state in ('running', 'ready', 'failed', 'expired')),
  ciphertext text check (length(ciphertext) between 40 and 65536),
  deadline timestamptz not null default (clock_timestamp() + interval '40 seconds'),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  primary key (account_id, turn_key),
  check ((state = 'ready') = (ciphertext is not null))
);
create index chat_receipts_expiry on iwb_private.chat_receipts(expires_at) where state = 'ready';
alter table iwb_private.chat_receipts enable row level security;
revoke all on iwb_private.chat_receipts from public, anon, authenticated, service_role;

create function public.iwb_chat_receipt(
  operation text, owner_id uuid, turn_hash text, request_hash text,
  user_cap integer default null, global_cap integer default null, sealed_reply text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  receipt iwb_private.chat_receipts%rowtype;
  admission text;
begin
  if operation is null or operation not in ('start','finish','fail') or owner_id is null
     or turn_hash is null or request_hash is null then
    raise exception 'Invalid chat request';
  end if;
  -- Keep the hashes after expiry so a late retry can never spend another allowance.
  update iwb_private.chat_receipts set state = 'expired', ciphertext = null
    where state = 'ready' and expires_at <= statement_timestamp();
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text || ':' || turn_hash, 0));
  select * into receipt from iwb_private.chat_receipts
    where account_id = owner_id and turn_key = turn_hash for update;
  if not found then
    if operation <> 'start' then return jsonb_build_object('state','missing'); end if;
    admission := public.iwb_reserve_coach(owner_id, user_cap, global_cap);
    if admission <> 'allowed' then return jsonb_build_object('state',admission); end if;
    insert into iwb_private.chat_receipts(account_id, turn_key, fingerprint, state)
      values(owner_id, turn_hash, request_hash, 'running');
    return jsonb_build_object('state','dispatch');
  end if;
  if receipt.fingerprint is distinct from request_hash then
    return jsonb_build_object('state','conflict');
  end if;
  if receipt.state = 'running' then
    if receipt.deadline <= clock_timestamp() or operation = 'fail' then
      receipt.state := 'failed';
    elsif operation = 'finish' then
      receipt.state := 'ready';
      receipt.ciphertext := sealed_reply;
    end if;
    update iwb_private.chat_receipts set state = receipt.state, ciphertext = receipt.ciphertext
      where account_id = owner_id and turn_key = turn_hash and state <> receipt.state;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('state',receipt.state,'ciphertext',receipt.ciphertext));
end;
$$;
revoke all on function public.iwb_chat_receipt(text, uuid, text, text, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.iwb_chat_receipt(text, uuid, text, text, integer, integer, text)
  to service_role;
