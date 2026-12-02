-- Return a worked design from a finished session's pinned revision.
-- Keep model tools and unfinished sessions limited to the question.
create or replace function iwb_private.session_result(row_data public.iwb_design_sessions, content jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', row_data.id, 'problem_id', row_data.problem_id,
    'brief', content - array['hints', 'worked_design'], 'status', row_data.status,
    'started_at', row_data.started_at, 'completed_at', row_data.completed_at)
    || case when row_data.status='completed' and content ? 'worked_design'
       then jsonb_build_object('worked_design',content->'worked_design') else '{}'::jsonb end;
$$;

alter function public.iwb_practice(text,jsonb) rename to practice_with_languages;
alter function public.practice_with_languages(text,jsonb) set schema iwb_private;
revoke all on function iwb_private.practice_with_languages(text,jsonb) from public, anon, authenticated;

create function public.iwb_practice(operation text, arguments jsonb default '{}')
returns jsonb language sql security definer set search_path = '' as $$
  select case when operation = 'get_design_brief'
    then iwb_private.practice_with_languages('get_design_session',arguments)->'brief'
    else iwb_private.practice_with_languages(operation,arguments)
    end;
$$;
-- As with the previous entry point, the delegated operation checks auth.uid() and ownership.
revoke all on function public.iwb_practice(text,jsonb) from public, anon, authenticated;
grant execute on function public.iwb_practice(text,jsonb) to authenticated;
