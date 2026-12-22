# Ornicam

A Blink camera at a bird feeder, a worker that finds and names the birds, and a small web app to watch them. Hobby project, see [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

**Status:** phase 0. The first run on GitHub Actions worked on 22 December 2026; a second run at least a day later has to confirm that the login lasts.

## Setup

1. Install [uv](https://docs.astral.sh/uv/): `brew install uv`.
2. Copy `.env.example` to `.env` and fill in the Supabase URL and secret key.
3. Create the tables by running the files in `supabase/migrations/` on the Supabase project.
4. Add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `BLINK_ACCOUNTS` as repository secrets for GitHub Actions, with the same values as in `.env`.

## Blink login

Run once per account, and again when a run says a new login is needed:

```sh
cd worker
uv run scripts/bootstrap_auth.py --account home
```

It asks for the Blink email, password and 2FA code. Only the resulting tokens are saved, in Supabase. The password is never stored.

Every login replaces the saved token, so don't run local scripts while a workflow is running.

## Clip retention

Auto Delete in the Blink app is set to 30 days. Clips that are not fetched within that time are lost.

## Test clips

```sh
cd worker
uv run scripts/download_samples.py --account home --days 7
```

Clips go to `worker/testdata/`, which is gitignored. Fill in `has_bird` (yes/no) and `species` in `labels.csv` by hand.

## Phase 0 check

```sh
gh workflow run spike.yml
```

Logs in, counts the clips of the last 24 hours and downloads one to a temporary folder. The same check runs locally with `uv run python -m birdcam.spike`.

## Development

```sh
cd worker
uv run pytest
uv run ruff check .
```
