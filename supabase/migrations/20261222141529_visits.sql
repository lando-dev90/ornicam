-- A visit bundles clips from one camera with the same main species (or unknown) and at
-- most 5 minutes between them. It can't tell two birds of the same species apart.
create view public.visits with (security_invoker = true) as
with marked as (
  select
    id, camera_id, species_id, species_conf, max_bird_conf, recorded_at,
    coalesce(recorded_at - lag(recorded_at) over w > interval '5 minutes', true) as is_start
  from public.clips
  where status = 'accepted'
  window w as (partition by camera_id, species_id order by recorded_at, id)
),
numbered as (
  select
    *,
    count(*) filter (where is_start)
      over (partition by camera_id, species_id order by recorded_at, id) as visit_no
  from marked
),
grouped as (
  select
    camera_id,
    species_id,
    min(recorded_at) as started_at,
    max(recorded_at) as ended_at,
    array_agg(id order by recorded_at, id) as clip_ids,
    -- the clip with the surest species represents the visit
    (array_agg(id order by species_conf desc nulls last, max_bird_conf desc, id))[1]
      as cover_clip_id
  from numbered
  group by camera_id, species_id, visit_no
)
select
  g.*,
  -- every species seen in the visit, for the filter
  array(
    select distinct cs.species_id from public.clip_species cs
    where cs.clip_id = any (g.clip_ids)
  ) as seen_species_ids
from grouped g;

revoke all on public.visits from anon, authenticated;
grant select on public.visits to anon, authenticated, service_role;
