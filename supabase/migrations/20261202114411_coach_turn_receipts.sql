-- The service role supplies the authenticated account. Receipts contain no code or output.
create table iwb_private.coach_turns (
  account_id uuid not null references auth.users(id) on delete cascade,
  turn_id uuid not null,
  fingerprint text not null check (length(fingerprint) = 64),
  draft_revision uuid not null,
  state text not null check (state in ('running','ready','failed','canceled')),
  prompt_id text,
  deadline timestamptz not null default (clock_timestamp() + interval '40 seconds'),
  expires_at timestamptz not null default (clock_timestamp() + interval '7 days'),
  primary key (account_id, turn_id)
);
create index coach_turns_expiry on iwb_private.coach_turns(expires_at);
alter table iwb_private.coach_turns enable row level security;
revoke all on iwb_private.coach_turns from public, anon, authenticated;

create function public.iwb_coach_turn(
  operation text, owner_id uuid, turn uuid, request_hash text default null,
  revision uuid default null, user_cap integer default null, global_cap integer default null,
  decision text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  receipt iwb_private.coach_turns%rowtype;
  admission text;
begin
  if operation not in ('start','read','cancel','finish','fail') or owner_id is null or turn is null then
    raise exception 'Invalid turn operation';
  end if;
  -- Serialize the first insert and all terminal transitions for this account and turn.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text || ':' || turn::text, 0));
  delete from iwb_private.coach_turns where expires_at <= clock_timestamp();
  select * into receipt from iwb_private.coach_turns where account_id = owner_id and turn_id = turn for update;
  if not found then
    if operation <> 'start' then return jsonb_build_object('state','missing'); end if;
    admission := public.iwb_reserve_coach(owner_id, user_cap, global_cap);
    if admission <> 'allowed' then return jsonb_build_object('state',admission); end if;
    insert into iwb_private.coach_turns(account_id,turn_id,fingerprint,draft_revision,state)
      values(owner_id,turn,request_hash,revision,'running');
    return jsonb_build_object('state','dispatch');
  end if;
  if operation = 'start' and receipt.fingerprint is distinct from request_hash then
    return jsonb_build_object('state','conflict');
  end if;
  if receipt.state = 'running' then
    if receipt.deadline <= clock_timestamp() or operation = 'fail' then receipt.state := 'failed';
    elsif operation = 'cancel' then receipt.state := 'canceled';
    elsif operation = 'finish' then
      if decision is null or decision not in ('last-adjacent-pair','intermediate-value','first-failing-operation','boundary-check') then
        raise exception 'Invalid prompt ID';
      end if;
      receipt.state := 'ready';
      receipt.prompt_id := decision;
    end if;
    update iwb_private.coach_turns set state = receipt.state, prompt_id = receipt.prompt_id
      where account_id = owner_id and turn_id = turn and state <> receipt.state;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('turnId',turn,'draftRevision',receipt.draft_revision,
      'state',receipt.state,'promptId',receipt.prompt_id,'promptVersion',case when receipt.state='ready' then 1 end));
end;
$$;
revoke all on function public.iwb_coach_turn(text, uuid, uuid, text, uuid, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.iwb_coach_turn(text, uuid, uuid, text, uuid, integer, integer, text) to service_role;
