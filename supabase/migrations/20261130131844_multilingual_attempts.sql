-- Historical content keeps its Python scaffold and execution plan.
alter table public.iwb_content add column language_artifacts jsonb not null default '[]'
  check (jsonb_typeof(language_artifacts) = 'array');
alter table public.iwb_attempts drop constraint iwb_attempts_language_check;
alter table public.iwb_attempts add check
  (language in ('python','cpp','go','java','csharp','rust','javascript','typescript'));

create or replace function iwb_private.keep_content() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.kind, new.problem_id, new.revision, new.payload, new.scaffold)
     is distinct from (old.kind, old.problem_id, old.revision, old.payload, old.scaffold)
     or (old.language_artifacts <> '[]'::jsonb and new.language_artifacts <> old.language_artifacts) then
    raise exception 'Content revisions are immutable.';
  end if;
  return new;
end;
$$;

-- Keep the existing report, description, and design contracts behind the same RPC.
alter function public.iwb_practice(text,jsonb) rename to practice_legacy;
alter function public.practice_legacy(text,jsonb) set schema iwb_private;
revoke all on function iwb_private.practice_legacy(text,jsonb) from public, anon, authenticated;

create function public.iwb_practice(operation text, arguments jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  content public.iwb_content;
  attempt public.iwb_attempts;
  selected_language text := coalesce(arguments->>'language','python');
  artifact jsonb;
  result jsonb;
begin
  if operation is null or operation not in ('list_problems','start_problem','get_local_execution_plan') then
    return iwb_private.practice_legacy(operation,arguments);
  end if;
  if account is null or coalesce(auth.jwt()->>'role','') <> 'authenticated'
    or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'User authentication is necessary.' using errcode = '42501';
  end if;
  if jsonb_typeof(arguments) is distinct from 'object' then raise exception 'Arguments must be an object.'; end if;
  if (arguments - case operation when 'list_problems' then array['difficulty','tag']
      when 'start_problem' then array['problem_id','language'] else array['attempt_id'] end) <> '{}'::jsonb then
    raise exception 'These arguments are not permitted.';
  end if;

  if operation = 'list_problems' then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.problem_id, 'title', c.payload->'title',
      'difficulty', c.payload->'difficulty', 'tags', c.payload->'tags', 'pattern_tags', c.payload->'pattern_tags',
      'languages', '["python"]'::jsonb || jsonb_path_query_array(c.language_artifacts,'$[*].scaffold.language'))
      order by c.problem_id), '[]') into result from public.iwb_content c
      where c.kind='coding' and c.available and (arguments->>'difficulty' is null or c.payload->>'difficulty'=arguments->>'difficulty')
      and (arguments->>'tag' is null or c.payload->'tags' ? (arguments->>'tag'));
    return result;
  end if;

  if operation='start_problem' then
    select * into content from public.iwb_content where kind='coding' and available and problem_id=arguments->>'problem_id';
    if not found then raise exception 'Problem is not available.'; end if;
    if selected_language='python' then artifact := content.scaffold;
    else
      select part->'scaffold' into artifact from jsonb_array_elements(content.language_artifacts) part
        where part->'scaffold'->>'language'=selected_language;
    end if;
    if artifact is null then raise exception 'This language is unavailable for this problem.'; end if;
    insert into public.iwb_attempts(owner_id,problem_id,revision,language)
      values (account,content.problem_id,content.revision,selected_language) returning * into attempt;
    return jsonb_build_object('attempt_id',attempt.id,'problem_id',content.problem_id,'problem_title',content.payload->'title',
      'mode','remote','files_written','[]'::jsonb,'files_to_create',jsonb_build_array(artifact),
      'instructions',format('Create %s in your workspace. Code execution uses local Docker.',artifact->>'relative_path'));
  end if;

  -- The earlier function checks ownership, locks this attempt, and reads its pinned test cases.
  result := iwb_private.practice_legacy(operation,arguments);
  select * into strict attempt from public.iwb_attempts where id=(arguments->>'attempt_id')::uuid and owner_id=account;
  result := result || jsonb_build_object('language',attempt.language);
  if attempt.language='python' then return result; end if;
  select part->'harnesses' into artifact from public.iwb_content c, jsonb_array_elements(c.language_artifacts) part
    where c.kind='coding' and c.problem_id=attempt.problem_id and c.revision=attempt.revision
      and part->'scaffold'->>'language'=attempt.language;
  if jsonb_typeof(artifact) is distinct from 'array' or jsonb_array_length(artifact)<>jsonb_array_length(result->'test_cases') then
    raise exception 'The local execution plan is not available.';
  end if;
  return result || jsonb_build_object('harnesses',artifact);
end;
$$;
revoke all on function public.iwb_practice(text,jsonb) from public, anon, authenticated;
grant execute on function public.iwb_practice(text,jsonb) to authenticated;
