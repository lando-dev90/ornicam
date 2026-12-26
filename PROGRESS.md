# Progress

Where the project stands and what to know before continuing. What the project does is listed in the [README](README.md#what-it-does). Scope and phases are in [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md), setup and commands in [README.md](README.md). Update this file at the end of each phase.

Last updated: 26 December 2026.

## Status

| Phase | Status |
|---|---|
| 0. Blink spike | Works on GitHub Actions. Open: confirm at least a day later (after 23 December 2026, 14:30) that runs still work without a new 2FA code. The scheduled ingest runs prove this too. |
| 1. Setup | Done |
| 2. Ingest and bird detection | Done, runs every hour from 4:00 to 21:00 (see "Schedule" in the README) |
| 3. Species | Done, runs on GitHub Actions. Open: the owner checks the species |
| 4. Web app | Done, live at https://ornicam.vercel.app |
| 5. Hardening | Built: retries, daily check and README steps. Open: a week of scheduled runs without manual work (until about 29 December 2026) |
| 6. Look and existing pages | Done and live. Open: the owner checks playback on an iPhone after the change of the play button |
| 7. Species | Done and live |
| 8 to 11 | Not started. See the plan; 10 and 11 need a decision first |

Phases 0 to 5 are built and live. What is left there is waiting for proof over time, and work for the owner.

Not proven yet, as of 23 December 2026:

- **The hourly job has not run by itself with the token yet.** Started by hand from Supabase, both workflows ran and were green.
- **Species accuracy is not measured,** because the labels are not filled in.

## Next steps

For the new look: start phase 8. For the earlier phases:

1. Close phase 0: check that ingest runs from 23 December or later succeeded (`gh run list --workflow ingest.yml`). Then remove `spike.yml` and `spike.py`, and their section in the README.
2. Check that the ingest runs every hour (`gh run list --workflow ingest.yml`).
3. The owner fills in the `species` column in `worker/testdata/labels.csv`, with Dutch names such as `roodborst` and `koolmees`. Then `evaluate.py` can report species accuracy.
4. Close phase 5: after a week, check that the runs of `ingest.yml` and `daily.yml` that Supabase started happened and were green. The backlog in the plan has ideas for later.

To do by the owner:

- Check that GitHub sent a mail about the failed "Daily check" of 22 December, which was a test. The warnings depend on those mails.
- Create a $1 budget alert at Cloudflare (see the README).

## What exists

- **Supabase:** project `ornicam`, ref `hbbazmvnnonvuqjlksqs`, Frankfurt, free plan. All six migrations are applied. Two `pg_cron` jobs start the workflows. The `visits` view bundles clips; it and the `species_*` views are computed on the fly, so reprocessing needs no extra step. Other projects in the same organisation are unrelated; don't touch them.
- **R2:** bucket `ornicam`, public through `r2.dev`. The token only reaches this bucket.
- **GitHub:** all secrets are set, including the five for R2. The local `.env` has the same values, and `web/.env.local` has the publishable key.
- **Vercel:** project `ornicam` in the personal team, deploys on every push to `main`. The three web variables are set. Preview deployments need a Vercel login, the production site doesn't.
- **Workflows:** `ingest.yml`, `daily.yml`, `ci.yml`, and `spike.yml` until phase 0 is closed.
- **Stored now:** 23 clips with a bird, on 23 December 2026. The first new birds on GitHub Actions, 6 clips, came in that day.
- **First real run:** 27 clips, 17 accepted, 10 rejected, about 8 MB stored. A second run added no duplicates.

## Findings

- **GitHub schedules:** GitHub skipped most scheduled runs: 2 of about 10 ran in the first 19 hours. It sends no mail for a run that never starts.
- **Blink login:** the worker only refreshes tokens and never uses the password. Each refresh replaces the saved token, so don't run local Blink scripts while a workflow is running.
- **Blink outages:** network problems are retried and don't count as a failed login. A refused refresh does count; `blinkpy` doesn't tell a refusal from a server error at Blink.
- **Blink API:** listing works through the v4 endpoint of `blinkpy` 0.26.0. Older versions silently return no new clips. Auto Delete is set to 30 days.
- **Clips:** mostly 5 seconds, 720p or 1080p. Birds sit very close to the camera, low in the frame, and are often cut off. Many clips are from dusk and dawn.
- **Detection:** `yolo26s` at 640 px found 17 of 19 birds, with 0 false alarms on 8 clips without birds. Nano found 16. An input of 1280 px was much worse.
- **Missed birds:** `20261221-155600` (robin, too close and cut off) and `20261222-085023` (great tit, in view for under a second).
- **Frames per clip:** 40 instead of 20 since 26 December 2026. YOLO misses most frames of a close-up bird, so 20 frames sometimes left too few crops to name it. On the 27 best-quality clips, one unknown clip became a great tit and no other name changed. There are still no false alarms on the 8 clips without birds. With 75 frames, a dark clip of what is probably a robin (clip 523) was named wood pigeon.
- **Person filter:** YOLO often labels a close-up bird as a person, so rejecting clips with a "person" would drop real birds.
- **Species seen so far:** 13 stored clips with a robin and 4 with a great tit. The main species matches what the crops show for all 17, judged by eye and not yet by the owner.
- **Known species mistake:** `20261222-081916` also listed a blue tit, from 2 of its 9 crops. It only shows a great tit. Since then a second species must share a frame with the main one. The stored clips were reprocessed on 22 December 2026.
- **Safari on iOS** sends the click of the tap that starts a video after the video has started. The player ignores that click, otherwise the video pauses at once. The owner confirmed playback on an iPhone.
- **Without JavaScript** Next.js keeps streamed content hidden. A `<noscript>` style in `layout.tsx` shows it, so the filter form works. It depends on the `S:` ids that React gives those parts, so check it after a Next.js upgrade.
- **Purple light at dusk and dawn** makes robins look like tropical birds. That causes unknown crops and names under "Not on our list", but no clip lost its species.
- **Camera quality:** the owner set the camera to its best quality on 22 December 2026. Clips from 08:05 UTC that day are 1080p at about 1.8 Mbit/s; before that 720p at 0.1 to 0.3 Mbit/s.
- **Preprocessing:** crops are padded to a square since 23 December 2026, because WingCLIP only looks at the centre square. On 10 best-quality clips padding gets 99 of 100 crops right instead of 79, and all 10 clips instead of 9. On the 13 older clips it gets 133 of 146 crops right instead of 127, but clip 19 turns from robin into chaffinch.
- **Don't reprocess clips from before 22 December 2026, 08:00 UTC:** they keep their names from before padding. Use `reprocess.py --since 2026-12-22T08:00`.
- **Outside the list:** with the true species removed from the list, a margin of 0.05 catches 147 of 177 crops. It wrongly rejects 13 of 177 when the species is on the list.

## Decisions

- Accepted clips are public, although the camera also films a neighbouring house and the garden. The owner accepts this for now and keeps an eye on it.
- Rejected clips are not saved, only their score (backlog).
- Clips are bundled into visits by species and time. The app can't tell two birds of the same species apart.
- No opening animation for now (backlog). The stamp for a new species goes on the visit with the first clip where it was the main species.
- Search engines are asked not to index the web app.
- Accuracy is tracked over time and doesn't block a phase, because there is little test data.
- The worker stops uploading at 8 GB, because Cloudflare has no spending limit for R2.
- The Supabase security advisor reports two "Security Definer View" errors. Those are intentional.
