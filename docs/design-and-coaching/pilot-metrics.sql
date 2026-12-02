-- Run with an operator account, using the same complete UTC reporting period as the invoices.
-- Only aggregate outcomes leave the database. Old rows without timing data are excluded from latency.
select (created_at at time zone 'UTC')::date as day, language,
  count(*) as admitted,
  count(*) filter (where status='finished') as graded,
  count(*) filter (where status='unavailable') as service_failures,
  count(*) filter (where status='canceled') as canceled,
  count(*) filter (where status in ('queued','running','cancel_requested')) as pending,
  count(*) filter (where claims>1) as reclaimed,
  count(distinct (owner_id,request_id)) as unique_requests,
  percentile_cont(0.95) within group (order by started_at-created_at) as p95_queue_wait,
  percentile_cont(0.95) within group (order by ended_at-started_at)
    filter (where status='finished') as p95_execution
from iwb_private.code_runs group by 1,2 order by 1,2;

with completed as (
  select (e.body->>'at')::timestamptz as completed_at,
    (r.body->>'at')::timestamptz as requested_at,
    coalesce(e.deferred_feedback,e.body->'feedback')->>'source' as provider
  from iwb_private.interview_events e
  join iwb_private.interview_events r on r.session_id=e.session_id
    and r.body->>'action'='requestReview' and r.body->>'reviewId'=e.body->>'reviewId'
  where e.body->>'action'='reviewReady'
)
select (completed_at at time zone 'UTC')::date as day,provider,count(*) as completed_reviews,
  percentile_cont(0.95) within group (order by completed_at-requested_at) as p95_time_to_feedback
from completed group by 1,2 order by 1,2;

select (d.created_at at time zone 'UTC')::date as day,count(*) as earned_debriefs,
  count(distinct s.owner_id) as candidates,
  sum(d.comparison_attempts) as design_comparison_attempts,
  count(*) filter (where d.document ? 'designComparison') as saved_design_comparisons
from iwb_private.interview_debriefs d join iwb_private.interview_sessions s on s.id=d.session_id
group by 1 order by 1;
