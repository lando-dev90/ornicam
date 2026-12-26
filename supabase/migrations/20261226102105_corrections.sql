-- Lets the web app name the bird in clips without a species, for whoever knows the shared
-- code. Set the code by hand (see README): this repo is public.

-- Set when a person chose the species. reprocess.py leaves these clips alone.
alter table public.clips add column corrected_at timestamptz;
grant select (corrected_at) on public.clips to anon, authenticated;

-- No score when a person chose the species.
alter table public.clip_species alter column conf drop not null;

create table private.review_code (
  only_row boolean primary key default true check (only_row),
  code_hash text not null
);

create function public.check_review_code(code text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.review_code r
    where r.code_hash = extensions.crypt(code, r.code_hash)
  );
$$;

-- Names the bird in a clip without a species. Without a species id it undoes that.
-- False when the code is wrong. Clips that the model named can't be changed.
create function public.correct_clip(code text, clip bigint, new_species bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.check_review_code(code), false) then
    return false;
  end if;
  update public.clips
  set
    species_id = new_species,
    species_conf = null,
    corrected_at = case when new_species is not null then now() end
  where id = clip
    and status = 'accepted'
    and (species_id is null or corrected_at is not null);
  if not found then
    raise exception 'This clip can''t be corrected.';
  end if;
  delete from public.clip_species where clip_id = clip;
  if new_species is not null then
    insert into public.clip_species (clip_id, species_id, conf, crop_count)
    values (clip, new_species, null, 0);
  end if;
  return true;
end;
$$;

revoke all on function
  public.check_review_code(text), public.correct_clip(text, bigint, bigint)
from public, anon, authenticated;
grant execute on function
  public.check_review_code(text), public.correct_clip(text, bigint, bigint)
to anon, service_role;
