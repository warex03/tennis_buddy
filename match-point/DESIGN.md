# Tennis tournament app: design and handoff

Dec 20, 2026 · @Arvin Dino

## Start here

A working prototype already proves out live scoring, match-making, ratings, offline mode and multi-device play. The job now is to rebuild it as a production offline-first web app inside `match-point/`, backed by Supabase and deployed on Vercel. A Docker image, run from the repo root `docker-compose.yml` and `Makefile`, stays available for local use.

| What | Where | Treat it as |
| --- | --- | --- |
| Working prototype | `prototype/index.html` and `prototype/matchmaking.js` | Reference for behaviour, pure logic and look |
| Database migrations | `supabase/migrations/` | Source-of-truth schema, RLS policies, RPCs and Broadcast triggers: `0001_init.sql`, then `0002` (grants, members by email), `0003` (players in several clubs), `0004` (scoring from the public link) and `0005` (workouts) |
| This document | `DESIGN.md` | Authoritative requirements, settled decisions and build plan |
| Legacy prototype checks | `tests/` | Prototype reference scripts only — **do not create new automated test suites for now** |

**Rules for whoever builds it**

1. Port the pure logic from `prototype/index.html` (`/*ENGINE*/`, `/*NAMES*/`, `/*TOURNEY*/`, `/*SYNC*/`) and `prototype/matchmaking.js` into `src/domain/` and `src/data/sync.ts`. Do not rewrite the scoring engine or match-maker from scratch.
2. **Do not create automated tests (no Vitest, no Playwright test suites) for now.** Verify each build step manually using its checklist.
3. Where this document and the prototype disagree (such as multi-club/multi-tournament navigation, scoring from the public link, or `match_edits`), follow this document.
4. Never make the scorer wait for the network. Every tap and every screen change happens locally first inside a single client app shell.
5. Settled choices are under Decisions. Do not reopen them without asking the owner.

**Words used here**

| Word | Meaning |
| --- | --- |
| Club | Optional workspace owning a shared player pool, member roles and tournaments. Standalone tournaments without a club are also supported |
| Card | A player as one club knows them: name, nickname, level, removed or not. Someone who plays in several clubs has a card in each, linked by `person_id` |
| Side | One player in singles, two in doubles. Side 0 is blue, side 1 is yellow |
| Super admin | Club creator/owner, or standalone tournament creator. Owns member roles and Offline Mode checkout |
| Admin | Can manage tournaments, players, pairings, line-ups and result edits |
| Scorer | Anyone allowed to start, score and end matches (including walkovers): members, and everyone who has the public link while it is on |
| Being scored | The device that holds a match was heard of in the last 45 seconds. After that, anyone who can score may carry on |
| Point log | The list of who won each point (`"0110..."`). Live and finished played scores are calculated from it |
| Sudden death | At a chosen deuce, the next point wins the game |
| Bye | A 1-player round entry with no opponent. Created as already finished and counts as a win |

## Product behaviour

The app runs tennis tournaments across multiple clubs—as well as standalone tournaments without a club—where several active tournaments and several matches per tournament can be scored at once on different phones and tablets. Matches are court agnostic: the app never assigns courts.

```mermaid
stateDiagram-v2
  [*] --> ToPlay
  ToPlay --> Ongoing: pick server (start_match)
  ToPlay --> Finished: scorer/admin walkover, or admin enters result
  Ongoing --> ToPlay: undo at 0-0 (release_match)
  Ongoing --> Finished: last point (save_score), or ended early (end_match)
  Finished --> Ongoing: immediate undo on end card, or admin reopen (reopen_match)
  Finished --> ToPlay: admin reset
```

A bye is always 1 player per row (in both singles and doubles) and is created as already finished.

### Clubs, sign-in and tournament switcher

- **Admins** sign in with Google. Once signed in, an organizer can create or open a **Club**, or create a **Standalone tournament** without a club.
- **Multiple active tournaments** can run side-by-side (within a club or standalone). A header switcher / home list shows active tournaments first and archived (`finished_at` set) tournaments underneath.
- **Anyone with the public link** (`/t/<slug>`, also as a QR code) can follow the scores and score matches while `is_public` is on. There is no PIN and no account. Watching needs no sign-in at all; the first tap on a match signs the device in anonymously, so the server can tell which device holds it.
- People who come in through the link are not members. They get what the public page shows, so no last names, levels or ratings, and they can't edit finished results or change the setup.
- With the public link off, only members can see and score. Turning it off also removes the tournament from devices that came in through the link.
- `/` is the page about **Tennis Buddy** as a whole, with Match Point as one of its tools. The installed app is still called Match Point and opens at `/tournaments`.

### Tournament page

- One list per tournament, no tabs or sections. Order: ongoing, to play, finished, then byes.
- Each row holds names, score, a status pill and, for an admin, an ✏️ button. One line where possible; doubles partners may stack on phones.
- Tapping a row opens scoring (if ready, or ongoing on this device), or the match page when it is finished or being scored elsewhere.
- Rows whose players are still on court in **this tournament** are greyed out. Tapping one says who is still playing.
- Header controls: back/switcher to Clubs & Tournaments, QR share icon (public link + optional scorer join QR), trophy icon (wins table), **Pair round N**, and sliders icon (Setup, for admins; local device view for owners).
- A match that fails to start says why in a short toast message, never with a blocking dialog.

### Starting and scoring

- Singles: tap who serves first. Doubles: tap who serves first, then who serves second. The last tap starts the match.
- On the server-choice screen (`Who serves first?`), a **Walkover** button lets a scorer or admin record a walkover before any point is played.
- Tap the left or right half of the screen to give that side the point. It reacts on `pointerdown` when the finger lands (180 ms repeat guard).
- A ball beside the name shows the server. It moves automatically after each game, and by the standard pattern in tie-breaks and doubles (`A1, B1, A2, B2`).
- A small box at the top left shows set scores, like TV tennis.
- At deuce, a small label says **Deuce**, **1st deuce** or **Sudden death**.
- At match point, **Up next: Carlo vs Diego** appears. It skips matches whose players are busy on other courts in this tournament.
- Undo has no limit. At 0–0 it returns to the server choice (releasing the match lock via `release_match`), one choice at a time in doubles.
- Switch sides is a manual button. The app does not prompt for end changes.
- After the last point, a card offers **Undo** or **Back to matches** (buttons enable after 700 ms so a stray tap never dismisses the result). Tapping **Back to matches** calls `close_match` to relinquish `device_id` so the finished match can no longer be altered by a scorer.
- The menu holds full screen, end match early (`retired`, `walkover`, `default`, `cancelled`) and back to matches.
- No keyboard scoring. No animations on the scoring screen.

### Player names

| Case | Shown as |
| --- | --- |
| Nickname set and conflict-free in the tournament | Nickname: `Chris` (even for single-word first names like `Christopher`) |
| Nickname conflicts with another nickname or base name | Fall back to the first-name rule below (`Giancarlo` vs `Carlo`) |
| Normal first name | First name only: `Carlo` |
| Multi-word first name over 7 letters (no usable nickname) | First 7 letters, trimmed: `Juan Mi` |
| Same base name in scope | Add last-name initials: `Ana R`, `Ana DC` |
| Still the same | Stable tournament-roster numbering: `Ana 1`, `Ana 2` |

- In lists, names are disambiguated across the tournament roster.
- Within a single match (`duo`), initials are only added when two players in that match share a base name, **but** if they also share initials, their numbers come from the tournament-wide roster order so `Ana 2` on the list never flips to `Ana 1` on the scoring screen.
- Full names appear only in the Setup player list and edit history details.

### Results and edit history

- The match page shows the score board with the winner in bold. Pills appear only for special outcomes (`Walkover`, `Retired`, `Default`, `Cancelled`) and an **Edited** pill whenever a played result was manually entered/edited or has `match_edits` entries.
- Outcomes: `played`, `walkover`, `retired`, `default`, `cancelled`, `bye`. A cancelled match has no winner.
- Scorers can record walkovers (before or during a match) and end a running match early, but cannot edit or reopen a closed finished match.
- Admins edit scores with − and + buttons, take over an ongoing match from another device at any time, reopen a point-scored match (checked against `player_busy`), or reset a match to not started.
- Everyone who can score may carry on with a running match once its device has gone quiet for 45 seconds, or at once when the scorer left it halfway. Until then the match page says that someone is scoring it.
- Every walkover, early end, manual score entry, finished-result edit, reopen and reset is recorded automatically in `match_edits` and displayed as a compact edit history list on the match page for signed-in tournament members.

### Setup

- Switches for **Admin (this device)** (local child-lock so an admin can hand their tablet to a court without exposing admin controls), **Public link** (`is_public`), and—for the tournament's `super_admin`—**Offline mode**.
- **Scorers**: says who can score, and opens the printable QR code of the public link. The same code is for watching and for scoring. Codes printed for the old `/join/<slug>` still work, they lead to `/t/<slug>`.
- **Members** (`super_admin` only): manage club or standalone tournament `admin` / `scorer` members.
- Tournament name, singles or doubles, and format.
- Format: best of 1, 3 or 5 sets; 2–10 games per set; sudden death off, 1st or 2nd deuce; tie-break on or off, when it starts, points and win by 2; deciding set full or a match tie-break.
- Presets: Standard, First to 5, Fast4, Pro set. A running match keeps the format snapshotted on the server when it started.
- Players: scoped to the club (or to the organizer for standalone tournaments), with toggle for who is entered in this tournament and who is `away`. Fields: first name, last name, nickname and level (`newbie`, `beginner`, `intermediate`, `advanced`). Search appears from nine players.
- **Add from another club** (under Players, needs a connection): pick someone from another club you run, or type the **player code** their club's organizer gets from the player card (8 characters, valid 7 days). They get a card here with the same name and level and enter the tournament. If someone here already has that name, the app asks whether it is the same person; **Yes** links the two cards.
- The player card lists which other clubs count in the ratings, and can link to another club, show a player code, or **Unlink**. Editing or removing a player only ever changes this club's card.
- Matches: **Create round robin** (singles only; atomic replacement when no match is ongoing) or **Add one match** by hand.
- **Finish tournament**: marks `finished_at = now()` on this tournament (requiring no `ongoing` matches), immediately making its results part of the club's (or standalone owner's) rating history, and of every other club its players are in, while leaving other active tournaments untouched.

### Pairing a round

- The admin sees a suggested round, taps players in or out (`away`), and swaps any two by tapping them.
- **Suggest another** increments `seed` to give a different low-cost pairing.
- Holding or hovering over a player shows their current rating (with RD decayed to today) and last two results for the tournament kind.
- Until a match starts, the admin can change its players. Choosing someone from another waiting match in that round swaps the two atomically (`save_lineup`). Leaving Side 2 empty turns it into 1-player bye row(s) (splitting a 2-player doubles team into two 1-player byes).
- Doubles uses round-by-round pairing and manual match entry only; partners rotate freely each round.

### Dashboard (`/dashboard`)

Where people land after signing in with Google, and their profile page.

- The five most relevant tournaments, active ones first, and the clubs with this person’s role. Match Point is where they are created and changed.
- Today’s workout with what is done so far: one with ticks today, or else the one opened last on this device.
- The profile: name and email from Google, and signing out.
- Prerendered and drawn from the device like the rest, so it opens in Flight Mode. Without an account it only offers to sign in.

### Workouts (`/workouts`)

A tool of its own, next to the tournaments: no clubs, no members, no public link.

- **Today’s workout**: pick a workout. The body map shows the muscles it trains; tapping one filters the library.
- **Five starter workouts** for everyone: Strength A, Strength B, Conditioning, Arm care and Warm-up.
- **Signed-in people** can tick off exercises. Ticks belong to a day, so everything is open again tomorrow. They can also change a starter (name, note, exercises, order, sets and reps), go back to the original, remove it and bring it back, and make and delete their own workouts. All of it, with the 3D figure and the timer settings, belongs to the account and is the same on every device.
- **Everyone else**, including people who only signed in anonymously to score, can look at the starters and the library and use the timer. Nothing can be ticked off, and nothing they do is stored, on a server or on the device: a changed timer is back to normal when the page is opened again.
- **Library**: 39 exercises with steps, common mistakes and muscles. Each opens in 3D, which can be turned, slowed down and paused.
- **Interval timer** at match pace: three presets, or your own work, rest, points per game, changeover and games. It keeps the screen on while it runs.
- In Flight Mode everything works except the 3D view, which says so and offers to try again.

## Decisions

The owner reviewed and settled all product, visual and architectural choices below.

### Product

| Decision | Why | Ruled out |
| --- | --- | --- |
| Multiple clubs + multiple active tournaments + clubless tournaments | Supports separate clubs running concurrent events as well as casual one-off organizers | Single global tournament slot |
| A player can be in several clubs, and results from all of them count in ratings and match-making (added by the owner on Dec 20, 2026) | People play in more than one club; starting from zero in each makes uneven matches | Ratings per club only; one shared card that every club can edit |
| Admins use Google; anyone with the public link can score, without a PIN (changed by the owner on Dec 20, 2026) | One QR code for everyone, and nothing to type at the court | A Scorer PIN, as it was before; forcing every court volunteer to create an account |
| Speed beats accuracy: show first, save in the background | Scoring must never feel laggy | Waiting for the server on each tap |
| One device scores a match. The lock clears when leaving a finished match, and runs out 45 seconds after the device was last heard of (added by the owner on Dec 20, 2026) | Prevents dual-scoring and stops scorers editing closed matches later, and a phone that died or went home doesn’t block its match. The price: points tapped on a phone that was offline that long are dropped if someone carried on meanwhile | Permanent device ownership after match end; waiting for an admin to take over |
| Scorers may record walkovers; full `match_edits` audit table | Courts can clear no-shows directly while admins retain a complete immutable audit log | Hiding walkovers behind admin-only ✏️, or untracked edits |
| Explicit Super-Admin Offline Mode alongside the background queue, locking server round edits while checked out | Lets the owner run offline intentionally without split-brain duplicate rounds online | Dropping manual Offline Mode, or unlocked split-brain round edits |
| Doubles: round-by-round pairing + manual add only; 1 player per bye row everywhere | Partners rotate per round; 1-player bye rows keep standings and constraints uniform | Doubles full round robin; 2-player bye rows |
| Prefer nickname when conflict-free; fall back to prototype rule | Short, familiar court names (`Chris`) without ambiguity when nicknames collide | Ignoring nicknames on single-word first names |
| Public `/t/<slug>` shows short names when `is_public`, refreshing every 5s via sanitized server route | Visitors get live scores with zero leak of last names, levels, ratings or Realtime tokens | Exposing `players` or Realtime channels directly to `anon` |
| Workouts are customized per account, not per device. Without an account nothing can be ticked off and nothing is stored (added by the owner on Dec 26, 2026) | The same workouts on the phone at the gym and the laptop at home, and nothing left behind for people who only look | Keeping them in the browser |
| Signing in always leads to the dashboard (added by the owner on Dec 26, 2026) | One place to start from, whether someone runs tournaments, trains or does both | Going back to the page they came from |
| No automated tests created during the initial build | Prioritize shipping the working rebuild rapidly; verify via manual step checklists | Writing Vitest and Playwright suites right now |

### Look

| Decision | Why | Ruled out |
| --- | --- | --- |
| Scoring halves: deep blue `#0b3d91` with white, yellow `#ffe05a` with near-black `#0b0f14` | Text contrast ~10:1 and ~15:1; works in sun, at night and indoors | Blue with clay, blue with off-white |
| No scoring animations | Faster and calmer | Score pop, flash and bounce |
| No words for serving or match point | The ball and **Up next** already say it | Extra labels for both |
| Other pages follow the device's light or dark setting | Comfortable day or night | A manual theme switch |

Fonts are Sofia Sans for text and Sofia Sans Extra Condensed for numbers.

### Technical

| Decision | Why | Ruled out |
| --- | --- | --- |
| Deploy `match-point/` on Vercel; keep the Docker image, wired into root `docker-compose.yml` & `Makefile`, for local use (changed by the owner on Dec 20, 2026) | Free automatic HTTPS, which the `.app` domain requires, and no server to keep running | Self-hosted Docker as the production setup; per-service compose files |
| Single client app shell for `(app)` + cached offline role | Zero RSC navigation latency; cold reloads and dynamic match IDs work in Flight Mode even after 1h JWT expiry | Dynamic `/score/[matchId]` RSC routes and SSR auth-redirect middleware |
| Store the point log, calculate live scores; snapshot `tournaments.format` server-side in `start_match` | Unlimited undo, accurate live SSR replay, and immune to stale client tournament configs | Client-supplied match format on start, or score-only storage |
| Ordered causal command outbox in Dexie | `save_score` taps coalesce per match while `create_round` / `save_lineup` / `start_match` never race out of order | Unordered 4-way parallel document writes against multi-row RPCs |
| Sanitized Broadcast on `matches`, `tournaments`, `tournament_players` and `players` | Keeps rosters, formats and scores in sync while hashing `device_id` (`md5`) so bearer locks cannot be spoofed | Broadcasting `matches` only, or broadcasting raw `device_id` |
| Link scorers are not members: `can_score` checks `is_public` on every call, and they read only `get_public_tournament` | RLS keeps showing them nothing, and turning the link off ends their access at once | A `scorer` membership for every visitor, which would show them full names and stay behind |
| Recalculate ratings by replaying scoped history, decaying RD up to `now` | Returning players have realistic uncertainty before Round 1; old result edits fix every later rating | Incremental rating deltas, or stale pre-Round-1 RD |
| One card per club, linked by `players.person_id`, which only the RPCs in `0003` can set | Scoring, Offline Mode, Broadcast and the public page stay as they are; two cards that already exist can be linked without rewriting matches | A player–club join table; letting clients write `person_id` |
| Other clubs' results come from `linked_history`: our players' own matches, with opponents as an id and a starting level | Keeps another club's names and results private. In a simulation the rating error was 76 points, against 74 with every match of those tournaments and 159 without the other club | Giving admins read access to other clubs' players and matches |
| Starter workouts are in the code; a `workouts` row with the same id replaces one | A new account needs no rows, two devices can’t make double copies, and deleting the row brings the original back | Copying the starters into every account |
| One `workout_ticks` row per exercise per day | Two devices never overwrite each other’s ticks, and earlier days are kept for a later history page | One list of ticks per workout |
| three.js and the 3D files are only downloaded when an exercise is opened, and left out of the precache | About 590 KB of script and 23 MB of files that nobody needs for scoring | Precaching them with the app |
| Match-making behind `buildInput`, `validate` and `run` with `balanced` fallback | Ready for server-side LLM pairing later without risking invalid rounds | Coupling pairing logic to UI components |

## Core logic reference

The pure functions live in `prototype/index.html` and `prototype/matchmaking.js`. Port them directly to TypeScript in `src/domain/` and `src/data/sync.ts`.

| Prototype source | Functions | Target module |
| --- | --- | --- |
| `/*ENGINE*/` in `prototype/index.html` | `play`, `stake` | `src/domain/scoring.ts` |
| `/*NAMES*/` in `prototype/index.html` | `protoBase`, `base`, `initials`, `labels`, `ids` | `src/domain/names.ts` |
| `/*TOURNEY*/` in `prototype/index.html` | `roundRobin`, `setWon`, `table` | `src/domain/tournament.ts` |
| `prototype/matchmaking.js` | `LEVELS`, `rate`, `buildInput`, `strategies`, `validate`, `run`, `pairKey` | `src/domain/matchmaking.ts` |
| `/*SYNC*/` in `prototype/index.html` | `canon`, `merge`, `plan` | `src/data/sync.ts` |

### Scoring engine (`src/domain/scoring.ts`)

`play(format, firstSide, points)` replays the point log and returns sets, games, points, server, service turn count, and whether the match is over. `stake(...)` tests one imaginary point per side to detect match point and set point.

| Format field | Values | Meaning |
| --- | --- | --- |
| `sets` | 1, 3, 5 | Best of |
| `games` | 2–10 | Games to win a set |
| `deuce` | 0, 1, 2 | Sudden death never, or on that deuce |
| `tb` | `all`, `last`, `adv`, `sudden` | Tie-break at `g–g`, at `(g-1)–(g-1)`, win by 2 games, or next game wins |
| `tbTo`, `win2` | 3–15, boolean | Tie-break target points and win-by-2 (also applies to match tie-break) |
| `final`, `mtbTo` | `full` or `mtb`, 5–21 | Full deciding set or match tie-break |

### Ratings & match-making (`src/domain/matchmaking.ts`)

- `rate(players, history, kind, now)` replays finished `played` and `retired` matches of that `kind` (`singles` and `doubles` never mix) within the club (or standalone owner scope), plus those its players had in finished tournaments of their other clubs, in chronological order, and inflates `rd` up to `now` (`Date.now()`) so returning players reflect time away before Round 1.
- Starting ratings: Newbie `1000`, Beginner `1250`, Intermediate `1500`, Advanced `1750` (`RD 180`), Unset `1350` (`RD 280`). Bounds: `RD 45..300`.
- `balanced` minimizes rating gap, repeat opponents/partners, and bye imbalance (`30` per earlier bye, `-2` per extra match played).

## Target architecture

```mermaid
flowchart LR
  subgraph Host["Vercel: match-point (Next.js)"]
    SSR["Pages & API: / (Tennis Buddy), /dashboard, /workouts, /login, /t/[slug], /api/public/t/[slug]"]
    Shell["Static/cached client shell: /(app)"]
  end
  subgraph Device["Phone or tablet (installed PWA, Serwist)"]
    UI["Screens (single client shell)"] <--> Dexie["Dexie IndexedDB: serverStore + outbox + offlineSnapshot"]
    UI --> Domain["Pure domain logic"]
  end
  subgraph Supabase["Supabase"]
    RPC["Postgres RPCs & RLS"] --> PG["Postgres + match_edits trigger + sanitized Broadcast"]
    Auth["Auth: Google + anonymous for link scorers"]
  end
  Shell -.->|precached| UI
  Dexie -->|ordered outbox| RPC
  PG -->|private Broadcast + snapshot catch-up| Dexie
  SSR -->|get_public_tournament| RPC
```

### Stack & monorepo layout

Use current stable npm releases when initializing `match-point/package.json` (no automated test packages for now):

| Part | Package / Tool | Notes |
| --- | --- | --- |
| App framework | `next` (App Router), `react`, `typescript` | TypeScript 7 for type checks, with 6 beside it for ESLint and `next build` (see `README.md`). Deployed on Vercel with root directory `match-point`; `output: 'standalone'` only for the local Docker image |
| Styling | `tailwindcss`, `shadcn/ui` | Follow device `prefers-color-scheme`; hardcode high-contrast blue/yellow scoring halves |
| Backend client | `@supabase/supabase-js` | Browser client with persistent `localStorage` session; server client for `/t/[slug]` |
| Local store & outbox | `dexie` | Normalized tables (`clubs`, `tournaments`, `players`, `tournament_players`, `matches`, `match_edits`) + `linked` (results from other clubs) + `shared` (tournaments opened from a link) + `workouts`, `workout_ticks`, `workout_settings` + `outbox` + `offline_copies` |
| PWA / offline shell | `@serwist/next`, `serwist` | Precache `/(app)` shell, fonts and icons so cold boot works in Flight Mode |
| 3D exercises | `three` | Used by the player in `src/vendor/talktofit`, loaded on demand |
| Validation & QR | `zod`, `qrcode.react` | Validate RPC inputs/format JSON; render the `/t/<slug>` QR code |

### Folders

```
tennis_buddy/
  docker-compose.yml            adds match-point (local use) alongside tennis-reels
  Makefile                      adds match-point build/up/down/logs targets
  match-point/
    Dockerfile                  local image: multi-stage Node build, Next.js standalone runner
    README.md                   Vercel and Supabase setup, env vars and local commands
    CLAUDE.md
    DESIGN.md
    supabase/migrations/
      0001_init.sql
    src/
      domain/                   scoring.ts, names.ts, tournament.ts, matchmaking.ts (pure TS only)
      data/                     db.ts (Dexie), outbox.ts, sync.ts, realtime.ts, supabase.ts
      app/
        (app)/page.tsx          single client shell: clubs/tournaments, match list, match page, setup, scorer
        dashboard/page.tsx      Where signing in leads: tournaments, clubs, today’s workout and the profile (src/components/dashboard)
        workouts/page.tsx       Workouts, exercise library and interval timer (src/components/workouts)
        login/page.tsx          Google sign-in for admins and for people with their own workouts, then on to /dashboard
        page.tsx                Tennis Buddy: what each tool does, with Match Point first
        t/[slug]/page.tsx       SSR public page (short names + server-replayed live scores); tap a match to score it
        api/public/t/[slug]/    5-second polling JSON endpoint backed by get_public_tournament
```

### Database & security model (`supabase/migrations/`)

| Table | Purpose |
| --- | --- |
| `clubs`, `club_members` | Multi-club workspaces and `super_admin` / `admin` / `scorer` memberships |
| `tournaments` | Club-scoped (`club_id`) or standalone (`club_id is null`, `owner_id`) tournaments, format, `is_public`, `offline_device_id` checkout lock, `finished_at` |
| `tournament_members` | Owners, admins and scorers of standalone tournaments |
| `players` | One card per person per scope: either `club_id` or standalone `owner_id`; soft-deleted via `removed_at`. Cards with the same `person_id` are the same person |
| `player_codes` | Codes for adding a player to a club run by someone else; zero client access |
| `tournament_players` | Entries per tournament + `away` flag; trigger enforces matching `club_id` scope |
| `matches` | `a1, a2, b1, b2`, point log, snapshotted `format`, `device_id` + `scorer_id` lock, `rev`, `edited` metadata; strict 1-player bye, distinct-player and state-machine `CHECK`s |
| `match_scoring` | When the device that holds a match was last heard of; zero client access, read through `is_being_scored` |
| `match_edits` | Append-only audit log populated by `audit_match_edits` trigger on walkovers, early ends, manual results, result edits, reopens and resets |
| `workouts`, `workout_ticks`, `workout_settings` | Each account’s own workouts, what was done on which day, and the 3D figure and timer. RLS shows and changes only your own rows; no Broadcast |

### Permissions & RPC summary

**Scorer** here means a member, or anyone with the link while `is_public` is on (`can_score`).

| Action | Scorer | Admin | Super admin | Mechanism |
| --- | --- | --- | --- | --- |
| Public scoreboard (`/t/<slug>`) | Public | Public | Public | `get_public_tournament(slug)` when `is_public = true` |
| Start, score, end early, undo to 0–0, close finished match | Yes | Yes | Yes | `start_match`, `save_score`, `end_match`, `release_match`, `close_match` |
| Carry on with a match nobody is scoring | Yes | Yes | Yes | `still_scoring` every 15 s, `is_being_scored`, `takeover_match` (refuses with `being_scored`) |
| Record pre-match walkover | Yes | Yes | Yes | `record_walkover` |
| Edit finished results, take over while someone is scoring, reopen, reset | No | Yes | Yes | `takeover_match`, `reopen_match`, direct table update |
| Setup, players, rounds, line-up swaps, round robin | No | Yes | Yes | `create_round`, `create_round_robin`, `save_lineup`, table CRUD |
| Add or link players from other clubs, player codes, unlink | No | Yes, of the club | Yes | `addable_players`, `add_linked_player`, `share_player`, `unlink_player`; `linked_history` feeds the ratings |
| Offline Mode checkout & manual sync | No | No | Yes | `set_offline_checkout` + FK-ordered 3-way `plan()` sync |
| Manage club/tournament members, delete tournament/club | No | No | Yes | RLS policies on `club_members`, `tournament_members`, `tournaments`, `clubs` |

### Outbox, live updates & Offline Mode rules

1. **Optimistic local view:** Dexie stores `serverStore` tables plus an ordered `outbox`. Derived UI queries overlay pending `outbox` mutations onto `serverStore` so every tap renders immediately and reconnect snapshots never erase unsent local creations.
2. **Causal outbox ordering:** Consecutive `save_score` entries for the same match coalesce (350 ms wait; 0 ms on match-ending point). Structural mutations (`create_round`, `create_round_robin`, `save_lineup`) and match lifecycle transitions (`start_match` → `save_score` → `release_match` / `end_match` → `close_match`) run in strict causal order per tournament.
3. **Permanent refusal vs transient error:** On `already_started`, `player_busy`, `not_holder`, `being_scored`, `match_gone`, `tournament_finished`, `tournament_offline_locked` or `not_allowed`, drop the rejected outbox item, refresh the tournament snapshot, close the scorer if open, and show a plain toast explaining why. Retry network errors with exponential backoff up to 15 s; show **Not synced yet** after 6 s unsent.
4. **Live Broadcast & wake catch-up:** Subscribe to private Supabase Broadcast topic `tournament:<id>`, which everyone with the link may follow. Full player rows only go to `club:<id>` (club members) and `roster:<id>` (tournament members). Broadcast hashes `device_id` (`md5`) so the holding device can compare `md5(localDeviceId)` to detect takeovers immediately without leaking raw bearer device tokens. Re-fetch the tournament snapshot on connect, reconnect, `window.online`, and `document.visibilitychange` (`visible`), applying match updates only when `rev` advances.
5. **Super-Admin Offline Mode:** Checking out calls `set_offline_checkout(tournamentId, deviceId, true)` (locking server-side round/lineup/walkover mutations from other devices) and snapshots `base` + `docs` in Dexie. Sync runs `plan(L, B, S, dev, choice)`, writes pushes in FK order (`players` → `tournaments` → `tournament_players` → `matches`, deletes reversed), presents any pre-checkout match clashes in the conflict picker, and releases `set_offline_checkout(..., false)` when turning Offline Mode off.

## Build plan (no automated tests for now)

Build in seven steps. Do **not** create unit or browser test suites during these steps; complete every manual verification check listed for a step before moving to the next.

### Step 1: Next.js skeleton, Vercel deployment & pure domain logic

Scaffold the Next.js + TypeScript + Tailwind app inside `match-point/`, add `match-point/README.md`, connect the repo to a Vercel project (root directory `match-point`), keep `match-point/Dockerfile` and the root `docker-compose.yml` and `Makefile` entries for local use, and port `scoring.ts`, `names.ts`, `tournament.ts`, `matchmaking.ts` and `sync.ts` verbatim from the updated prototype logic.

- [ ] The Vercel production deployment builds, opens over HTTPS at the production domain and serves `/sw.js`
- [ ] `make up` boots the app cleanly from the repo root for local use
- [ ] `src/domain/*` has zero imports from React, Next.js, Supabase or browser globals

### Step 2: Supabase project, migration & auth providers

Apply `supabase/migrations/0001_init.sql` to the Supabase project, enable Google Auth (Email off) plus Anonymous Sign-Ins, and enable Realtime Broadcast authorization (`realtime.messages` RLS).

- [ ] `0001_init.sql` runs cleanly on the real Supabase project
- [ ] Manual SQL/API check confirms an anonymous visitor can call `start_match`, `save_score`, `record_walkover` and `close_match` on a public tournament only, cannot read any table, and loses write access once `close_match` runs or the public link is turned off

### Step 3: Sign-in, public link scoring, clubs & tournament switcher

Build `/login` (Google), opening a tournament from its public link, local auth-role caching (no server redirect middleware on `/(app)`), and the Clubs / Standalone Tournaments switcher view inside `src/app/(app)/page.tsx`.

- [ ] An admin can sign in, create a club and a standalone tournament, run two active tournaments side-by-side, and show the QR code
- [ ] A second browser (incognito) can open `/t/<slug>`, tap a match and score it without an account, and sees no full names or other clubs
- [ ] A third browser can’t score that match while the second is on it, and can carry on within a minute of closing the second, or at once after **Back to matches**

### Step 4: Dexie store, causal outbox, Broadcast & Serwist offline shell

Build the Dexie tables, ordered outbox, private Broadcast subscription (`tournament:<id>`), `visibilitychange`/`online` catch-up, and Serwist precaching of the `/(app)` client shell.

- [ ] Installed PWA opens cold in Flight Mode (even if the page is reloaded) using the cached local session and tournament data
- [ ] Changes queued while offline survive a page reload and drain in causal order once reconnected
- [ ] Two browsers opening the same match at once: one wins `start_match`, and the slower one closes with a clear message

### Step 5: Scoring screen & court-side walkovers

Build the server picker (singles and doubles), pre-match **Walkover** sheet, full-screen blue/yellow `pointerdown` scorer, TV set box, deuce/match-point **Up next** chips, wake lock, unlimited undo (`release_match` at 0–0), early end (`end_match`), and `close_match` on **Back to matches**.

- [ ] Manually verified on a real phone/tablet: taps feel instant (<50 ms) with network off, screen stays awake, and 180 ms repeat guard prevents accidental double taps
- [ ] Undo works smoothly from match point all the way back to the first server choice without `not_holder` errors
- [ ] Both scorers and admins can record a pre-match or mid-match walkover, and scorers cannot alter a match after tapping **Back to matches**

### Step 6: Tournament list, setup, pairing, ratings & edit history

Build the single-list tournament view, match result page with `match_edits` timeline and **Edited** badge, Setup (format presets, local **Admin (this device)** switch, players, singles round robin, manual match, **Finish tournament**), round pairing with player swaps, 1-player byes, and hold/hover player rating cards.

- [ ] Same-first-name, nickname-preference and nickname-conflict fallback rules match between the tournament list and scoring halves (never inverting `Ana 1` and `Ana 2`)
- [ ] Pairing a round, swapping players across waiting matches, and clearing Side 2 into 1-player bye(s) all save atomically
- [ ] A player added from another club, by list and by code, brings their results into ratings and pairing; an organizer who isn't in that club sees no names from it, and **Unlink** takes the results out again
- [ ] Editing or reopening a finished result updates downstream ratings and appends a visible entry in the match's edit history

### Step 7: Super-Admin Offline Mode sync & public QR page

Build the Super-Admin **Offline mode** checkout switch (`set_offline_checkout`), FK-ordered 3-way `plan()` sync and conflict resolution dialog, plus the public `/t/[slug]` SSR scoreboard, 5-second `/api/public/t/[slug]` live refresh, **Public link** toggle, and QR modal.

- [ ] While Super Admin has Offline Mode checked out, another admin device attempting to pair a round online is blocked with a clear offline-locked message
- [ ] Modifying a match both offline and on the server before checkout triggers the conflict picker on Sync and resolves cleanly without FK errors
- [ ] `/t/[slug]` updates live within 5 seconds without sign-in, respects `is_public`, and leaks zero full last names, levels, ratings or device IDs in HTML or network payloads

### Later (post-release)

- Server-side LLM pairing via `/api/pair`, feeding `Matchmaking.buildInput` and checking proposals through `Matchmaking.validate` with `balanced` fallback.
- Reclub meet player import once API terms/endpoints are confirmed (`players.reclub_user_id` is already scoped per club/owner in `0001_init.sql`).

## Risks to watch on court

- **Yellow in direct sun.** `#ffe05a` with `#0b0f14` reduces night glare while keeping ~15:1 contrast; verify outdoor readability during Step 5 phone testing.
- **Full screen on iPhones.** Mobile Safari restricts the Fullscreen API in browser tabs; installing to the Home Screen (PWA standalone display mode) is the reliable path on iOS.
- **Untuned rating weights.** Glicko constants (`RD_PER_DAY = 79`, margin/length weights) were validated by simulation; tune after real club sessions if ratings move too fast or too slow.
