# Tennis tournament app (`match-point`)

Read `DESIGN.md` before writing code. It holds the settled product requirements, architectural decisions and the 7-step build plan.

## What this is
- `prototype/` is the working reference app in plain HTML and JavaScript (`index.html` and `matchmaking.js`) for behaviour, pure logic and visual design.
- `supabase/migrations/0001_init.sql` is the hardened Postgres schema: multi-club + standalone tournaments, RLS, atomic match/round RPCs, offline checkout lock, `match_edits` audit trigger and sanitized Realtime Broadcast.
- `supabase/migrations/0003_players_in_several_clubs.sql` lets one person be in several clubs: a card (`players` row) per club, linked by `person_id`. Never show one club's names to the organizers of another.
- `supabase/migrations/0004_score_from_the_public_link.sql` lets anyone with the public link score, without a PIN. They are not members: they only read `get_public_tournament`, and one device holds a match until 45 seconds after it was last heard of.
- `/` presents Tennis Buddy, the whole repo, with Match Point as one of its tools. When a service in another folder becomes usable or changes, update `TOOLS` in `src/components/landing.tsx`.
- `tests/` contains legacy prototype check scripts for reference only.
- **The job:** build the production app inside `match-point/` using Next.js, TypeScript, Dexie, Serwist and Supabase, one build step at a time. It is deployed on Vercel (root directory `match-point`). The `Dockerfile`, root `docker-compose.yml` entry and `make up`, `make logs` and `make down` are for running it locally.

## Rules
- **Do not create automated tests (no Vitest, no Playwright test suites) for now.** Verify each step against the manual checklist in `DESIGN.md`.
- The screen never waits for the network. Keep `/(app)` as a single preloaded client app shell backed by Dexie (`serverStore` + causal `outbox`), and never gate `/(app)` behind server-side auth redirect middleware so Flight Mode reloads always work.
- Port the pure functions between `/*ENGINE*/`, `/*NAMES*/`, `/*TOURNEY*/` and `/*SYNC*/` in `prototype/index.html`, plus `prototype/matchmaking.js`, into `src/domain/` and `src/data/sync.ts` without rewriting the engine or match-maker from scratch.
- Store the point log and calculate live scores (`matches.format` is snapshotted server-side by `start_match`). Never store only the score.
- Standardize all byes (singles and doubles) to 1 player per bye row.
- Keep match-making behind `buildInput`, `validate` and `run`, so an LLM strategy can be plugged in later.
- No animations on the scoring screen. Do not add elements to the scoring halves without asking.
- Plain words in the interface. Follow the nickname-first / conflict-fallback naming rules in `DESIGN.md`; never expose full last names, levels or ratings on `/t/<slug>`.
- Do not reopen anything listed under Decisions in `DESIGN.md` without asking the owner.
