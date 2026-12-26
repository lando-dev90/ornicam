# Ornicam

A Blink camera at a bird feeder, a worker that finds and names the birds, and a small web app to watch them: https://ornicam.vercel.app. Hobby project, see [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) for the plan and [PROGRESS.md](PROGRESS.md) for the current status.

## What it does

**Web app** (Dutch, public, no login)

- **Bezoeken:** today's visits as birds on a branch, by time, with sunrise and sunset. Below it all visits per day, newest first, with thumbnail, time, species and confidence. The first visit of a species gets a stamp. A visit bundles clips from one camera with the same main species and at most 5 minutes between them. It can't tell two birds of the same species apart.
- **Filters** on species (or unknown), date and, with more than one camera, camera. 24 visits per page.
- **Visit page:** plays all clips of the visit one after another. The controls hide while playing; a click, tap or the space bar pauses. Thumbnails jump to a clip. Per clip: the species seen, the model's top 3 and every detection.
- **Species names** in Dutch, English and Latin.
- **Soorten:** an album of all 41 species. Species not seen yet are grey. Filter on seen or not yet seen, and sort by most seen, last seen or name.
- **Page per species:** first and last sighting, number of visits and clips, best photos, visits per hour and the latest visits.
- **Statistieken:** totals, visits per hour, week and species, and how the first and last bird of the day compare with sunrise and sunset. Every chart except the one per species is also there as a table.
- **Status**, under "Schuurtje" in the menu: Blink login, last run, newest clip, and the number of clips with a bird, without a bird, waiting and failed.
- **Nakijken**, linked from the status page and from visits with an unknown bird: clips without a species. Whoever knows the shared code can name the bird, or undo that. The code is entered once per device.
- Search engines are asked not to index the site.

**Worker** (GitHub Actions, every hour from 4:00 to 21:00)

- Fetches new clips from one or more Blink accounts, without duplicates. An interrupted run continues in the next one.
- Keeps only clips with a bird. Rejected clips are not stored, only their score.
- Names the bird from a list of 41 Belgian garden birds, or marks it unknown. It can find several species in one clip.
- Removes the sound before a clip goes online.
- Retries network problems, tries a broken clip 3 times, and stops uploading at 8 GB to stay in the free tier.
- All models run inside the worker. No AI services are called.

**Daily check** (GitHub Actions, every morning)

- Fails, so GitHub sends a mail, when a new Blink login is needed, no clip came in for 3 days, storage is above 7 GB, or Supabase or R2 can't be reached.

**Local scripts** in `worker/scripts/`

- `bootstrap_auth.py`: log in to Blink with a 2FA code.
- `download_samples.py`: save recent clips for testing.
- `evaluate.py`: measure bird detection and species against your own labels.
- `reprocess.py`: name the stored clips again after a change to the model or species list.

**Not included:** correcting a species that the model named, viewing rejected clips, notifications for new birds, and automatic removal of old clips. Ideas for later are in the [backlog](DEVELOPMENT_PLAN.md#13-backlog).

## Setup

Needed: [uv](https://docs.astral.sh/uv/) and ffmpeg (`brew install uv ffmpeg`), and Node 22.

### Supabase

1. Create a free project.
2. Run the files in `supabase/migrations/` in order, for example in the SQL editor.
3. Copy `.env.example` to `.env` and fill in the project URL and the **secret** key. This is for the worker.
4. Copy `web/.env.example` to `web/.env.local` and fill in the URL and the **publishable** key. This is for the web app.

The security advisor reports `account_status` and `clip_status_counts` as "Security Definer View". That is on purpose: they show the status page totals that are otherwise hidden.

The page `/review` needs a shared code. Set or change it in the SQL editor. Never put the code or its hash in a migration or in the repo:

```sql
insert into private.review_code (code_hash)
values (extensions.crypt('<code>', extensions.gen_salt('bf')))
on conflict (only_row) do update set code_hash = excluded.code_hash;
```

### Cloudflare R2

1. Create a bucket named `ornicam`.
2. In the bucket settings, enable the public development URL (`r2.dev`). Everything in this bucket is public.
3. Create an R2 API token with **Object Read & Write** on this bucket only.

**Costs:** R2 is free up to 10 GB, 1 million writes and 10 million reads per month. Above that, Cloudflare bills automatically and has no spending limit for R2. Two safeguards:

- The worker uploads nothing once the bucket holds 8 GB (`MAX_BUCKET_GB`). The run then fails, so GitHub sends a mail.
- Set a budget alert at Cloudflare: Manage Account > Billing > Billable Usage > Create budget alert, for example at $1. It only sends a mail and doesn't stop anything.

### GitHub Actions

Add these as repository secrets:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key |
| `BLINK_ACCOUNTS` | `[{"id": "home", "enabled": true}]` |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | from the R2 API token |
| `R2_BUCKET` | `ornicam` |

### Vercel

1. Import this repo and set the root directory to `web`.
2. Add `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `R2_PUBLIC_BASE_URL` as environment variables. Never add the secret key.

Every push to `main` deploys the web app. `web/vercel.json` runs it in Frankfurt, close to the database.

## Blink login

Run once per account, and again when a run says a new login is needed:

```sh
cd worker
uv run scripts/bootstrap_auth.py --account home
```

It asks for the Blink email, password and 2FA code. Only the resulting tokens are saved, in Supabase. The password is never stored.

Every login replaces the saved token, so don't run local scripts while a workflow is running.

A network problem doesn't count as a failed login. After 3 refused logins the worker stops trying, and the daily check fails until you run the command above.

### Adding an account

1. Add it to `BLINK_ACCOUNTS`, in `.env` and in the GitHub secret, for example `[{"id": "home", "enabled": true}, {"id": "second", "enabled": true}]`. The id is public.
2. Run `bootstrap_auth.py` with the new id.

Set `enabled` to `false` to skip an account.

### Updating `blinkpy`

Blink has no official API, so a change on their side can break the worker. The version is pinned on purpose.

1. Read the [release notes](https://github.com/fronzbot/blinkpy/releases).
2. In `worker/`: `uv add blinkpy==<version>` and `uv run pytest`.
3. Test with real clips, while no workflow is running: `uv run python -m birdcam.main --dry-run --limit 3`. Check that it lists clips; older versions returned an empty list without an error.
4. Commit and push.

## Clip retention

Auto Delete in the Blink app is set to 30 days. Clips that are not fetched within that time are lost.

## Test clips

```sh
cd worker
uv run scripts/download_samples.py --account home --days 7
```

Clips go to `worker/testdata/`, which is gitignored. Fill in `has_bird` (yes/no) and `species` in `labels.csv` by hand.

## Fetching clips

```sh
gh workflow run ingest.yml                             # everything new
gh workflow run ingest.yml -f dry_run=true -f limit=5  # analyse only, save nothing
```

Locally: `uv run python -m birdcam.main --dry-run --limit 5` in `worker/`.

The first real run took 171 seconds for 27 clips, plus about 40 seconds to set up.

A clip that fails is tried 3 times and then stays on status `error`. To try again: `update clips set attempts = 0 where status = 'error';`

## Schedule

Two `pg_cron` jobs in Supabase start the workflows, because GitHub skips many scheduled runs:

- `ingest.yml` every hour from 4:00 to 21:00 Belgian time. At night it is too dark for birds.
- `daily.yml` every morning, at 7:30 in winter and 8:30 in summer.

The `schedule` in the workflows is only a backup. When both start the daily check, a problem can give two mails.

The button "Nu clips ophalen" on `/status` starts `ingest.yml` too, through the function `start_ingest`. Everyone can use it, so it works at most once per 10 minutes.

The jobs and the button need a GitHub token:

1. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with access to only this repo, and the repository permission **Actions: Read and write**.
2. Save it in the Supabase dashboard: open the project `ornicam` (not the Integrations page of the organisation), then Integrations > Vault. Add it as a secret with the name `github_actions_token`. Never put it in a migration or in the repo.
3. Test it in the SQL editor: `select private.run_workflow('ingest.yml');`. Then `gh run list --workflow ingest.yml` shows a new run.

When the token expires, create a new one and replace the value of the secret. To see what went wrong:

```sql
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
select status_code, content, error_msg, created from net._http_response order by created desc limit 10;
```

The second table is GitHub's answer, kept for a few hours. 401 means the token is wrong or expired.

## When something stops working

`daily.yml` checks every morning and fails, so GitHub sends a mail, when:

- an account needs a new Blink login;
- no clip came in for 3 days (`STALE_DAYS`). Check the camera's battery, the Blink subscription and `gh run list --workflow ingest.yml`, then see "Updating `blinkpy`";
- the bucket holds more than 7 GB (`WARN_BUCKET_GB`);
- Supabase or R2 can't be reached.

To see it fail: `gh workflow run daily.yml -f stale_days=0` or `-f warn_bucket_gb=0`.

**Runs don't start.** Check the token and the jobs, see "Schedule".

**Workflows are off.** GitHub disables workflows with a schedule after 60 days without activity in the repo. Supabase can't start them then either, so the daily check stops too. GitHub mails a warning first. Any commit prevents it. To turn them on again:

```sh
gh workflow enable ingest.yml
gh workflow enable daily.yml
```

**Supabase is paused.** This happens after a week without activity, for example when the schedules were off. Open the project in the Supabase dashboard and choose Resume. Data is kept, but don't leave it paused for months.

Clips stay in the Blink cloud for 30 days, so nothing is lost if this is fixed in time. After more than 7 days without runs nothing special is needed either: ingest continues from the last clip it saw.

## Bird detection

`uv run scripts/evaluate.py` compares the detector with your labels. With 27 clips, the first row on 26 December 2026 and the others on 22 December:

| Model | Birds found | False alarms |
|---|---|---|
| `yolo26s` at 640 px, second look in grey (in use) | 18 of 19 | 0 of 8 |
| `yolo26s` at 640 px | 17 of 19 | 0 of 8 |
| `yolo26n` at 640 px | 16 of 19 | 0 of 8 |

The thresholds were chosen on these same clips, so expect somewhat lower results on new ones. Larger input finds fewer birds, because they sit very close to the camera.

## Species

WingCLIP compares each bird with the species in `worker/data/species_be.yaml`. A species counts when at least 2 frames agree on it; otherwise the clip is unknown. A second species only counts when it shares a frame with the main one, because a single bird is sometimes misread in a few frames. The run summary lists birds that match a species outside the list much better. In poor light these are often wrong guesses (tropical kingfishers), so only add a species that makes sense here.

After a change to the list, the model or the thresholds, name the stored clips again:

```sh
cd worker
uv run scripts/reprocess.py        # clips with an older model or list
uv run scripts/reprocess.py --all  # everything, needed after changing a threshold
uv run scripts/reprocess.py --since 2026-12-22T08:00  # only clips from this UTC time
uv run scripts/reprocess.py --clip 523  # only this clip
```

It reads the videos from R2 and doesn't need Blink. Clips that a person named on `/review` are skipped, even with `--all`. The 17 clips of 22 December 2026 took about 30 seconds.

`evaluate.py` also reports how often the main species is right, for clips with a Dutch name in the `species` column of `labels.csv`. On 26 December 2026 that was 17 of 18.

## Licences

| Part | Licence |
|---|---|
| `ultralytics` and its YOLO weights | AGPL-3.0 |
| WingCLIP 0.3 weights | CC BY-NC 4.0 (non-commercial) |
| `timm` | Apache-2.0 |
| `blinkpy` | MIT |

## Development

Worker:

```sh
cd worker
uv run ruff format . && uv run ruff check . && uv run mypy && uv run pytest
```

Web app:

```sh
cd web
npm install
npm run dev
npm run lint && npm run build
```

CI runs the same checks on every push to `main`.
