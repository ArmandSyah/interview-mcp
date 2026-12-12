-- The private example service supplies the owner from Supabase Auth and the question from its catalog.
-- Check the current plan and reserve capacity together. A retry can still retrieve an earned result.
create function public.iwb_admit_example(
  candidate uuid, question_id text, request_key uuid, digest text, retry_only boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  allowed boolean;
  result jsonb;
  slot uuid;
begin
  -- Use the same transaction lock as iwb_claim_example before checking the subscription.
  perform pg_advisory_xact_lock(28101393);
  allowed := iwb_private.may_practice(candidate, 'coding', question_id) and exists (
    select from public.iwb_content where kind='coding' and problem_id=question_id and available
  );
  if request_key is not null then
    -- A denied request can only read a matching receipt. It cannot create a reservation.
    result := public.iwb_claim_example(candidate, request_key, digest, retry_only or not allowed);
    if allowed or result->>'state' <> 'expired' then return result; end if;
  end if;
  if not allowed then return '{"state":"forbidden"}'; end if;

  -- Older clients send no request ID. Each request is a new start.
  if retry_only is not false or digest is not null then return '{"state":"expired"}'; end if;
  slot := public.iwb_reserve_examples(candidate);
  if slot is null then return '{"state":"capacity"}'; end if;
  return jsonb_build_object('state','accepted','reservation',slot);
end;
$$;
revoke all on function public.iwb_admit_example(uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.iwb_admit_example(uuid,text,uuid,text,boolean) to service_role;
