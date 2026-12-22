-- Counts and photos per species, for the album and the species pages. They run with the
-- rights of the reader, so only accepted clips count.

-- All species of the list. A species that was not seen yet has 0 visits.
create view public.species_stats with (security_invoker = true) as
with seen as (
  select
    sid as species_id,
    count(*) as visit_count,
    min(v.started_at) as first_seen_at,
    max(v.started_at) as last_seen_at
  from public.visits v, unnest(v.seen_species_ids) as sid
  group by sid
)
select
  s.id, s.scientific_name, s.name_nl, s.name_en,
  coalesce(seen.visit_count, 0) as visit_count,
  (
    select count(*)
    from public.clip_species cs
    join public.clips c on c.id = cs.clip_id
    where cs.species_id = s.id and c.status = 'accepted'
  ) as clip_count,
  seen.first_seen_at,
  seen.last_seen_at
from public.species s
left join seen on seen.species_id = s.id;

-- Visits per species and hour of the day in Belgium. Hours without visits are left out.
create view public.species_hours with (security_invoker = true) as
select
  sid as species_id,
  extract(hour from v.started_at at time zone 'Europe/Brussels')::int as hour,
  count(*) as visit_count
from public.visits v, unnest(v.seen_species_ids) as sid
group by 1, 2;

-- One photo per visit: the bird cut out of the clip with the surest species.
create view public.species_photos with (security_invoker = true) as
select v.species_id, c.id as clip_id, c.recorded_at, c.best_crop_key, c.species_conf
from public.visits v
join public.clips c on c.id = v.cover_clip_id
where v.species_id is not null and c.best_crop_key is not null;

revoke all on public.species_stats, public.species_hours, public.species_photos
  from anon, authenticated;
grant select on public.species_stats, public.species_hours, public.species_photos
  to anon, authenticated, service_role;
