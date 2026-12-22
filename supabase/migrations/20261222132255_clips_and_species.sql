-- Clips, species and detections, plus what the public web app may read.

create extension if not exists vector with schema extensions;

create table public.cameras (
  id bigint generated always as identity primary key,
  account_id text not null references public.blink_accounts (id),
  blink_camera_id text not null,
  name text,
  unique (account_id, blink_camera_id)
);

create table public.species (
  id bigint generated always as identity primary key,
  scientific_name text unique not null,
  name_nl text not null,
  name_en text
);

create type public.clip_status as enum ('pending', 'rejected_no_bird', 'accepted', 'error');

create table public.clips (
  id bigint generated always as identity primary key,
  account_id text not null references public.blink_accounts (id),
  camera_id bigint references public.cameras (id),
  blink_media_id text not null,
  source_ref jsonb,                    -- what the ClipSource needs to download it again
  recorded_at timestamptz not null,
  duration_s real,
  status public.clip_status not null default 'pending',
  attempts int not null default 0,
  error text,
  video_key text,                      -- R2 keys, only for accepted clips
  thumb_key text,
  best_crop_key text,
  bird_frame_count int,
  max_bird_conf real,                  -- also filled for rejected clips, for tuning
  species_id bigint references public.species (id),  -- main species, null = unknown
  species_conf real,
  species_top3 jsonb,                  -- [{scientific_name, score}, ...]
  embedding extensions.vector(768),    -- mean crop embedding
  model_versions jsonb,
  processed_at timestamptz,
  unique (account_id, blink_media_id)
);

-- Every species seen in a clip; used for filters and counts.
create table public.clip_species (
  clip_id bigint not null references public.clips (id) on delete cascade,
  species_id bigint not null references public.species (id),
  conf real not null,
  crop_count int not null,
  primary key (clip_id, species_id)
);

create table public.detections (
  id bigint generated always as identity primary key,
  clip_id bigint not null references public.clips (id) on delete cascade,
  frame_index int not null,
  frame_time_s real not null,
  bbox real[] not null check (cardinality(bbox) = 4),  -- x1,y1,x2,y2 from 0 to 1
  bird_conf real not null,
  species_id bigint references public.species (id),
  species_conf real
);

create index on public.clips (status, recorded_at desc);
create index on public.clips (camera_id);
create index on public.clips (species_id);
create index on public.clip_species (species_id);
create index on public.detections (clip_id);
create index on public.detections (species_id);

-- The status page needs numbers that RLS hides. These views run with the rights of
-- their owner on purpose, and only show counts, times and the login status.
create view public.account_status with (security_invoker = false) as
select
  a.id,
  a.display_name,
  a.auth_status,
  a.last_run_status,
  a.last_run_at,
  (select max(c.recorded_at) from public.clips c where c.account_id = a.id) as newest_clip_at
from public.blink_accounts a;

create view public.clip_status_counts with (security_invoker = false) as
select account_id, status, count(*) as clip_count
from public.clips
group by account_id, status;

-- Access: the worker (service_role) can do everything, the public can only read.
alter table public.cameras enable row level security;
alter table public.species enable row level security;
alter table public.clips enable row level security;
alter table public.clip_species enable row level security;
alter table public.detections enable row level security;

revoke all on
  public.cameras, public.species, public.clips, public.clip_species, public.detections,
  public.account_status, public.clip_status_counts
from anon, authenticated;

grant select, insert, update, delete on
  public.cameras, public.species, public.clips, public.clip_species, public.detections
to service_role;
grant select on public.account_status, public.clip_status_counts to service_role;

grant select on
  public.cameras, public.species, public.clip_species, public.detections,
  public.account_status, public.clip_status_counts
to anon, authenticated;

-- Not public: source_ref, error, attempts and embedding. So "select *" fails for the
-- web app; it has to name its columns.
grant select (
  id, account_id, camera_id, blink_media_id, recorded_at, duration_s, status,
  video_key, thumb_key, best_crop_key, bird_frame_count, max_bird_conf,
  species_id, species_conf, species_top3, model_versions, processed_at
) on public.clips to anon, authenticated;

create policy "Public can read cameras" on public.cameras
  for select to anon, authenticated using (true);
create policy "Public can read species" on public.species
  for select to anon, authenticated using (true);
create policy "Public can read accepted clips" on public.clips
  for select to anon, authenticated using (status = 'accepted');
create policy "Public can read species of accepted clips" on public.clip_species
  for select to anon, authenticated
  using (exists (select 1 from public.clips c where c.id = clip_id and c.status = 'accepted'));
create policy "Public can read detections of accepted clips" on public.detections
  for select to anon, authenticated
  using (exists (select 1 from public.clips c where c.id = clip_id and c.status = 'accepted'));
