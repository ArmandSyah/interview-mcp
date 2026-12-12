-- Read every paragraph from the revision attached to this interview.
create or replace function iwb_private.interview_prompt(kind text, phase text, content jsonb) returns text
language sql immutable set search_path='' as $$
 select case when kind='design' then concat_ws(E'\n\n',
   case phase when 'scope' then content->>'brief_md'
     when 'data' then content#>>'{requirements,0}' when 'interfaces' then content#>>'{requirements,1}'
     when 'path' then coalesce(nullif(concat_ws(' → ',content#>>'{starter_diagram,source}',content#>>'{starter_diagram,target}'),''),content#>>'{requirements,0}')
     when 'capacity' then content#>>'{constraints,0}' when 'review' then content#>>'{scenarios,1}' end,
   case when phase='path' then concat_ws(' ',content#>>'{starter_diagram,label}','Trace the operation. Which component decides the result that the caller sees?')
   else (select row->>'prompt' from jsonb_array_elements(content->'rubric') row where row->>'key'=case phase
     when 'scope' then 'requirements' when 'data' then 'data' when 'interfaces' then 'api'
     when 'capacity' then 'capacity' when 'review' then 'tradeoffs' end) end)
 else case phase when 'intake' then 'What inputs and outputs does this question specify? Give one example.'
   when 'approach' then 'Describe your approach and predict what happens on a boundary case.'
   when 'implementation' then 'What behavior will you test first? Run an example to check your prediction.'
   when 'debugging' then 'Predict one intermediate value. Which operation determines that value?'
   when 'transfer' then 'Describe a boundary case and the time and space costs of your approach.'
   else 'Which claim did you test? Which assumption still needs evidence?' end end
$$;
