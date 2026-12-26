# Ornicam: development plan

This is the briefing for Claude Code. Build the project in this repo, phase by phase. Commit per phase (or smaller) and stop after each phase so the acceptance criteria can be checked.

## 1. Goal

A Blink camera hangs near a bird feeder and records clips on motion. The system:

1. regularly fetches new clips from Blink;
2. decides per clip whether there is a bird in it (many are false alarms: wind, shadows, rain, cats);
3. keeps only the good clips in Cloudflare R2, with metadata in Supabase;
4. determines the bird species;
5. shows the clips in a simple web app on Vercel.

This is a hobby project for about 5 users. Choose the simplest thing that works at that scale. Ideas for later are in the [backlog](#13-backlog).

## 2. Constraints

- **Free infrastructure.** Free tiers only: GitHub Actions, Cloudflare R2, Supabase Free, Vercel Hobby, open models. The only paid part is the Blink subscription.
- **Hard requirement: no AI APIs at runtime.** The worker and web app never call an AI API (Claude, OpenAI, Gemini, Workers AI, Hugging Face Inference or similar), not even as a fallback. All inference runs inside the worker process with downloaded open weights. Downloading weights from Hugging Face is fine. Writing the code with Claude Code falls outside this rule.
- **Hardware:** Blink Outdoor 4 with the included (white) Sync Module Core.
- **Everything in the cloud.** No Raspberry Pi or local server.
- **No authentication** in the web app. Accepted clips are publicly readable.
- **Multiple Blink accounts.** Adding a second account is configuration, not a code change.
- **UI is secondary.** Functional and readable is enough. Keep the UI layer thin and separate data fetching from presentation.
- **Language.** UI text in Dutch. Code, comments, docs, commits and logs in English.
- **Non-commercial.** The WingCLIP weights are CC BY-NC 4.0.

### Privacy

- The repo and its Actions logs and job summaries are public. Never log usernames, tokens, media URLs or raw Blink responses.
- Only accepted clips are uploaded to R2. The bucket is public, so nothing unfiltered goes in it.
- Remove the audio track before upload (`ffmpeg -c:v copy -an`); clips may contain conversations.
- Never commit camera footage. Test clips live in the gitignored `worker/testdata/`.

### Blink subscription

The Sync Module Core has no local storage, so clips come from the Blink cloud and require an active subscription. Retention depends on region and on the Auto Delete setting in the Blink app. It is set to **30 days** (checked 22 December 2026), so the pipeline must fetch clips within that period.

Keep the clip source behind an interface (`ClipSource`). Only build `CloudClipSource` now, but don't put cloud-specific assumptions in the interface, so `LocalStorageClipSource` can be added later.

## 3. Architecture

```
 GitHub Actions (every hour, 4:00 to 21:00)
 ┌───────────────────────────────────────────────────────────┐
 │ Python worker, per Blink account:                         │
 │   1. load auth state, log in, save refreshed state        │
 │   2. list clips since watermark, insert as 'pending'      │
 │   3. per pending clip:                                    │
 │      a. download, extract frames (ffmpeg)                 │
 │      b. YOLO: is there a bird? ── no ──► rejected         │
 │      c. crop the birds                                    │
 │      d. WingCLIP: species + embedding per crop            │
 │      e. combine crops into species + confidence           │
 │      f. upload mp4 + thumbnail + crop to R2               │
 │      g. write metadata to Supabase                        │
 └───────────────────────────────────────────────────────────┘
            │                              │
            ▼                              ▼
   Cloudflare R2 (public bucket)     Supabase (Postgres + pgvector)
            │                              │
            └──────────────┬───────────────┘
                           ▼
              Next.js app on Vercel (read-only, no auth)
```

| Part | Choice | Why |
|---|---|---|
| Background job | GitHub Actions, `schedule` + `workflow_dispatch` | Free, runs Python and PyTorch on CPU. |
| Blink access | `blinkpy >= 0.26.0` (unofficial) | There is no official API. Older versions use an endpoint that stopped listing new clips in November 2026. |
| Bird detection | YOLO small, `yolo26s` (`ultralytics`), COCO class `bird` | Fast on CPU, no training. Finds more birds than nano on our own clips. |
| Species | WingCLIP 0.3, limited to a Belgian species list | Small and made for birds. BioCLIP 2 (MIT) is the fallback; it shares the same embedding space and text matrix. |
| Video storage | Cloudflare R2 | 10 GB free, no egress costs. |
| Metadata | Supabase Postgres with `pgvector` | Free, SQL, vectors for later clustering. |
| Web app | Next.js (App Router) on Vercel Hobby | Familiar workflow. |

The worker is a plain CLI (`python -m birdcam.main`) with configuration from environment variables. Nothing in it may depend on GitHub Actions, so it can move to another host.

## 4. Repo structure

```
/
├─ README.md
├─ CLAUDE.md
├─ PROGRESS.md              # current status and next steps
├─ DEVELOPMENT_PLAN.md
├─ .github/workflows/
│  ├─ ingest.yml              # cron + manual dispatch
│  ├─ daily.yml               # health checks
│  └─ ci.yml                  # lint + tests
├─ worker/
│  ├─ pyproject.toml
│  ├─ src/birdcam/
│  │  ├─ config.py            # env, accounts, settings
│  │  ├─ main.py              # entrypoint: run all accounts
│  │  ├─ health.py            # daily checks
│  │  ├─ sources/
│  │  │  ├─ base.py           # ClipSource interface, ClipRef
│  │  │  └─ blink_cloud.py    # CloudClipSource via blinkpy
│  │  ├─ auth_state.py        # load/save Blink auth state
│  │  ├─ frames.py            # ffmpeg: frames, strip audio
│  │  ├─ detect.py            # YOLO detection + crops
│  │  ├─ classify.py          # species + embedding
│  │  ├─ vote.py              # combine crops per clip
│  │  ├─ weights.py           # download and check model files
│  │  ├─ retry.py             # retries for Blink requests
│  │  ├─ storage_r2.py        # upload to R2
│  │  ├─ db.py                # Supabase reads/writes
│  │  └─ species.py           # load species list
│  ├─ data/species_be.yaml
│  ├─ scripts/
│  │  ├─ bootstrap_auth.py    # one-time interactive 2FA login, local
│  │  ├─ download_samples.py  # save clips to testdata/, local
│  │  ├─ evaluate.py          # score the pipeline against labels
│  │  └─ reprocess.py         # classify stored clips again
│  ├─ testdata/               # gitignored: own clips + labels.csv
│  └─ tests/
├─ design/                    # mock-ups and assets for phases 6 to 11
├─ supabase/migrations/
└─ web/                       # Next.js app
   ├─ app/                    # pages; shared parts in ui/
   ├─ lib/                    # all data fetching, dates, sun times
   └─ public/                 # drawings, textures, icons
```

## 5. Configuration and secrets

Worker secrets live in GitHub Actions Secrets, web variables in Vercel. Nothing in the repo.

| Name | Contents |
|---|---|
| `BLINK_ACCOUNTS` | JSON array, see below |
| `SUPABASE_URL` | project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service key, worker only |
| `R2_ACCOUNT_ID` | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | token with write access to one bucket |
| `R2_BUCKET` | e.g. `ornicam` |
| `R2_PUBLIC_BASE_URL` | public bucket URL, only used by the web app |

```json
[
  { "id": "home", "enabled": true }
]
```

`id` is a stable slug, used as database key and in R2 paths. It is publicly visible. The Blink username and password are not stored anywhere; `bootstrap_auth.py` asks for them. To add an account: add an entry, run `bootstrap_auth.py` locally for it, done.

### Tunables (env, defaults in `config.py`)

| Name | Default | Meaning |
|---|---|---|
| `MAX_FRAMES` | `40` | frames per clip, spread evenly over the whole clip |
| `MAX_FPS` | `8` | upper limit for short clips |
| `YOLO_SIZE` | `640` | input size; larger finds fewer birds, because they are close by |
| `BIRD_CONF` | `0.35` | minimum YOLO confidence for `bird` |
| `MIN_BIRD_FRAMES` | `2` | frames with a bird needed to keep a clip |
| `SPECIES_MIN_CONF` | `0.40` | below this the species is unknown |
| `SOFTMAX_TEMP` | `0.01` | temperature for species scores, see 9.4 |
| `OUTSIDE_MARGIN` | `0.05` | cosine lead at which a species outside the list wins, see 9.4 |
| `LOOKBACK_HOURS` | `24` | overlap when listing, for late uploads and skipped runs |
| `INITIAL_LOOKBACK_DAYS` | `7` | how far back the first run goes |
| `TIME_BUDGET_MIN` | `12` | start no new clips after this many minutes |
| `MAX_ATTEMPTS` | `3` | tries per clip before it stays on `error` |
| `MAX_BUCKET_GB` | `8` | the worker uploads nothing above this size |
| `WARN_BUCKET_GB` | `7` | the daily check warns above this size |
| `STALE_DAYS` | `3` | warn when no new clip has arrived for this long |

All values are starting points. Tune them as real clips come in.

## 6. Blink authentication

Blink requires 2FA on first login, which CI can't answer.

1. `bootstrap_auth.py --account home` runs locally, asks for the username, password and 2FA code, and writes the auth state (tokens + hardware ID) to `blink_auth_state`.
2. Each run loads that state and **only refreshes the token**. It never does a password login, so it can't trigger 2FA codes. `blinkpy`'s own `startup()` falls back to a password login, so don't use it in the worker.
3. **Save the new state directly after the refresh**, before touching any clips. A crash later in the run must never lose a new token.
4. **Never save `username` or `password`.** `blinkpy` includes both in its state, so save a fixed list of fields.
5. After 3 consecutive failed refreshes, set `auth_status = 'needs_login'` and skip the account until `bootstrap_auth.py` resets it.
6. One failing account never blocks the others. The job finishes the rest and then exits with an error, so GitHub sends a mail.

`blink_auth_state` has RLS without public policies. Pin `blinkpy` to an exact version and describe how to update it in the README.

## 7. Data model (Supabase)

Enable `pgvector`. All times are UTC (`timestamptz`). This is the outline; the files in `supabase/migrations/` are the exact version.

```sql
create table blink_accounts (
  id text primary key,                 -- slug from BLINK_ACCOUNTS
  display_name text,
  auth_status text not null default 'ok',     -- ok | needs_login
  auth_failures int not null default 0,
  last_synced_at timestamptz,          -- watermark
  last_run_status text,
  last_run_at timestamptz
);

create table blink_auth_state (
  account_id text primary key references blink_accounts(id),
  state jsonb not null,                -- never contains the password
  updated_at timestamptz not null default now()
);

create table cameras (
  id bigserial primary key,
  account_id text not null references blink_accounts(id),
  blink_camera_id text not null,
  name text,
  unique (account_id, blink_camera_id)
);

create table species (
  id bigserial primary key,
  scientific_name text unique not null,
  name_nl text not null,
  name_en text
);

create type clip_status as enum ('pending', 'rejected_no_bird', 'accepted', 'error');

create table clips (
  id bigserial primary key,
  account_id text not null references blink_accounts(id),
  camera_id bigint references cameras(id),
  blink_media_id text not null,
  source_ref jsonb,                    -- what the ClipSource needs to download it again
  recorded_at timestamptz not null,
  duration_s real,
  status clip_status not null default 'pending',
  attempts int not null default 0,
  error text,
  video_key text,                      -- R2 key, only for accepted clips
  thumb_key text,
  best_crop_key text,
  bird_frame_count int,
  max_bird_conf real,                  -- also filled for rejected clips, for tuning
  species_id bigint references species(id),   -- main species, null = unknown
  species_conf real,
  corrected_at timestamptz,            -- set when a person chose the species
  species_top3 jsonb,                  -- [{scientific_name, score}, ...]
  embedding vector(768),               -- mean crop embedding
  model_versions jsonb,
  processed_at timestamptz,
  unique (account_id, blink_media_id)
);

-- every species seen in a clip; used for filters and counts
create table clip_species (
  clip_id bigint not null references clips(id) on delete cascade,
  species_id bigint not null references species(id),
  conf real,                           -- null when a person chose the species
  crop_count int not null,
  primary key (clip_id, species_id)
);

create table detections (
  id bigserial primary key,
  clip_id bigint not null references clips(id) on delete cascade,
  frame_index int not null,
  frame_time_s real not null,
  bbox real[4] not null,               -- x1,y1,x2,y2 normalised 0..1
  bird_conf real not null,
  species_id bigint references species(id),
  species_conf real
);

create index on clips (status, recorded_at desc);
create index on clip_species (species_id);
create index on detections (clip_id);
```

**RLS:** enable it on every table. Public `select` on `cameras` and `species`, on `clips` where `status = 'accepted'`, and on `clip_species` and `detections` of accepted clips. No public access to `blink_accounts` and `blink_auth_state`. Column grants on `clips` hide `source_ref`, `error`, `attempts` and `embedding`, so the web app must name its columns instead of using `select *`.

**Visits:** the view `visits` bundles accepted clips, see section 11. It runs with the rights of the reader, so RLS applies. `species_stats`, `species_hours` and `species_photos` build on it in the same way, for the species pages, and `visit_hours`, `visit_weeks` and `visit_days` for the statistics. A visit counts for every species seen in it.

**Status page:** it needs data that RLS hides, so expose two read-only views that run with owner rights: `account_status` (id, display name, auth status, last run, newest clip) and `clip_status_counts` (count per account and status). Supabase's security advisor reports these views as errors ("Security Definer View"); that is expected.

**Corrections:** a person can name the bird in a clip without a species. The function `correct_clip` checks a shared code against the hash in `private.review_code`, then fills `clips.species_id`, `clip_species` and `corrected_at`, so every view shows it. `reprocess.py` skips these clips. Clips that the model named can't be corrected.

**Storage:** a 768-float vector is about 3 KB. Store one per clip and none per detection, which leaves room for tens of thousands of clips in the 500 MB free tier. `reprocess.py` can compute crop embeddings again if needed.

Supabase pauses free projects after a week of inactivity. The cron writes keep the project active.

## 8. R2 storage

- One public bucket on its `r2.dev` URL. It is rate-limited and meant for development, which is fine for 5 users.
- Paths: `clips/{account_id}/{yyyy}/{mm}/{dd}/{blink_media_id}.mp4`, plus `.thumb.jpg` and `.crop.jpg`.
- Upload with `boto3` to `https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com` and set the correct `Content-Type`.
- Only accepted clips are uploaded. Rejected clips leave a database row and no files.
- The free tier is 10 GB and Cloudflare bills above it without a hard cap. The worker therefore refuses to upload above `MAX_BUCKET_GB` (8). Clips stay `pending` until there is room. The daily check warns above 7 GB.

## 9. Processing pipeline

### 9.1 Fetching

- `ClipSource.list_new(since) -> list[ClipRef]` and `ClipSource.download(ref, dest)`.
- `since = last_synced_at - LOOKBACK_HOURS`, or `now - INITIAL_LOOKBACK_DAYS` on the first run. The unique constraint removes duplicates.
- Insert all listed clips as `pending` with their `source_ref`, then move `last_synced_at` to the newest `recorded_at`. The queue is now in the database, so processing can stop at any point.
- Process `pending` clips and `error` clips with `attempts < MAX_ATTEMPTS`, oldest first, until `TIME_BUDGET_MIN` is reached. The next run continues.
- Use `get_videos_metadata()` for listing rather than `download_videos()`. Wait briefly between downloads.
- Treat an error reply from Blink as a failure, not as "no new clips".

### 9.2 Frames

- Read the duration with `ffprobe` and take at most `MAX_FRAMES` frames spread over the whole clip, at most `MAX_FPS` per second. Most clips last 5 seconds.
- The frame with the highest bird confidence becomes the thumbnail.

### 9.3 Bird or not

- YOLO on each frame, class `bird` only (COCO index 14). A frame without a sure bird gets a second look in bright grey, because YOLO often takes a dark bird in purple light for a person or dog. WingCLIP always gets the original colours.
- `accepted` when at least `MIN_BIRD_FRAMES` frames have a detection above `BIRD_CONF`, otherwise `rejected_no_bird`.
- Store box and confidence in `detections` for accepted clips. For rejected clips, only store `bird_frame_count` and `max_bird_conf`.
- Birds sit very close to the camera and are often cut off at the bottom. Those are the ones that get missed.

### 9.4 Species

- Crop each detection with a 15% margin, pad it to a square and apply the WingCLIP preprocessing. Without padding, that only keeps the centre square and can cut off the head.
- Compare the embedding with the rows of the supplied text matrix that belong to `species_be.yaml`, matched on scientific name through `labels.json`.
- Score = `softmax(cosine / SOFTMAX_TEMP)` over those rows. Without a temperature, cosine scores are so close together that every species ends up near 1/N. `0.01` is the usual CLIP scale and tends to be overconfident; calibrate it once there are enough labelled clips.
- **Birds outside the list:** also find the best match among all 11,167 species. If that species is not in the list and clearly beats the best candidate, mark the crop unknown and log the name. This shows which species to add.
- Per clip (`vote.py`): group crops by winning species. A species counts when at least 2 crops chose it and their mean score is at least `SPECIES_MIN_CONF`. Extra species must share at least one frame with the main one, otherwise it is most likely one bird that was misread. Write each one to `clip_species`. The one with the most crops becomes `clips.species_id`; if none qualifies it stays `null`.
- Clip embedding = normalised mean of the crop embeddings.
- WingCLIP always answers with a bird, so it only runs on YOLO crops.

### 9.5 Species list

Start `species_be.yaml` with these garden and feeder birds (Dutch names, as shown in the app): koolmees, pimpelmees, zwarte mees, staartmees, kuifmees, matkop, glanskop, roodborst, merel, zanglijster, grote lijster, kramsvogel, koperwiek, vink, keep, groenling, putter, sijs, goudvink, huismus, ringmus, heggenmus, winterkoning, boomklever, boomkruiper, grote bonte specht, groene specht, houtduif, Turkse tortel, holenduif, kauw, zwarte kraai, ekster, Vlaamse gaai, spreeuw, rietgors, geelgors, zwartkop, tjiftjaf, sperwer, halsbandparkiet.

Each entry has `name_nl`, `scientific_name` and `name_en`. Use the names from `labels.json`: kauw is `Coloeus monedula` there, not `Corvus monedula`. At startup, warn about and skip entries without a Dutch name or without a match in `labels.json`.

Matkop and glanskop look nearly identical. Expect mistakes between them.

### 9.6 Models

- Cache weights and Python packages with `actions/cache`. Use the CPU build of PyTorch.
- Pin WingCLIP to an exact Hugging Face revision. It is a small one-person project and may change or disappear.
- `classify.py` has one interface for the image model (`Embedder`). Only WingCLIP is built; add BioCLIP 2 when there are enough labels to compare them.
- Record model and species-list versions in `clips.model_versions`.
- `reprocess.py` classifies accepted clips again from R2, without contacting Blink.
- List licences in the README: `ultralytics` AGPL-3.0, WingCLIP CC BY-NC 4.0, BioCLIP 2 MIT.

## 10. GitHub Actions

### `ingest.yml`

- Started every hour from 4:00 to 21:00 Belgian time by a `pg_cron` job in Supabase, with a GitHub `schedule` every 3 hours as backup. `workflow_dispatch` has `account`, `since`, `limit` and `dry_run`.
- `concurrency: { group: ingest, cancel-in-progress: false }`, timeout 20 minutes.
- Job summary: clips found, accepted, rejected, failed and still pending, per account.

### `daily.yml`

Runs `python -m birdcam.health` once a day and fails, so GitHub sends a mail, when:

- an account needs a new login;
- there has been no new clip for `STALE_DAYS`. Blink can return an empty list without an error, so a green ingest run proves nothing;
- the bucket is above 7 GB;
- Supabase or R2 can't be reached.

### `ci.yml`

`ruff`, light `mypy` and `pytest` for the worker; ESLint and a build for `web/`. Runs on push to `main`. Don't use `next lint`; it was removed in Next.js 16.

### Limits

- The repo is public, so minutes on standard runners are free.
- GitHub skips many scheduled runs, so Supabase starts the workflows. The watermark and lookback cover that.
- GitHub disables schedules in public repos after 60 days without repository activity. Any commit prevents this; the README explains how to re-enable them.
- GitHub's terms limit hosted runners to work related to the repo's software project. A small hobby pipeline is a grey area, which is one reason to keep the worker portable.

## 11. Web app (Vercel)

Next.js App Router with server components and the Supabase client using the publishable key. UI text in Dutch, times in Europe/Brussels.

- `/`: visits, newest first. A visit bundles clips from one camera with the same main species and at most 5 minutes between them (the `visits` view). Shown per day with thumbnail, time, species and confidence. Above the list, the visits of today (or the last day that had some) sit on a branch, by time. Sunrise and sunset are calculated in `web/lib/sun.ts` for Kortrijk. Filters on species (any species seen in the visit), camera and date. Pagination.
- `/clips/[id]`: plays the whole visit from this clip on, clip after clip, with all species in the clip, top 3, detections.
- `/species`: the album. Seen species with visits, clips and last sighting, the others in grey. Filter and sorting are in the URL.
- `/species/[id]`: facts, best photos (at most one per visit), visits per hour and the latest visits of one species.
- `/statistics`: totals, visits per hour, the last 10 weeks, the first and last bird of the last 14 days against sunrise and sunset, and visits per species. The first bird of the first day is left out, because the camera started during that day. The last bird of today is left out, because the day is not over.
- `/status`: last run and login status per account, clip counts per status, and a link to `/review`.
- `/review`: clips without a species, to be named by whoever knows the shared code, and the last corrections with an undo. The code is kept in a cookie. Not in the menu.

Fonts and images are served by the app. Bird drawings are in `web/public/birds/`, named after the scientific name; to add or replace one, only change the file and build again. `web/lib/bird-art.ts` picks a grey shape for the other species.

Search engines are asked not to index the site (`robots` in `web/app/layout.tsx`). Unknown species are shown as "Onbekend". Keep all data fetching in `web/lib/` so a later redesign only touches presentation.

## 12. Phases and acceptance criteria

The camera has only been running since 21 December 2026, so there is little test data. Accuracy is therefore tracked over time and does not block a phase.

### Phase 0: Blink spike

- `bootstrap_auth.py` and a manual workflow (`spike.yml`, since removed) that logs in, lists clips and downloads one recent clip without saving it anywhere or logging details.
- Needs the Supabase project with `blink_accounts` and `blink_auth_state`.
- `download_samples.py`, so clips can be collected locally from day one.

✅ Two separate runs on a GitHub-hosted runner, at least a day apart, list a clip from the last 24 hours without a new 2FA code. If Blink refuses logins from GitHub, reconsider hosting before building further.

### Phase 1: Setup

- Repo skeleton, `pyproject.toml`, Next.js app, `ci.yml`.
- Migrations with all tables, views and RLS.
- README with setup instructions for Supabase, R2, GitHub Secrets and Vercel.

✅ CI is green. Migrations run on an empty project. The anon key can't read `blink_accounts`, `blink_auth_state` or non-accepted clips.

### Phase 2: Ingest and bird detection

- `ClipSource`, `CloudClipSource`, account loop, watermark, queue, retries, time budget.
- Frames, YOLO, detections, thumbnails, audio removal, upload of accepted clips.
- `evaluate.py`: compares results with `testdata/labels.csv`, reports precision and recall for bird or no bird.

✅ A run processes real clips. A second run creates no duplicates. An interrupted run is continued by the next one. A broken clip doesn't stop the rest. Disabled accounts are skipped. Uploaded videos have no audio. The run time is noted in the README.

### Phase 3: Species

- WingCLIP with the species list, voting, embeddings, `species` table filled from the YAML.
- `reprocess.py`. Extend `evaluate.py` with species accuracy.

✅ Accepted clips get a plausible species or unknown, checked by eye on the clips available. `reprocess.py` works on stored clips.

### Phase 4: Web app

- Pages from section 11, deployed on Vercel.

✅ Clips play from R2, filters work, no login needed, UI is in Dutch.

### Phase 5: Hardening

- Retries on network errors, `daily.yml`, job summary.
- README: fixing Blink logins, updating `blinkpy`, adding an account, re-enabling schedules, resuming a paused Supabase project.

✅ A week of cron runs without manual work. Each daily check has been seen to fail when it should.

Phases 6 to 11 give the web app its new look and the pages that go with it. The design, the rules for building and the data each page needs are in [design/README.md](design/README.md).

### Phase 6: Look and existing pages

- Tokens, fonts, header and mobile bar.
- Restyle Visits, Visit and Status, and the loading, empty, error and not-found states. Group visits by day and show today's visits on the branch.

✅ Everything that worked before still works, including playback on an iPhone. The pages match the screens at 1280 and 390 px, work in between and look right with one garden. Only clips and images from R2 come from another domain.

### Phase 7: Species

- Album of all species and a page per species, with the placeholder drawings.

✅ All 41 species are listed and each has a page. Replacing a drawing means replacing one file.

### Phase 8: Two gardens

- Parked on 26 December 2026, until there is a second garden.
- Garden names, filter and labels, and the Gardens page. A garden is a Blink account.
- Split the charts on the Statistics page per garden; its views don't have the account yet.

✅ With one account the app looks as it did after phase 7. A second account appears with the right name and colour, with no code change other than the list of garden colours.

### Phase 9: Statistics

- Read-only views in Supabase and the Statistics page.

✅ The totals match the number of visits on `/`. Pages with little data still make sense.

### Phase 10: Review and corrections

- Page `/review` for clips without a species, with one shared code. See "Corrections" in section 7.

✅ A species chosen by a person shows everywhere and survives `reprocess.py`. Without the code, nothing can be changed.

### Phase 11: Drawings

- Own drawings for the species. Needs a decision first on how they are made, without AI services at runtime. Acceptance criteria follow from that decision.

### Evaluating over time

- Label local clips in `testdata/labels.csv` (`file, has_bird, species`) as they come in.
- Watch rejected clips in the Blink app now and then, while Blink still has them, to find missed birds.
- Run `evaluate.py` after threshold or model changes. Early numbers only give an indication; around 150 labelled clips they become useful. Then keep some clips apart that are not used for tuning.
- Compare WingCLIP with BioCLIP 2 once there are enough labels.

## 13. Backlog

Not part of the phases above. No fixed order.

- **Save rejected clips:** keep the video or a thumbnail of rejected clips for about 30 days, to find missed birds and tune thresholds. These may show people, so they need a separate private bucket with a lifecycle rule.
- **Person filter:** don't publish clips with a person in them. YOLO often calls a close-up bird a person, so this needs more than a simple check.
- **Clustering:** group similar or returning birds using the embeddings.
- **Local storage:** `LocalStorageClipSource` for a Sync Module 2 with USB stick, to work without a subscription.
- **Notifications:** send a message when a species is seen for the first time, or again after a long absence.
- **Season prior:** use the time of year to improve species scores.
- **Lighter runtime:** run the models through ONNX to avoid installing PyTorch.
- **Opening animation:** the hatching egg from `design/screens/Laden.html`, once per browser session. Left out of phase 6.
- **Retention:** remove old clips automatically when R2 fills up.

With the data already stored:

- **Activity heatmap:** hour of day against month, per species. Needs a few months of data.
- **Best shots:** a gallery of the sharpest or most confident crops.
- **Who visits together:** species that share a clip or follow each other.
- **Bird box on the video:** draw the detection box and species name while a clip plays.
- **More like this:** similar clips by embedding, also useful to spot wrong names.

- **Count similar frames once:** a bird that sits still gives many nearly equal crops, so one misreading can outvote the rest (clip 19). Changes how every clip is named.

With extra data or parts:

- **Weather:** link visits to temperature, rain and frost, from a free source.
- **Feeder log:** note refills and the type of food, to see what attracts which species.
- **Weekly mail or yearly recap:** highlights, new species and the busiest day.
- **Highlight video:** join the best clips of the week with ffmpeg.
- **Favourites:** let users mark clips. Like corrections, this needs a shared code or login, because the app is read-only.
- **Data export:** a CSV of sightings.

## 14. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| Blink refuses logins from GitHub runners | No ingest | Phase 0 showed that it works; the worker is portable |
| Blink changes its API | Ingest stops, possibly without an error | Pinned version, daily stale check, update steps in README |
| Auth state lost or expired | Manual 2FA login needed | Save directly after login, `needs_login` status, daily check |
| Unofficial API and Blink's terms | Account could be restricted | Slow polling, own accounts only |
| Subscription ends or pipeline is down too long | Clips lost | Daily check, know the Auto Delete setting |
| Birds missed by YOLO | Clip not saved | Check the Blink app now and then, tune, backlog item for rejected clips |
| Wrong species | Wrong label | Limited list, unknown below threshold, reprocess later |
| Schedule disabled or Supabase paused | Ingest stops | README steps; `/status` shows the last run |
| R2 above 10 GB | Small costs | Worker stops uploading at 8 GB, daily warning at 7 GB, budget alert at Cloudflare |
