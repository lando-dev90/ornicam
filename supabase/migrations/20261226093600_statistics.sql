-- Counts of visits for the statistics page, in Belgian time. They run with the rights of
-- the reader, so only accepted clips count. Hours, weeks and days without visits are
-- left out.

create view public.visit_hours with (security_invoker = true) as
select
  extract(hour from started_at at time zone 'Europe/Brussels')::int as hour,
  count(*) as visit_count
from public.visits
group by 1;

-- A week is named after its Monday.
create view public.visit_weeks with (security_invoker = true) as
select
  date_trunc('week', started_at at time zone 'Europe/Brussels')::date as week,
  count(*) as visit_count
from public.visits
group by 1;

-- The first and last clip with a bird of each day.
create view public.visit_days with (security_invoker = true) as
select
  (started_at at time zone 'Europe/Brussels')::date as day,
  min(started_at) as first_at,
  max(ended_at) as last_at
from public.visits
group by 1;

revoke all on public.visit_hours, public.visit_weeks, public.visit_days
  from anon, authenticated;
grant select on public.visit_hours, public.visit_weeks, public.visit_days
  to anon, authenticated, service_role;
