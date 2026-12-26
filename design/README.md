# Ornicam design handoff

The visual design for the web app, and how to build it on top of the existing code. Read this before starting a design phase.

- [What is here](#what-is-here)
- [Rules for building](#rules-for-building)
- [Look](#look)
- [Shared parts](#shared-parts)
- [Pages](#pages)
- [Data](#data)
- [Phases](#phases)
- [Open decisions](#open-decisions)

## What is here

| Path | Contents |
|---|---|
| `screens/*.html` | The mock-ups. Open them in a browser; links and buttons work. `M-` files are the mobile versions (390 px). |
| `screenshots/*.webp` | The same screens as images. The loader has three moments. |
| `tokens.css` | Colours, fonts, corner shapes and the base styles of cards and buttons. |
| `assets/birds/`, `assets/silhouettes/` | Placeholder drawings of the 14 birds in the mock-ups, and grey shapes for the rest. |
| `assets/species-art.json` | Which image belongs to which species, by `name_nl`. All 41 species are covered. |
| `assets/clips/` | Painted stand-ins for camera thumbnails. Only for the mock-ups. |
| `assets/textures/` | Paper, header landscape, branch, nest, colour washes behind the birds, loader background. |
| `assets/icons/` | Logo, birdhouses, eggs, feather and navigation icons as SVG. |
| `assets/fonts/` | Londrina Solid, Alegreya Sans and Alegreya, with their licences (OFL). |

## Rules for building

- **The screens show the look, not the code.** Their markup has inline styles and a small preview script (`screens/preview.js`). Rebuild them as React components with normal CSS. Don't copy the markup.
- **All data in the screens is invented.** They show 28 February 2027 with two gardens and 438 visits, so the pages have something in them. Never hard-code a number, date or sentence with a number from a mock-up.
- **Keep what works.** Restyle the existing pages; keep the URLs, `web/lib/data.ts` as the only place that fetches data, and the player logic in `visit-player.tsx`, including its workaround for iOS.
- **One responsive page per route.** The desktop and mobile files are two widths of the same page, not two versions. Below about 900 px the navigation moves to a bar at the bottom.
- **Light theme only.** Replace `color-scheme: light dark` with `light`.
- **No new services.** Fonts and images are served by the app itself: `next/font/local` for the fonts, `web/public/` for the images. The rule against AI services at runtime still holds.
- **The repo is public.** Never replace a placeholder in the repo with camera footage. Real thumbnails come from R2, as they do now.
- UI text stays Dutch. Take it from the screens.

## Look

Cosy and hand-made, like a nature board game: watercolour landscapes, paper, thick card edges. Not sleek or minimal.

**Colour.** See `tokens.css`. The two gardens each have a fixed colour that never changes with a filter: moss green for the first, blue for the second. Always pair it with the birdhouse icon or the name, never colour alone. Garden names are written in ink instead of their colour when they sit on the header landscape.

**Type**

| Use | Font | Size desktop / mobile |
|---|---|---|
| Page title | Londrina Solid 400 | 58 / 40 px |
| Section title | Londrina Solid 400 | 34 / 28 px |
| Card title | Londrina Solid 400 | 26 / 23 px |
| Text | Alegreya Sans 400, 500 for intros | 17 px, intros 20 / 18 px |
| Labels, buttons, times | Alegreya Sans 700 or 800 | 15 to 18 px |
| Scientific names | Alegreya 500 italic | same as the text around it |

Use lining figures (`font-variant-numeric: lining-nums`), and tabular ones in tables. Nothing below 14 px.

**Texture.** The page has the paper tile as background. Behind the header lies the misty landscape (`band-d.webp`, `band-m.webp`), which fades into the paper. It is 420 to 640 px high on desktop and 340 to 560 px on mobile, depending on what stands on it.

**Species names** are lowercase in the database. Capitalise the first letter when a name is a title or a list item, and leave it lowercase inside a sentence.

## Shared parts

| Part | Notes |
|---|---|
| Header | Logo, Bezoeken, Soorten, Tuinen, Statistieken, Schuurtje. The current page is underlined with a twig. On mobile only the logo stays on top; the items move to the bottom bar, where Statistieken is called "Cijfers". |
| Schuurtje | Groups the pages behind the scenes: Nakijken, Tekeningen, Status. The badge counts the doubtful clips; hide it at 0. |
| Card, button, field, tabs | At least 44 px high, with the thicker bottom edge. |
| Garden label | Birdhouse icon plus name. The first garden has a pointed roof, the second a rounded one. |
| Eggs | One egg is one clip. Show at most 6 eggs, and always the number too ("9 clips"). |
| Bird picture | Drawing if there is one, otherwise the grey silhouette. On cards it sits on one of the three colour washes. |
| Stamp | Ochre, dashed edge, slightly turned. For a species seen for the first time. |

Every interactive part needs a visible focus style. Images that only decorate get an empty `alt`.

## Pages

| Screen | Route | Status |
|---|---|---|
| `Laden` | start of the app | new |
| `Main`, `M-Bezoeken` | `/` | exists, restyle and extend |
| `Bezoek` | `/clips/[id]` | exists, restyle |
| `Soorten` | `/species` | exists, becomes the album |
| `Soort` | `/species/[id]` | new |
| `Tuinen` | `/gardens` | new |
| `Statistieken` | `/statistics` | new |
| `Nakijken` | `/review` | new |
| `Tekeningen` | `/drawings` | new, see open decisions |
| `Status` | `/status` | exists, restyle |
| `Meldingen` | `loading.tsx`, `error.tsx`, `not-found.tsx`, empty list | exists, restyle |

### Loader (`Laden`)

Three eggs lie in a nest. The middle one wobbles and cracks, a robin pops up with the shell on its head, the letters of the logo hop in and a feather drifts down. The mock-up repeats the animation every 7 seconds; the app plays it once.

- Show it as an overlay on the first page load of a browser session, not on every navigation.
- It must never slow the app down: the page loads behind it, and it closes after about 3 seconds at most. "Overslaan" closes it at once.
- With `prefers-reduced-motion` there is no animation and no waiting.
- For loading between pages, use the three hopping eggs from `Meldingen`.

### Visits (`/`)

- **Today on the branch.** One branch per garden. Each bird is a visit, placed by time, with sunrise and sunset as dashed lines. A bird links to its visit. Unknown visits show a grey bird.
- The mock-up runs from 7 to 18 h because it shows February. Let the axis follow the day: start before the first bird or sunrise, whichever is earlier, and end after sunset.
- Birds may not cover each other. When visits are too close together, group them and show the number.
- On mobile the birds are spaced evenly, without a time axis: at most 6, then "+3".
- The sentence under the title names the number of visits and species, the first bird and how it compares with sunrise. It also has to work before sunrise, after sunrise and with 0 or 1 visits. No visits today: show the last day that had some, and say so.
- **Filters.** Garden, species and date. Keep them in the URL, as now. The garden replaces the camera filter. Selecting a value applies it directly; the form must keep working without JavaScript.
- **List.** Grouped by day, newest first. The newest visit is a wide card on desktop and a full card on mobile. The other mobile cards are compact.
- Keep 24 visits per page. "Oudere bezoeken tonen" goes to the next page, and later pages also get a link back to newer ones.
- With one garden, hide the garden switch, the garden labels and the second branch.

### Visit (`/clips/[id]`)

- Keep the native video controls and the current behaviour: controls hide while playing, a click, tap or space pauses, the next clip starts by itself. The control bar in the mock-up is a drawing of those controls. The egg-shaped play button is the only start button on the poster: the native controls appear after the start, because Safari on iOS draws a big play button of its own.
- The strip of thumbnails, the top 3 and the detections follow the current clip.
- "Is dit een andere vogel?" belongs to phase 10. Leave it out until then.

### Album (`/species`)

- All 41 species: seen ones as cards, the rest as grey silhouettes with a dashed edge. 41 eggs at the top, coloured in for every species seen.
- Filters: all, seen or not yet seen, garden, and sorting by most seen, last seen or name.
- A species first seen today gets the stamp and the wide card. Otherwise the first card is a normal one.

### Species page (`/species/[id]`)

Drawing, names, first and last sighting, visits and clips, split per garden, best photos, visits per hour and all visits. The best photos are the crops (`best_crop_key`) with the highest species confidence, at most one per visit. A species not seen yet has a page too, with the silhouette and "Nog niet gezien".

### Gardens (`/gardens`)

Both gardens side by side, then "Wie komt waar?": species seen in one garden only, or in both. Compare visits per day since each garden started, not totals, because the gardens started at different times. With one garden, hide the page from the navigation.

### Statistics (`/statistics`)

Visits per hour, visits per week, first bird against sunrise, last bird against sunset, and visits per species. Plain HTML and CSS or SVG is enough; no chart library needed. Keep the "Toon als tabel" under each chart.

### Review (`/review`)

Built on 26 December 2026, simpler than the screen: only clips without a species, no "Niet te zien", and a link on the status page instead of tabs and a badge.

### Status and messages

Status shows the same facts as now, per garden. The title is "Alles vliegt" only when every account is logged in and the last run succeeded; otherwise it says what is wrong. The yellow banner from `Meldingen` appears on `/` when a garden needs a new Blink login.

## Data

Checked against the code on 22 December 2026.

**A garden is a Blink account.** `clips.account_id` and `cameras.account_id` are already public. The second garden needs no code in the worker, only an entry in `BLINK_ACCOUNTS` and a login (see the main README).

- **Names:** `blink_accounts.display_name` exists and is public through `account_status`, but nothing fills it. Set it by hand in Supabase. The names in the mock-ups are placeholders.
- **Start date:** use the first clip of the account.
- **Colour, icon and order:** a small list in the web app by account id is enough.

**What each page needs**

| Need | Source |
|---|---|
| Garden filter on visits | The `visits` view has `camera_id` but no `account_id`. Add it to the view, or filter on the cameras of that account. |
| Visits of today | The `visits` view with a date filter, as `getVisits` does now. |
| Sunrise and sunset | Calculated in `web/lib/` from the date and the location. No API. Use a rounded location or the nearest town, because the repo is public. |
| Album | The `species` table. The worker fills it with the whole list of 41, so left join the sightings. `getSpecies` now drops species without clips. |
| Counts per species, garden, hour and week | New read-only views in Supabase that count visits, with `security_invoker = true` like `visits`. Don't count in the browser or fetch all rows: Supabase returns at most 1000 rows per request. |
| Best photos | `clips.best_crop_key`, already readable. |
| Doubtful clips | `clips.species_id is null`, or a small difference between the first two scores in `species_top3`. Start with less than 0.15 and tune it. |

Hours, days and weeks are in Europe/Brussels. Weeks start on Monday.

The web app uses `cacheComponents` and `partialPrefetching`. Read the guides in `node_modules/next/dist/docs/` first, as `web/AGENTS.md` asks.

## Phases

These follow phase 5 of `DEVELOPMENT_PLAN.md`. Build one phase, then stop so it can be checked.

### Phase 6: Look and existing pages

Tokens, fonts, header and mobile bar. Restyle Visits, Visit and Status, and the loading, empty, error and not-found states. Day grouping, the branch, and the loader. Show only navigation items that work.

✅ Everything that worked before still works, including playback on an iPhone. The pages match the screens at 1280 and 390 px and work in between. The app looks right with one garden. Nothing is loaded from another domain, except clips and images from R2.

### Phase 7: Species

Album and species page, with the placeholder drawings as files in `web/public/birds/`. The file name comes from the scientific name, for example `erithacus-rubecula.webp`. A species without a file shows its silhouette.

✅ All 41 species are listed and each has a page. Replacing a drawing means replacing one file.

### Phase 8: Two gardens

Garden names, the garden filter, labels and the Gardens page.

✅ With one account the app looks as it did after phase 7. With a second account its visits appear with the right name and colour, without a code change other than the list of garden colours.

### Phase 9: Statistics

The views in Supabase and the Statistics page.

✅ The totals match the number of visits on `/`. Pages with little data still make sense.

### Phase 10: Review and corrections

Done. What was decided is in [PROGRESS.md](../PROGRESS.md#decisions).

✅ A corrected species shows everywhere and survives `reprocess.py`. Without the code, nothing can be changed.

### Phase 11: Drawings

Needs a decision first, see below.

## Open decisions

Ask the owner before building phase 11. The first point was decided on 26 December 2026, see [PROGRESS.md](../PROGRESS.md#decisions).

1. **Corrections.** The app is read-only and has no login. The design uses one shared code ("tuincode") that a visitor enters once per device.
   - The secret Supabase key must not go to Vercel. A database function that checks a hashed code and writes only the correction avoids that.
   - Store corrections in their own table and keep the model's answer, so accuracy can be measured.
   - `reprocess.py` replaces `clips.species_id` and `clip_species`, so it would undo a correction that is stored there. The `visits` view also groups by `clips.species_id`.
   - The code can be guessed by trying, so limit the number of attempts.
2. **Drawings.** The design shows three sketches for a new species, from which the owner picks one. The app may not call an AI service, so the sketches have to be made outside it.
   - Suggested: a local script that makes sketches, after which the chosen file goes into `web/public/birds/`. The page `/drawings` is then not needed.
   - Which image service or model to use is not decided. Always ask before using an external or paid service.
   - The style text on the Drawings screen is a first version for the prompt.
