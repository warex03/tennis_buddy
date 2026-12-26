# match-point

Run tennis tournaments and score them live, court by court. An offline-first web app: Next.js on Vercel, Supabase behind it.

- `DESIGN.md` holds the requirements, decisions and build plan
- `prototype/` is the working reference the pure logic was ported from

## Deploy on Vercel

1. Set up Supabase (below)
2. Push the repo to GitHub, GitLab or Bitbucket and import it in Vercel
3. Set **Root Directory** to `match-point`. Leave the framework (Next.js) and build command (`npm run build`) as detected: that command also writes the service worker
4. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as environment variables, then deploy
5. Project Settings → Domains: add `tennis-buddy.app` and create the DNS records Vercel shows at the domain's registrar. Vercel issues and renews the HTTPS certificate, so there is no SSL to buy
6. In Supabase, use `https://tennis-buddy.app` as the app's address (step 3 of the Supabase setup)

The two `NEXT_PUBLIC_` values are written into the browser bundle, so deploy again after changing them.

Use one address from the start: sign-ins, installed apps and unsent scores belong to the address they were made on.

## Run it locally with Docker

Copy `match-point/.env.example` to `match-point/.env`, fill in the two values, then from the repo root:

```sh
make up      # start in live-reload dev mode on http://localhost:3000 (no prod build)
make logs
make down
```

Edits under `match-point/` hot-reload automatically via Next.js Fast Refresh. `MATCH_POINT_PORT=8080 make up` uses another port. Installing the app, keeping the screen awake and working offline need HTTPS or `localhost`, so test phones against the Vercel address.

## Environment

| Name | When | What |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | build | Address of the Supabase project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | build | Publishable key (`sb_publishable_…`), or the older anon key. Never a secret key |
| `SUPABASE_URL` | run, optional | Another address for the same project, used only by the public scoreboard's server side |
| `MATCH_POINT_PORT` | local Docker, optional | Port on the host, 3000 by default |

## Supabase setup

1. Run the migrations in order, in the SQL editor or with `supabase db push`:
   - `supabase/migrations/0001_init.sql`: tables, row level security, match and round functions, live updates
   - `supabase/migrations/0002_grants_and_members.sql`: table grants, plus finding and adding members by email. Without the grants every request is refused
   - `supabase/migrations/0003_players_in_several_clubs.sql`: the same player in several clubs, with results from all of them in the ratings. Run it before deploying the app version that uses it
   - `supabase/migrations/0004_score_from_the_public_link.sql`: anyone with a tournament's public link can score, without a PIN. It deletes all Scorer PINs and the scorers who joined with one. Run it right before deploying: the older app version can't set PINs after it, and the new one can't score without it
   - `supabase/migrations/0005_workouts.sql`: each account's own workouts, ticks and timer settings for `/workouts`. Run it before deploying the app version that uses it
2. Authentication → Sign In / Providers: turn on **Google** and **Anonymous sign-ins** (for people who score from the public link), and turn **Email** off. Google needs an OAuth client of type Web application from Google Cloud Console, with `https://<project-ref>.supabase.co/auth/v1/callback` as its authorized redirect URI
3. Authentication → URL Configuration: set the Site URL to the app's address and add `<address>/login` to the redirect URLs
4. Realtime → Settings: turn off **Allow public access**, so only the private channels in the migration work

Anonymous sign-ins are limited per IP address per hour (Authentication → Rate Limits). Only people who score count, not those who watch, but a whole club scoring over one Wi-Fi may need a higher limit.

## Work on it

```sh
cp .env.example .env
npm ci              # also turns on the checks before each commit
npm run dev         # no service worker in development
npm run typecheck
npm run lint
npm run build       # next build, then the service worker in public/sw.js
```

There are no automated tests for now; use the checklists in `DESIGN.md`.

A commit that changes `match-point` is type checked and linted first (`.githooks/pre-commit` in the repo root), and stops if something is wrong. `git commit --no-verify` skips that once.

Two TypeScript versions are installed on purpose. `npm run typecheck` uses TypeScript 7 (`@typescript/native`). The package named `typescript` is TypeScript 6, because ESLint can't work with 7 yet, and `next build` checks with that one too. Use `npm run tsc` instead of `npx tsc`, which can start either of them. Once `typescript-eslint` and `eslint-config-next` allow TypeScript 7, replace both entries in `package.json` with `"typescript": "^7"`.

| Folder | What is in it |
| --- | --- |
| `src/domain` | Scoring, names, standings, ratings and match-making. Plain TypeScript, no browser and no React |
| `src/data` | Dexie tables, the outbox, live updates, snapshots and Offline mode |
| `src/lib` | The running match, actions behind the buttons, navigation |
| `src/components` | Screens and sheets |
| `src/app` | Routes: the Tennis Buddy page, the app shell, `/dashboard`, `/workouts`, `/login`, `/t/<slug>` and its JSON endpoint, the service worker |
| `src/vendor/talktofit`, `public/exercises-3d` | The 3D exercise player and its files, from other projects under the MIT licence. Keep their licence files and the credits on `/workouts` |

## How a change travels

A tap is written to the outbox on the device and drawn at once. The outbox sends changes in order, one tournament at a time, and tries again while there is no connection. If the server refuses one, it is dropped, the tournament is fetched again, and a short message says why. Live updates arrive over a private Supabase channel and are only applied when they are newer than what the device has.

Workouts use the same outbox in a lane of their own, without live updates: another device sees a change when the page is opened or looked at again.
