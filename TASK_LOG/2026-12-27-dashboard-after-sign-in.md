# Send sign-in to a new dashboard
Date: 2026-12-27
Status: done
What: Signing in now always leads to `/dashboard`, which shows your tournaments (active first), clubs with your role, today's workout, and your profile with sign-out. The landing page, `/workouts` and the account window in `/tournaments` link to it. Typecheck and lint pass; not built or opened in a browser yet; not committed when logged.
Files: match-point/src/app/dashboard/page.tsx, match-point/src/components/dashboard/page.tsx, match-point/src/app/login/page.tsx, match-point/src/components/ (landing, site-header, app/), match-point/src/data/auth.ts, match-point/src/lib/refresh.ts, match-point/DESIGN.md
