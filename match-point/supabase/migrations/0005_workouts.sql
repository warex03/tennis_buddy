-- Workouts, for the /workouts page. Everything here belongs to one account and is only ever seen by that account:
-- no clubs, no members, no public link, no live updates.
--
-- 1. workouts: someone's own workouts, and their own version of the starter workouts. The starters themselves are in
--    the app (src/domain/starters.ts), and a row with the id of a starter takes its place. So a new account
--    needs no rows, and deleting a row brings the original back.
-- 2. workout_ticks: which exercises were done on which day. One row per tick, so two devices never overwrite each other.
-- 3. workout_settings: the 3D figure and the interval timer.
--
-- Run it before deploying the app version that uses it.

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (id ~ '^[a-z0-9-]{1,40}$'),   -- a starter such as 'strength-a', or a uuid made on the device
  name text not null check (btrim(name) <> '' and length(name) <= 60),
  note text not null default '' check (length(note) <= 300),
  -- [{"id": "pallof-press", "dose": "3 × 8 each side"}, …] in the order they are done. Always read and saved as a whole
  exercises jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array' and length(exercises::text) <= 8000),
  removed boolean not null default false,              -- a starter this person doesn't want to see
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create trigger touch before update on public.workouts for each row execute function public.touch();

create table public.workout_ticks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,                                   -- the day where the person is, not in UTC
  workout text not null check (length(workout) <= 40), -- no foreign key: an unchanged starter has no row in workouts
  exercise text not null check (length(exercise) <= 80),
  created_at timestamptz not null default now(),
  primary key (user_id, day, workout, exercise)
);

create table public.workout_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  figure text not null default 'male' check (figure in ('male', 'female')),
  work smallint not null default 8 check (work between 1 and 60),                     -- seconds
  rest smallint not null default 20 check (rest between 5 and 120),                   -- seconds
  points smallint not null default 6 check (points between 1 and 20),                 -- per game
  changeover smallint not null default 90 check (changeover between 10 and 300),      -- seconds
  games smallint not null default 4 check (games between 1 and 12),
  updated_at timestamptz not null default now()
);
create trigger touch before update on public.workout_settings for each row execute function public.touch();

-- ---------- Access: your own rows, nobody else's ----------

alter table public.workouts enable row level security;
alter table public.workout_ticks enable row level security;
alter table public.workout_settings enable row level security;

create policy "own workouts" on public.workouts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own workout ticks" on public.workout_ticks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own workout settings" on public.workout_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.workouts, public.workout_ticks, public.workout_settings from anon;
grant select, insert, update, delete on public.workouts, public.workout_ticks, public.workout_settings to authenticated;
