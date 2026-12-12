-- Run with psql as a local operator. See services/code_judge/README.md.
-- One dedicated host and a complete window. Only aggregates leave PostgreSQL.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
set local time zone 'UTC';

-- Omit both amounts for a timing report. Unknown costs stay null.
\if :{?hourly_usd}
\else
  \set hourly_usd ''
\endif
\if :{?other_usd}
\else
  \set other_usd ''
\endif

select isfinite(:'window_start'::timestamptz) and
       :'window_start'::timestamptz < :'window_end'::timestamptz and
       :'window_end'::timestamptz <= now() and
       ((rate is null and extra is null) or
        (rate is not null and extra is not null and
         rate >= 0 and rate < 'Infinity'::numeric and
         extra >= 0 and extra < 'Infinity'::numeric)) as valid
from (select nullif(:'hourly_usd','')::numeric as rate,
             nullif(:'other_usd','')::numeric as extra) prices
\gset
\if :valid
\else
  do $$begin raise exception 'Supply a past window and either both finite, nonnegative USD amounts or neither.'; end$$;
\endif

-- Reject incomplete samples instead of treating missing service time as idle.
select exists (
  select from iwb_private.code_runs
  where created_at < :'window_end' and
    (created_at >= :'window_start' or ended_at > :'window_start'
      or status in ('queued','running','cancel_requested'))
    and (created_at < :'window_start' or ended_at is null or ended_at > :'window_end'
      or ended_at < created_at or started_at < created_at or started_at > ended_at
      or ((claims > 0 or status='finished') and started_at is null))
) as incomplete
\gset
\if :incomplete
  do $$begin raise exception 'Use a drained window with complete run timestamps.'; end$$;
\endif

with runs as (
  select language, mode, status, claims, created_at, started_at, ended_at,
         extract(epoch from ended_at - started_at) as seconds
  from iwb_private.code_runs
  where created_at >= :'window_start' and created_at < :'window_end'
), spans as (
  -- A reclaimed lease can overlap other recorded intervals. Count each wall second once.
  select unnest(range_agg(tstzrange(started_at,ended_at,'[)'))) as span
  from runs where started_at is not null
), host as (
  select extract(epoch from :'window_end'::timestamptz - :'window_start'::timestamptz) as paid_s,
         coalesce((select sum(extract(epoch from upper(span)-lower(span))) from spans),0) as busy_s,
         (select sum(seconds) from runs) as total_s
), summary as (
  select coalesce(language,'all') as language, count(*) as admitted,
         count(*) filter (where status='finished') as allowance_used,
         count(*) filter (where status='finished' and mode <> 'examples') as grades,
         count(*) filter (where status='unavailable') as service_failures,
         count(*) filter (where status='canceled') as canceled,
         coalesce(sum(greatest(claims-1,0)),0) as lease_retries,
         count(started_at) as started,
         percentile_disc(0.95) within group (
           order by extract(epoch from started_at - created_at)
         ) as p95_queue_s,
         coalesce(sum(seconds) filter (where status='finished'),0) as finished_s,
         coalesce(sum(seconds) filter (where status='unavailable'),0) as failed_s,
         coalesce(sum(seconds) filter (where status='canceled'),0) as canceled_s,
         coalesce(sum(seconds),0) as elapsed_s
  from runs group by rollup(language)
), costs as (
  select summary.*,
         case when language='all' then paid_s - busy_s end as idle_s,
         case when language='all' then (paid_s - busy_s) * nullif(:'hourly_usd','')::numeric / 3600 end as idle_usd,
         (paid_s * nullif(:'hourly_usd','')::numeric / 3600 + nullif(:'other_usd','')::numeric) *
           case when language='all' then 1 else elapsed_s / nullif(total_s,0) end as allocated_usd
  from summary cross join host
)
select language, admitted, started, allowance_used, grades, service_failures, canceled,
       lease_retries, p95_queue_s, finished_s, failed_s, canceled_s, idle_s,
       round(idle_usd,8) as idle_usd, round(allocated_usd,8) as estimated_usd,
       round(allocated_usd / nullif(grades,0),8) as usd_per_grade
from costs order by language='all', language;
commit;
