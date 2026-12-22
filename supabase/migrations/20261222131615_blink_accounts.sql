-- Blink accounts and their login state. Only the worker may access these.

create table public.blink_accounts (
  id text primary key,
  display_name text,
  auth_status text not null default 'ok' check (auth_status in ('ok', 'needs_login')),
  auth_failures int not null default 0,
  last_synced_at timestamptz,
  last_run_status text,
  last_run_at timestamptz
);

create table public.blink_auth_state (
  account_id text primary key references public.blink_accounts (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- RLS without policies blocks the public API roles. The revoke is a second lock.
alter table public.blink_accounts enable row level security;
alter table public.blink_auth_state enable row level security;
revoke all on public.blink_accounts, public.blink_auth_state from anon, authenticated;
grant select, insert, update, delete
  on public.blink_accounts, public.blink_auth_state to service_role;
