# NPO Radio 2 Top 2000 Quiz (2026)

A mobile-friendly, real-time trivia web app for family and friends across time zones during the **NPO Radio 2 Top 2000** broadcast (December 25–31, 2026). Styled in an Art Nouveau theme and hosted on Cloudflare Workers with D1 and Workers AI.

## Features

- **Live Radio Sync with Schedule Fallback**: Matches the currently playing track from NPO Radio 2's live feed (`NPO_LIVE_FEED_URL`, default `https://www.nporadio2.nl/api/tracks`) with D1 caching (`live_cache`, 15s TTL, sticky cache, monotonic rank guard) and automatically falls back to the enriched 2026 broadcast schedule (hourly fallback estimates span `:06:30`–`:56:00`, with the Dec 31 finale running to midnight).
- **Lenient Bilingual Answer Grading**:
  - **Stage 1 — Deterministic matcher** (`src/worker/services/grader.ts`): text normalization, parenthetical/slash/quoted/numeric variants, Damerau-Levenshtein fuzzy matching (≥ 0.80 with `ph`/`f` phonetic folding), and significant partial-token matching against both English and Dutch answers.
  - **Stage 2 — AI judge fallback** (`src/worker/services/ai-judge.ts`): Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) evaluates paraphrases, synonyms, abbreviations, and cross-language answers.
- **Scoring & Speed Bonus**: Easy = **1 pt**, Medium = **2 pts**, Hard = **3 pts**. Answering a live question correctly within **15 seconds** of first viewing it earns a **2× speed bonus**. On the **Final Day** (December 31, 00:00–00:00 CET in the Netherlands), initial points are doubled (**2 / 4 / 6 pts**), and the **2× speed bonus** doubles that to **4 / 8 / 12 pts**. Submissions stay open while the song plays plus a **15-second grace period**.
- **Leaderboard & Player Sessions**: Live leaderboard ranked by total points, correct count, and tie-breakers (last correct timestamp, then account creation time). Browser `localStorage` session persistence, editable display names (changes recorded in `player_name_history`), and session recovery via `?restore=<playerId>`.
- **Bilingual UI (EN / NL)**: Switch between English and Dutch for UI copy as well as trivia questions and answers.
- **Preview / Demo Mode & Time Simulation**: Test any song (`/preview` or `?demo=1&rank=2000`) with isolated demo scores, or simulate any broadcast timestamp (`?at=<epoch-or-ISO>`). Once the broadcast starts, the Preview Mode UI buttons are hidden and Preview Mode is only accessible via URL.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite (`@cloudflare/vite-plugin`), custom Art Nouveau CSS
- **Backend**: Cloudflare Workers, Hono, Cloudflare D1 (`top2000-quiz-db-v2`), Cloudflare Workers AI
- **Testing**: Vitest (`@cloudflare/vitest-plugin`)

## Project Structure

```text
.
├── src/
│   ├── client/          # React SPA, Art Nouveau components, i18n, session utilities
│   ├── worker/          # Hono API routes and services (live feed, grader, AI judge, translations)
│   └── shared/          # Shared types, constants, schedule builder, text normalization, guards
├── migrations/          # D1 SQL schema migrations
├── scripts/             # Seed SQL generator and song duration enrichment script
├── db/                  # Generated D1 seed files (seed.sql, seed-translations.sql)
├── data/                # Enriched song duration checkpoint (song-durations.json)
├── docs/                # Source schedule data, project notes, and agent docs
└── test/                # Vitest unit and integration tests
```

## Getting Started (Local Development)

### Prerequisites

- Node.js (with `--experimental-strip-types` support for seed/enrichment scripts)
- Wrangler (installed via dev dependencies)

### Setup & Run

```bash
npm install
npm run db:migrate:local
npm run db:seed:local
npm run db:seed:translations:local
npm run dev
```

## Useful Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the local Vite + Cloudflare Workers dev server |
| `npm run build` | Build the client and Worker bundles |
| `npm test` | Run the Vitest test suite |
| `npm run typecheck` | Type-check both Worker and client TypeScript configs |
| `npm run seed:generate` | Regenerate `db/seed.sql` and `db/seed-translations.sql` from CSV + duration data |
| `npm run durations:enrich` | Enrich `data/song-durations.json` using Deezer/iTunes track durations |
| `npm run db:migrate:local` | Apply D1 migrations to the local `top2000-quiz-db-v2` database |
| `npm run db:seed:local` | Load `db/seed.sql` into the local D1 database |
| `npm run db:seed:translations:local` | Load `db/seed-translations.sql` into the local D1 database |

## API Endpoints

- `GET /api/current` — Current song, broadcast status, upcoming track, and player attempt (`?playerId=`, `?lang=en|nl`, `?demo=1&rank=1..2000`, `?at=<timestamp>`)
- `POST /api/answers` — Submit and grade a trivia answer (`playerId`, `songRank`, `answer`, optional `isDemo`, `lang`)
- `POST /api/players` — Create a new player session
- `GET /api/players/:id` — Fetch an existing player profile
- `PATCH /api/players/:id` — Update a player's display name (logs changes in `player_name_history`)
- `GET /api/leaderboard` — Fetch ranked player standings (`?demo=1` for preview scores)
- `GET /api/wrapup` — Celebratory post-broadcast wrap-up data (returns `403` before broadcast end unless authorized via `X-Wrapup-Preview-Token` matching the `WRAPUP_PREVIEW_TOKEN` secret; supports `?demo=1` and `?mock=1` when authorized)

## URL Parameters

- `/preview` (or `?demo=1` / `?preview=1`) — Open Preview mode directly (isolated from the live leaderboard). Supports optional `&rank=<1-2000>` and `&finalDay=1`. The **Preview Mode** UI buttons are only shown before the broadcast starts; once live, use this URL to enter Preview mode.
- `/preview?finalDay=1` or `?demo=1&finalDay=1` — Open Preview mode with the Final Day double points UI and 2× demo scoring enabled (also toggleable via the **Final Day 2×** button in the Preview bar).
- `?at=<unix-sec-or-ISO-date>` — Override broadcast time for schedule testing (e.g. `?at=2026-12-31T17:00:00Z` — 18:00 CET — to preview the live Final Day UI with midnight CET countdown).
- `?restore=<playerId>` — Restore an existing player session on another device or browser.
- `?wrapupPreview=<token>` — Privately preview the post-broadcast Quiz Wrap-Up slideshow before the broadcast ends (validated server-side against the `WRAPUP_PREVIEW_TOKEN` Worker secret; stripped from the URL on load).

## Deployment (Cloudflare Workers + D1)

Apply remote migrations, seed the database, build, and deploy:

```bash
npx wrangler d1 migrations apply top2000-quiz-db-v2 --remote
npx wrangler d1 execute top2000-quiz-db-v2 --remote --file=db/seed.sql
npx wrangler d1 execute top2000-quiz-db-v2 --remote --file=db/seed-translations.sql
npm run build && npx wrangler deploy
```
