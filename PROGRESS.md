# Progress

Where the project stands and what to know before continuing. Scope and phases are in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md), setup and commands in [README.md](README.md). Update this file at the end of each phase.

Last updated: 22 December 2026.

## Status

| Phase | Status |
|---|---|
| 0. Blink spike | Works on GitHub Actions. Open: confirm at least a day later (after 23 December 2026, 14:30) that runs still work without a new 2FA code. The scheduled ingest runs prove this too. |
| 1. Setup | Done |
| 2. Ingest and bird detection | Done, runs every 2 hours |
| 3. Species | **Next**, not started |
| 4. Web app | Only a Dutch placeholder page, not deployed |
| 5. Hardening | Not started, so `daily.yml` and `health.py` don't exist yet |

## Next steps

1. Close phase 0: check that ingest runs from 23 December or later succeeded (`gh run list --workflow ingest.yml`). Then remove `spike.yml` and `spike.py`, and their section in the README.
2. Phase 3, see the plan. The 17 clips already stored need species too, through `reprocess.py`.
3. Check the results against `worker/testdata/labels.csv`. The owner has filled in the Dutch species names for all 19 bird clips. New clips from `download_samples.py` still need labels.

To do by the owner: create a $1 budget alert at Cloudflare (see the README).

## What exists

- **Supabase:** project `ornicam`, ref `hbbazmvnnonvuqjlksqs`, Frankfurt, free plan. Both migrations are applied. Other projects in the same organisation are unrelated; don't touch them.
- **R2:** bucket `ornicam`, public through `r2.dev`. The token only reaches this bucket.
- **GitHub:** all secrets are set, including the five for R2. The local `.env` has the same values, and `web/.env.local` has the publishable key.
- **First real run:** 27 clips, 17 accepted, 10 rejected, about 8 MB stored. A second run added no duplicates.

## Findings

- **Blink login:** the worker only refreshes tokens and never uses the password. Each refresh replaces the saved token, so don't run local Blink scripts while a workflow is running.
- **Blink API:** listing works through the v4 endpoint of `blinkpy` 0.26.0. Older versions silently return no new clips. Auto Delete is set to 30 days.
- **Clips:** mostly 5 seconds, 720p or 1080p. Birds sit very close to the camera, low in the frame, and are often cut off. Many clips are from dusk and dawn.
- **Detection:** `yolo26s` at 640 px found 17 of 19 birds, with 0 false alarms on 8 clips without birds. Nano found 16. An input of 1280 px was much worse.
- **Missed birds:** `20261221-155600` (robin, too close and cut off) and `20261222-085023` (great tit, in view for under a second).
- **Person filter:** YOLO often labels a close-up bird as a person, so rejecting clips with a "person" would drop real birds.
- **Species seen so far:** robin and great tit, judged by eye from a few frames.

## Decisions

- Accepted clips are public, although the camera also films a neighbouring house and the garden. The owner accepts this for now and keeps an eye on it.
- Rejected clips are not saved, only their score (backlog).
- Accuracy is tracked over time and doesn't block a phase, because there is little test data.
- The worker stops uploading at 8 GB, because Cloudflare has no spending limit for R2.
- The Supabase security advisor reports two "Security Definer View" errors. Those are intentional.
