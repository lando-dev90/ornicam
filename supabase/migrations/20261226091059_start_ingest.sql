-- Lets the web app start the ingest. Everyone can call this, so it only works once per 10 minutes.

create table private.manual_ingest (
  only_row boolean primary key default true check (only_row),
  started_at timestamptz not null
);

insert into private.manual_ingest (started_at) values ('-infinity');

-- True when a run was requested, false when the last request was too recent.
create function public.start_ingest() returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The row lock makes simultaneous calls wait, so only one of them gets through.
  update private.manual_ingest
  set started_at = now()
  where started_at < now() - interval '10 minutes';
  if not found then
    return false;
  end if;
  perform private.run_workflow('ingest.yml');
  return true;
end;
$$;

revoke all on function public.start_ingest() from public, anon, authenticated;
grant execute on function public.start_ingest() to anon, service_role;
