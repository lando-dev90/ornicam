-- Start the GitHub workflows from here, because GitHub skips many scheduled runs.
-- Needs a GitHub token in the Vault under the name github_actions_token (see README).

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Not reachable through the public API.
create schema private;

create function private.run_workflow(workflow text) returns bigint
language plpgsql
set search_path = ''
as $$
declare
  token text;
begin
  select decrypted_secret into token
  from vault.decrypted_secrets
  where name = 'github_actions_token';
  if token is null then
    raise exception 'There is no github_actions_token in the Vault.';
  end if;
  -- GitHub's answer ends up in net._http_response.
  return net.http_post(
    url := 'https://api.github.com/repos/lando-dev90/ornicam/actions/workflows/'
      || workflow || '/dispatches',
    body := '{"ref": "main"}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'User-Agent', 'pg_net'
    ),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function private.run_workflow(text) from public;

-- pg_cron uses UTC. Every hour from 4:00 to 21:00 in Belgium, in summer and winter.
select cron.schedule('ingest', '0 2-20 * * *', $$
  select private.run_workflow('ingest.yml')
  where extract(hour from now() at time zone 'Europe/Brussels') between 4 and 21
$$);

-- 7:30 in winter, 8:30 in summer.
select cron.schedule('daily-check', '30 6 * * *', $$
  select private.run_workflow('daily.yml')
$$);
