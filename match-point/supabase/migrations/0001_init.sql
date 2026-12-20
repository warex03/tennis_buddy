-- Tennis tournament app: multi-club + standalone tournaments, court-side PIN scorers,
-- server-enforced match locks, offline checkout lock, and append-only match edit history.
-- Ids are generated on the device so retries stay idempotent.

create type player_level as enum ('newbie', 'beginner', 'intermediate', 'advanced');
create type tournament_kind as enum ('singles', 'doubles');
create type match_status as enum ('ready', 'ongoing', 'done');
create type match_outcome as enum ('played', 'walkover', 'retired', 'default', 'cancelled', 'bye');
create type member_role as enum ('super_admin', 'admin', 'scorer');

-- ---------- Tables ----------

create table clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (btrim(slug) <> ''),
  name text not null check (btrim(name) <> ''),
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table club_members (
  club_id uuid not null references clubs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role member_role not null default 'scorer',
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

-- A tournament may belong to a club (club_id set) or stand alone without a club (club_id null).
-- Multiple tournaments may be active (finished_at is null) at the same time.
create table tournaments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete set null,
  owner_id uuid references auth.users on delete set null default auth.uid(),
  slug text not null unique check (btrim(slug) <> ''), -- used in /t/<slug> and /join/<slug>
  name text not null check (btrim(name) <> ''),
  kind tournament_kind not null default 'singles',
  format jsonb not null,
  is_public boolean not null default true,
  has_scorer_pin boolean not null default false,
  offline_device_id text,                              -- set while super_admin has checked out offline mode
  offline_at timestamptz,
  is_offline_locked boolean generated always as (offline_device_id is not null) stored,
  finished_at timestamptz,                             -- set when archived; finished matches count as history
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((offline_device_id is null) = (offline_at is null))
);
create index on tournaments (club_id, finished_at);
create index on tournaments (owner_id, finished_at) where club_id is null;

-- Kept separate from tournaments so short court-side PIN hashes are never readable via RLS.
create table tournament_secrets (
  tournament_id uuid primary key references tournaments on delete cascade,
  salt text not null default gen_random_uuid()::text,
  scorer_pin_hash text not null,
  updated_at timestamptz not null default now()
);

create table tournament_members (
  tournament_id uuid not null references tournaments on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role member_role not null default 'scorer',
  via_pin boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

-- Club players set club_id; standalone (clubless) players leave club_id null and set owner_id.
create table players (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete cascade,
  owner_id uuid references auth.users on delete set null default auth.uid(),
  first_name text not null default '',
  last_name text not null default '',
  nickname text not null default '',
  level player_level,
  reclub_user_id text,
  removed_at timestamptz,                              -- hidden from new pairings, kept so old results stay readable
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (btrim(first_name) <> '' or btrim(last_name) <> ''),
  check (club_id is not null or owner_id is not null)
);
create index on players (club_id) where club_id is not null;
create index on players (owner_id) where club_id is null;
create unique index on players (club_id, reclub_user_id) where club_id is not null and reclub_user_id is not null;
create unique index on players (owner_id, reclub_user_id) where club_id is null and reclub_user_id is not null;

create table tournament_players (
  tournament_id uuid not null references tournaments on delete cascade,
  player_id uuid not null references players on delete restrict,
  away boolean not null default false,
  primary key (tournament_id, player_id)
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments on delete cascade,
  position int not null,
  round int,                                           -- null for a match added by hand
  a1 uuid not null references players on delete restrict,
  a2 uuid references players on delete restrict,
  b1 uuid references players on delete restrict,       -- null for a 1-player bye
  b2 uuid references players on delete restrict,
  status match_status not null default 'ready',
  outcome match_outcome,
  winner smallint check (winner in (0, 1)),
  format jsonb,                                        -- snapshotted from tournaments.format when started or decided
  first_side smallint check (first_side in (0, 1)),
  server_order smallint[] not null default '{0,0}' check (
    cardinality(server_order) = 2 and server_order <@ array[0::smallint, 1::smallint]
  ),
  swapped boolean not null default false,
  points text not null default '' check (points ~ '^[01]*$' and length(points) <= 4000),
  sets jsonb not null default '[]' check (jsonb_typeof(sets) = 'array'),
  rev int not null default 0 check (rev >= 0),
  device_id text,                                      -- active scoring session lock; cleared when closed or reset
  scorer_id uuid references auth.users on delete set null,
  edited boolean not null default false,
  edited_by uuid references auth.users on delete set null,
  edited_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  -- Standardize all byes (singles and doubles) to 1 player per bye row, already finished.
  check (
    (b1 is null and a2 is null and b2 is null and status = 'done' and outcome = 'bye' and winner = 0)
    or (b1 is not null and (a2 is null) = (b2 is null) and outcome is distinct from 'bye')
  ),
  -- Never allow the same player twice in one match.
  check (
    a1 is distinct from a2
    and a1 is distinct from b1
    and a1 is distinct from b2
    and (a2 is null or (a2 is distinct from b1 and a2 is distinct from b2))
    and (b1 is null or b1 is distinct from b2)
  ),
  -- Clean state-machine invariants across ready, ongoing and done.
  check (status <> 'ready' or (outcome is null and winner is null and device_id is null and points = '' and sets = '[]'::jsonb)),
  check (status <> 'ongoing' or (device_id is not null and format is not null and first_side is not null and outcome is null and winner is null)),
  check (status <> 'done' or outcome is not null),
  check (outcome is null or (outcome = 'cancelled' and winner is null) or (outcome <> 'cancelled' and winner is not null))
);
create index on matches (tournament_id, status, position);
create index on matches (tournament_id, finished_at) where status = 'done';

-- Append-only audit log of walkovers, early endings, admin result edits, reopens and resets.
create table match_edits (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  tournament_id uuid not null references tournaments on delete cascade,
  actor_id uuid references auth.users on delete set null,
  actor_role member_role,
  action text not null check (action in ('walkover', 'early_end', 'manual_result', 'edit_result', 'reopen', 'reset')),
  prev_state jsonb,
  new_state jsonb not null,
  created_at timestamptz not null default now()
);
create index on match_edits (match_id, created_at desc);
create index on match_edits (tournament_id, created_at desc);

-- ---------- Timestamps & Scope Checks ----------

create function touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch before update on clubs for each row execute function touch();
create trigger touch before update on players for each row execute function touch();
create trigger touch before update on tournaments for each row execute function touch();
create trigger touch before update on tournament_secrets for each row execute function touch();
create trigger touch before update on matches for each row execute function touch();

create function check_player_club_scope() returns trigger language plpgsql security definer set search_path = '' as $$
declare t_club uuid;
declare p_id uuid;
declare p_club uuid;
begin
  select club_id into t_club from public.tournaments where id = new.tournament_id;
  if tg_table_name = 'tournament_players' then
    select club_id into p_club from public.players where id = new.player_id;
    if p_club is distinct from t_club then
      raise exception 'player_wrong_club';
    end if;
  else
    foreach p_id in array array_remove(array[new.a1, new.a2, new.b1, new.b2], null) loop
      select club_id into p_club from public.players where id = p_id;
      if p_club is distinct from t_club then
        raise exception 'player_wrong_club';
      end if;
    end loop;
  end if;
  return new;
end $$;

create trigger scope_entry before insert or update on tournament_players
  for each row execute function check_player_club_scope();
create trigger scope_match before insert or update on matches
  for each row execute function check_player_club_scope();

create function bootstrap_club_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into public.club_members (club_id, user_id, role)
    values (new.id, new.created_by, 'super_admin')
    on conflict (club_id, user_id) do nothing;
  end if;
  return new;
end $$;

create trigger bootstrap_club after insert on clubs
  for each row execute function bootstrap_club_owner();

create function bootstrap_tournament_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.club_id is null and new.owner_id is not null then
    insert into public.tournament_members (tournament_id, user_id, role, via_pin)
    values (new.id, new.owner_id, 'super_admin', false)
    on conflict (tournament_id, user_id) do nothing;
  end if;
  return new;
end $$;

create trigger bootstrap_tournament after insert on tournaments
  for each row execute function bootstrap_tournament_owner();

-- ---------- Roles & Permissions ----------

create function role_rank(p_role member_role) returns int language sql immutable set search_path = '' as $$
  select case p_role
    when 'super_admin' then 3
    when 'admin' then 2
    when 'scorer' then 1
    else 0
  end
$$;

create function club_role(p_club uuid) returns member_role language sql stable security definer set search_path = '' as $$
  select cm.role
  from public.club_members cm
  where cm.club_id = p_club and cm.user_id = auth.uid()
$$;

create function is_club_admin(p_club uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.club_role(p_club) in ('super_admin', 'admin'), false)
$$;

create function is_club_super_admin(p_club uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.club_role(p_club) = 'super_admin', false)
$$;

create function tournament_role(p_tournament uuid) returns member_role language plpgsql stable security definer set search_path = '' as $$
declare t public.tournaments;
declare r_owner public.member_role;
declare r_club public.member_role;
declare r_tour public.member_role;
declare best public.member_role;
begin
  if auth.uid() is null then return null; end if;
  select * into t from public.tournaments where id = p_tournament;
  if not found then return null; end if;

  if t.owner_id = auth.uid() and t.club_id is null then
    r_owner := 'super_admin';
  end if;
  if t.club_id is not null then
    select role into r_club from public.club_members where club_id = t.club_id and user_id = auth.uid();
  end if;
  select role into r_tour from public.tournament_members where tournament_id = t.id and user_id = auth.uid();

  best := r_owner;
  if public.role_rank(r_club) > public.role_rank(best) then best := r_club; end if;
  if public.role_rank(r_tour) > public.role_rank(best) then best := r_tour; end if;
  return best;
end $$;

create function is_tournament_admin(p_tournament uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.tournament_role(p_tournament) in ('super_admin', 'admin'), false)
$$;

create function is_tournament_super_admin(p_tournament uuid) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.tournament_role(p_tournament) = 'super_admin', false)
$$;

create function can_read_player(p_player uuid, p_club uuid, p_owner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (p_club is not null and public.club_role(p_club) is not null)
      or (p_club is null and p_owner = auth.uid())
      or exists (
        select 1 from public.tournament_players tp
        where tp.player_id = p_player and public.tournament_role(tp.tournament_id) is not null
      )
      or exists (
        select 1 from public.matches m
        where p_player in (m.a1, m.a2, m.b1, m.b2) and public.tournament_role(m.tournament_id) is not null
      )
$$;

create function can_write_player(p_club uuid, p_owner uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_club is not null then public.is_club_admin(p_club)
    else p_owner = auth.uid() or exists (
      select 1 from public.tournaments t
      where t.club_id is null and t.owner_id = p_owner and public.is_tournament_admin(t.id)
    )
  end
$$;

-- ---------- Match Edit Audit Trigger ----------

create function match_snapshot(m matches) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'status', m.status,
    'outcome', m.outcome,
    'winner', m.winner,
    'sets', m.sets,
    'points_len', length(m.points),
    'edited', m.edited
  )
$$;

create function log_match_edit() returns trigger language plpgsql security definer set search_path = '' as $$
declare act text;
declare uid uuid := auth.uid();
declare urole public.member_role;
begin
  if tg_op = 'INSERT' then
    if new.status = 'done' and new.outcome is distinct from 'bye' then
      act := case when new.outcome = 'walkover' then 'walkover' else 'manual_result' end;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status = 'done' and new.outcome = 'walkover' and old.outcome is distinct from 'walkover' then
      act := 'walkover';
    elsif old.status = 'ongoing' and new.status = 'done' and new.outcome in ('retired', 'default', 'cancelled') then
      act := 'early_end';
    elsif old.status in ('ready', 'ongoing') and new.status = 'done'
      and (new.edited or (old.status = 'ready' and new.outcome is distinct from 'bye')) then
      act := 'manual_result';
    elsif old.status = 'done' and new.status = 'done'
      and (old.outcome is distinct from new.outcome
        or old.winner is distinct from new.winner
        or old.sets is distinct from new.sets
        or old.points is distinct from new.points) then
      act := 'edit_result';
    elsif old.status = 'done' and new.status = 'ongoing'
      and not (old.device_id is not null and old.device_id is not distinct from new.device_id and not old.edited) then
      act := 'reopen';
    elsif old.status = 'done' and new.status = 'ready' and (old.device_id is null or old.edited) then
      act := 'reset';
    end if;
  end if;

  if act is not null then
    urole := public.tournament_role(new.tournament_id);
    insert into public.match_edits (match_id, tournament_id, actor_id, actor_role, action, prev_state, new_state)
    values (
      new.id,
      new.tournament_id,
      uid,
      urole,
      act,
      case when tg_op = 'UPDATE' then public.match_snapshot(old) else null end,
      public.match_snapshot(new)
    );
  end if;
  return null;
end $$;

create trigger audit_match_edits after insert or update on matches
  for each row execute function log_match_edit();

-- ---------- Row Level Security ----------

alter table clubs enable row level security;
alter table club_members enable row level security;
alter table tournaments enable row level security;
alter table tournament_secrets enable row level security;
alter table tournament_members enable row level security;
alter table players enable row level security;
alter table tournament_players enable row level security;
alter table matches enable row level security;
alter table match_edits enable row level security;

-- Clubs & club members
create policy "club members read club" on clubs for select to authenticated
  using (club_role(id) is not null or created_by = auth.uid());
create policy "authenticated users create clubs" on clubs for insert to authenticated
  with check (auth.uid() is not null and (created_by is null or created_by = auth.uid()));
create policy "club admins update club" on clubs for update to authenticated
  using (is_club_admin(id)) with check (is_club_admin(id));
create policy "club super admins delete club" on clubs for delete to authenticated
  using (is_club_super_admin(id));

create policy "club members see roster roles" on club_members for select to authenticated
  using (club_role(club_id) is not null);
create policy "club super admins manage club members" on club_members for all to authenticated
  using (is_club_super_admin(club_id)) with check (is_club_super_admin(club_id));

-- Tournaments & tournament members (tournament_secrets intentionally has zero direct RLS policies)
create policy "tournament members read tournaments" on tournaments for select to authenticated
  using (tournament_role(id) is not null);
create policy "admins create tournaments" on tournaments for insert to authenticated
  with check (
    (club_id is not null and is_club_admin(club_id))
    or (club_id is null and owner_id = auth.uid())
  );
create policy "tournament admins update tournaments" on tournaments for update to authenticated
  using (is_tournament_admin(id)) with check (is_tournament_admin(id));
create policy "tournament super admins delete tournaments" on tournaments for delete to authenticated
  using (is_tournament_super_admin(id));

create policy "tournament members see tournament members" on tournament_members for select to authenticated
  using (tournament_role(tournament_id) is not null);
create policy "tournament super admins manage tournament members" on tournament_members for all to authenticated
  using (is_tournament_super_admin(tournament_id)) with check (is_tournament_super_admin(tournament_id));

-- Players & entries
create policy "members read scoped players" on players for select to authenticated
  using (can_read_player(id, club_id, owner_id));
create policy "admins write scoped players" on players for all to authenticated
  using (can_write_player(club_id, owner_id)) with check (can_write_player(club_id, owner_id));

create policy "members read entries" on tournament_players for select to authenticated
  using (tournament_role(tournament_id) is not null);
create policy "admins write entries" on tournament_players for all to authenticated
  using (is_tournament_admin(tournament_id)) with check (is_tournament_admin(tournament_id));

-- Matches & append-only match_edits
create policy "members read matches" on matches for select to authenticated
  using (tournament_role(tournament_id) is not null);
create policy "admins write matches" on matches for all to authenticated
  using (is_tournament_admin(tournament_id)) with check (is_tournament_admin(tournament_id));

create policy "members read match edits" on match_edits for select to authenticated
  using (tournament_role(tournament_id) is not null);

-- Scorers have no direct table write access. They use the functions below.

-- ---------- Shared Guard Helpers ----------

create function assert_tournament_writable(p_tournament uuid, p_device text, p_structural boolean)
returns tournaments language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  select * into t from public.tournaments where id = p_tournament;
  if not found then raise exception 'tournament_gone'; end if;
  if t.finished_at is not null then raise exception 'tournament_finished'; end if;
  if p_structural and t.offline_device_id is not null and t.offline_device_id is distinct from p_device then
    raise exception 'tournament_offline_locked';
  end if;
  return t;
end $$;

-- ---------- PIN Onboarding & Offline Checkout ----------

create function set_tournament_pin(p_tournament uuid, p_pin text, p_revoke_existing boolean default false)
returns tournaments language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
declare s text := gen_random_uuid()::text;
declare clean text := btrim(coalesce(p_pin, ''));
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'not_allowed'; end if;
  if clean = '' then
    delete from public.tournament_secrets where tournament_id = p_tournament;
    update public.tournaments set has_scorer_pin = false where id = p_tournament returning * into t;
  else
    if length(clean) < 4 or length(clean) > 16 then raise exception 'invalid_pin'; end if;
    insert into public.tournament_secrets (tournament_id, salt, scorer_pin_hash)
    values (p_tournament, s, encode(sha256(convert_to(s || ':' || clean, 'UTF8')), 'hex'))
    on conflict (tournament_id) do update
      set salt = excluded.salt, scorer_pin_hash = excluded.scorer_pin_hash, updated_at = now();
    update public.tournaments set has_scorer_pin = true where id = p_tournament returning * into t;
  end if;

  if p_revoke_existing or clean = '' then
    delete from public.tournament_members where tournament_id = p_tournament and via_pin = true;
  end if;
  return t;
end $$;

create function join_tournament_with_pin(p_slug text, p_pin text)
returns tournaments language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
declare sec public.tournament_secrets;
declare clean text := btrim(coalesce(p_pin, ''));
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select * into t from public.tournaments where slug = p_slug;
  if not found then raise exception 'tournament_gone'; end if;
  if t.finished_at is not null then raise exception 'tournament_finished'; end if;

  select * into sec from public.tournament_secrets where tournament_id = t.id;
  if not found or encode(sha256(convert_to(sec.salt || ':' || clean, 'UTF8')), 'hex') <> sec.scorer_pin_hash then
    raise exception 'invalid_pin';
  end if;

  insert into public.tournament_members (tournament_id, user_id, role, via_pin)
  values (t.id, auth.uid(), 'scorer', true)
  on conflict (tournament_id, user_id) do nothing;
  return t;
end $$;

create function set_offline_checkout(p_tournament uuid, p_device text, p_checkout boolean)
returns tournaments language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  if not public.is_tournament_super_admin(p_tournament) then raise exception 'not_allowed'; end if;
  select * into t from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'tournament_gone'; end if;
  if p_checkout then
    if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
    update public.tournaments set offline_device_id = p_device, offline_at = coalesce(offline_at, now())
    where id = p_tournament returning * into t;
  else
    update public.tournaments set offline_device_id = null, offline_at = null
    where id = p_tournament returning * into t;
  end if;
  return t;
end $$;

-- ---------- Scoring Functions ----------

-- Start: snapshots tournaments.format server-side; fails if already started, player busy in THIS tournament, or locked.
create function start_match(p_match uuid, p_device text, p_first smallint, p_order smallint[], p_swapped boolean, p_rev int)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare t public.tournaments;
begin
  if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
  select * into m from public.matches where id = p_match;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  t := public.assert_tournament_writable(m.tournament_id, p_device, false);

  perform pg_advisory_xact_lock(hashtext(m.tournament_id::text));
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;

  if m.status = 'ongoing' and m.device_id = p_device
     and (m.scorer_id is not distinct from auth.uid() or public.is_tournament_admin(m.tournament_id)) then
    return m; -- idempotent retry
  end if;
  if m.status <> 'ready' then raise exception 'already_started'; end if;

  if exists (
    select 1 from public.matches o
    where o.tournament_id = m.tournament_id
      and o.status = 'ongoing'
      and o.id <> m.id
      and array_remove(array[o.a1, o.a2, o.b1, o.b2], null) && array_remove(array[m.a1, m.a2, m.b1, m.b2], null)
  ) then
    raise exception 'player_busy';
  end if;

  update public.matches
  set status = 'ongoing',
      device_id = p_device,
      scorer_id = auth.uid(),
      first_side = p_first,
      server_order = p_order,
      swapped = p_swapped,
      format = t.format,
      points = '',
      sets = '[]'::jsonb,
      outcome = null,
      winner = null,
      finished_at = null,
      edited = false,
      edited_by = null,
      edited_at = null,
      rev = greatest(rev + 1, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Save: only from the holder's active session (bound to device_id + auth.uid()).
-- Keeps device_id while the end-of-match card is open so immediate Undo works; close_match clears it on exit.
create function save_score(p_match uuid, p_device text, p_rev int, p_points text, p_swapped boolean, p_sets jsonb, p_winner smallint)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);

  if m.device_id is null
     or m.device_id is distinct from p_device
     or m.status = 'ready'
     or m.edited
     or (m.scorer_id is distinct from auth.uid() and not public.is_tournament_admin(m.tournament_id)) then
    raise exception 'not_holder';
  end if;
  if p_rev <= m.rev then return m; end if;

  update public.matches
  set points = p_points,
      swapped = p_swapped,
      sets = case when p_winner is null then '[]'::jsonb else p_sets end,
      rev = p_rev,
      winner = p_winner,
      status = case when p_winner is null then 'ongoing' else 'done' end::public.match_status,
      outcome = case when p_winner is null then null else 'played' end::public.match_outcome,
      finished_at = case when p_winner is null then null else now() end
  where id = p_match
  returning * into m;
  return m;
end $$;

-- End early from the active scoring device: retired, default, walkover or cancelled.
-- Accepts status in ('ongoing', 'done') while device_id is still held so coalesced undo+end never deadlocks.
create function end_match(p_match uuid, p_device text, p_rev int, p_outcome match_outcome, p_winner smallint, p_sets jsonb)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  if p_outcome not in ('retired', 'default', 'walkover', 'cancelled') then
    raise exception 'invalid_outcome';
  end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);

  if m.device_id is null
     or m.device_id is distinct from p_device
     or m.status = 'ready'
     or (m.scorer_id is distinct from auth.uid() and not public.is_tournament_admin(m.tournament_id)) then
    raise exception 'not_holder';
  end if;

  update public.matches
  set status = 'done',
      outcome = p_outcome,
      winner = case when p_outcome = 'cancelled' then null else p_winner end,
      sets = case when p_outcome in ('walkover', 'cancelled') then '[]'::jsonb else p_sets end,
      rev = greatest(rev + 1, p_rev),
      device_id = null,
      edited = false,
      edited_by = auth.uid(),
      edited_at = now(),
      finished_at = now()
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Undo at 0-0: returns match to ready. Also accepts 'done' while device_id is still held
-- so rapid undo from match-winning point back to 0-0 cannot fail on coalesced queue writes.
create function release_match(p_match uuid, p_device text, p_rev int)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);

  if m.device_id is null
     or m.device_id is distinct from p_device
     or m.status = 'ready'
     or m.edited
     or (m.scorer_id is distinct from auth.uid() and not public.is_tournament_admin(m.tournament_id)) then
    raise exception 'not_holder';
  end if;

  update public.matches
  set status = 'ready',
      device_id = null,
      scorer_id = null,
      first_side = null,
      server_order = '{0,0}',
      format = null,
      points = '',
      sets = '[]'::jsonb,
      outcome = null,
      winner = null,
      finished_at = null,
      rev = greatest(rev + 1, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Called when leaving the end-of-match card ("Back to matches"): relinquishes device_id
-- so a scorer cannot rewrite a finished match later.
create function close_match(p_match uuid, p_device text)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  if m.status <> 'done' or m.device_id is distinct from p_device then return m; end if;

  update public.matches
  set device_id = null, rev = rev + 1
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Scorers and admins may record a walkover directly on an unstarted (ready) match.
create function record_walkover(p_match uuid, p_winner smallint, p_rev int, p_device text default null)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare t public.tournaments;
begin
  if p_winner not in (0, 1) then raise exception 'invalid_winner'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if public.tournament_role(m.tournament_id) is null then raise exception 'not_allowed'; end if;
  t := public.assert_tournament_writable(m.tournament_id, p_device, true);

  if m.status = 'done' and m.outcome = 'walkover' and m.winner = p_winner then return m; end if;
  if m.status <> 'ready' then raise exception 'already_started'; end if;

  update public.matches
  set status = 'done',
      outcome = 'walkover',
      winner = p_winner,
      format = t.format,
      sets = '[]'::jsonb,
      points = '',
      device_id = null,
      scorer_id = auth.uid(),
      edited = false,
      edited_by = auth.uid(),
      edited_at = now(),
      finished_at = now(),
      rev = greatest(rev + 1, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

-- ---------- Admin Match & Round Transactions ----------

create function takeover_match(p_match uuid, p_device text)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.is_tournament_admin(m.tournament_id) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);
  if m.status <> 'ongoing' then raise exception 'not_ongoing'; end if;

  update public.matches
  set device_id = p_device, scorer_id = auth.uid(), rev = rev + 1
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Reopen a finished point-scored match; enforces player_busy within the tournament.
create function reopen_match(p_match uuid, p_device text, p_points text)
returns matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare t public.tournaments;
begin
  if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
  select * into m from public.matches where id = p_match;
  if not found then raise exception 'match_gone'; end if;
  if not public.is_tournament_admin(m.tournament_id) then raise exception 'not_allowed'; end if;
  t := public.assert_tournament_writable(m.tournament_id, p_device, false);

  perform pg_advisory_xact_lock(hashtext(m.tournament_id::text));
  select * into m from public.matches where id = p_match for update;
  if m.status = 'ongoing' and m.device_id = p_device then return m; end if;
  if m.status <> 'done' or m.outcome = 'bye' then raise exception 'cannot_reopen'; end if;

  if exists (
    select 1 from public.matches o
    where o.tournament_id = m.tournament_id
      and o.status = 'ongoing'
      and o.id <> m.id
      and array_remove(array[o.a1, o.a2, o.b1, o.b2], null) && array_remove(array[m.a1, m.a2, m.b1, m.b2], null)
  ) then
    raise exception 'player_busy';
  end if;

  update public.matches
  set status = 'ongoing',
      device_id = p_device,
      scorer_id = auth.uid(),
      format = coalesce(format, t.format),
      first_side = coalesce(first_side, 0),
      points = coalesce(p_points, ''),
      sets = '[]'::jsonb,
      outcome = null,
      winner = null,
      edited = false,
      edited_by = auth.uid(),
      edited_at = now(),
      finished_at = null,
      rev = rev + 1
  where id = p_match
  returning * into m;
  return m;
end $$;

-- Atomic round creation: p_matches is a jsonb array of {id, position, a1, a2, b1, b2}.
create function create_round(p_tournament uuid, p_round int, p_matches jsonb, p_device text default null)
returns setof matches language plpgsql security definer set search_path = '' as $$
declare item jsonb;
declare b1_id uuid;
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(p_tournament, p_device, true);

  for item in select * from jsonb_array_elements(p_matches) loop
    b1_id := nullif(item->>'b1', '')::uuid;
    return query
    insert into public.matches (
      id, tournament_id, position, round, a1, a2, b1, b2, status, outcome, winner, finished_at
    ) values (
      coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid()),
      p_tournament,
      (item->>'position')::int,
      p_round,
      (item->>'a1')::uuid,
      nullif(item->>'a2', '')::uuid,
      b1_id,
      nullif(item->>'b2', '')::uuid,
      case when b1_id is null then 'done'::public.match_status else 'ready'::public.match_status end,
      case when b1_id is null then 'bye'::public.match_outcome else null end,
      case when b1_id is null then 0::smallint else null end,
      case when b1_id is null then now() else null end
    )
    on conflict (id) do update set position = excluded.position
    returning *;
  end loop;
end $$;

-- Atomic singles full round robin: replaces existing matches only when none are ongoing.
create function create_round_robin(p_tournament uuid, p_matches jsonb, p_device text default null)
returns setof matches language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
declare item jsonb;
declare b1_id uuid;
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'not_allowed'; end if;
  t := public.assert_tournament_writable(p_tournament, p_device, true);
  if t.kind <> 'singles' then raise exception 'singles_only'; end if;
  if exists (select 1 from public.matches where tournament_id = p_tournament and status = 'ongoing') then
    raise exception 'match_ongoing';
  end if;

  delete from public.matches where tournament_id = p_tournament;

  for item in select * from jsonb_array_elements(p_matches) loop
    b1_id := nullif(item->>'b1', '')::uuid;
    return query
    insert into public.matches (
      id, tournament_id, position, round, a1, b1, status, outcome, winner, finished_at
    ) values (
      coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid()),
      p_tournament,
      (item->>'position')::int,
      (item->>'round')::int,
      (item->>'a1')::uuid,
      b1_id,
      case when b1_id is null then 'done'::public.match_status else 'ready'::public.match_status end,
      case when b1_id is null then 'bye'::public.match_outcome else null end,
      case when b1_id is null then 0::smallint else null end,
      case when b1_id is null then now() else null end
    )
    returning *;
  end loop;
end $$;

-- Atomic lineup swap / manual match / doubles split-bye save.
create function save_lineup(
  p_tournament uuid,
  p_upserts jsonb,
  p_deletes uuid[] default '{}',
  p_unaway uuid[] default '{}',
  p_device text default null
) returns setof matches language plpgsql security definer set search_path = '' as $$
declare item jsonb;
declare m_id uuid;
declare b1_id uuid;
declare cur public.matches;
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(p_tournament, p_device, true);

  if cardinality(p_unaway) > 0 then
    update public.tournament_players
    set away = false
    where tournament_id = p_tournament and player_id = any(p_unaway);
  end if;

  if cardinality(p_deletes) > 0 then
    if exists (
      select 1 from public.matches
      where tournament_id = p_tournament and id = any(p_deletes) and status <> 'ready' and outcome is distinct from 'bye'
    ) then
      raise exception 'already_started';
    end if;
    delete from public.matches where tournament_id = p_tournament and id = any(p_deletes);
  end if;

  for item in select * from jsonb_array_elements(p_upserts) loop
    m_id := coalesce(nullif(item->>'id', '')::uuid, gen_random_uuid());
    b1_id := nullif(item->>'b1', '')::uuid;
    select * into cur from public.matches where id = m_id for update;
    if found and (cur.tournament_id <> p_tournament or (cur.status <> 'ready' and cur.outcome is distinct from 'bye')) then
      raise exception 'already_started';
    end if;

    return query
    insert into public.matches (
      id, tournament_id, position, round, a1, a2, b1, b2, status, outcome, winner, finished_at, rev
    ) values (
      m_id,
      p_tournament,
      (item->>'position')::int,
      nullif(item->>'round', '')::int,
      (item->>'a1')::uuid,
      nullif(item->>'a2', '')::uuid,
      b1_id,
      nullif(item->>'b2', '')::uuid,
      case when b1_id is null then 'done'::public.match_status else 'ready'::public.match_status end,
      case when b1_id is null then 'bye'::public.match_outcome else null end,
      case when b1_id is null then 0::smallint else null end,
      case when b1_id is null then now() else null end,
      case when found then cur.rev + 1 else 0 end
    )
    on conflict (id) do update set
      position = excluded.position,
      round = excluded.round,
      a1 = excluded.a1,
      a2 = excluded.a2,
      b1 = excluded.b1,
      b2 = excluded.b2,
      status = excluded.status,
      outcome = excluded.outcome,
      winner = excluded.winner,
      points = '',
      sets = '[]'::jsonb,
      first_side = null,
      format = null,
      device_id = null,
      scorer_id = null,
      edited = false,
      finished_at = case when excluded.status = 'done' then now() else null end,
      rev = public.matches.rev + 1
    returning *;
  end loop;
end $$;

-- ---------- Public QR Endpoint Helper ----------

-- Returns strictly sanitized data only when is_public = true:
-- never exposes full last_name, level, ratings, reclub_user_id, device_id or scorer_id.
create function last_initials(p_last text) returns text language sql immutable set search_path = '' as $$
  select coalesce(
    string_agg(upper(left(w, 1)), ''),
    ''
  )
  from regexp_split_to_table(btrim(coalesce(p_last, '')), '[[:space:]-]+') as w
  where w <> ''
$$;

create function get_public_tournament(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.tournaments;
begin
  select * into t from public.tournaments where slug = p_slug and is_public = true;
  if not found then return null; end if;

  return jsonb_build_object(
    'tournament', jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'name', t.name,
      'kind', t.kind,
      'format', t.format,
      'finished_at', t.finished_at,
      'updated_at', t.updated_at
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'last_initials', public.last_initials(p.last_name),
        'nickname', p.nickname,
        'removed', (p.removed_at is not null)
      ) order by p.created_at, p.id)
      from public.players p
      where p.id in (
        select tp.player_id from public.tournament_players tp where tp.tournament_id = t.id
        union
        select u.pid from public.matches m
        cross join lateral unnest(array[m.a1, m.a2, m.b1, m.b2]) as u(pid)
        where m.tournament_id = t.id and u.pid is not null
      )
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'position', m.position,
        'round', m.round,
        'a1', m.a1,
        'a2', m.a2,
        'b1', m.b1,
        'b2', m.b2,
        'status', m.status,
        'outcome', m.outcome,
        'winner', m.winner,
        'format', m.format,
        'first_side', m.first_side,
        'points', m.points,
        'sets', m.sets,
        'rev', m.rev
      ) order by m.position)
      from public.matches m
      where m.tournament_id = t.id
    ), '[]'::jsonb)
  );
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on function public.get_public_tournament(text) to anon, authenticated;

-- ---------- Live Updates (Sanitized Broadcast) ----------

-- Redacts bearer device_id (hashing to md5 so holders can still detect takeover without leaking the token)
-- and strips scorer_id before broadcasting match changes.
create function broadcast_match() returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.matches;
declare o public.matches;
declare tid uuid := coalesce(new.tournament_id, old.tournament_id);
begin
  if tg_op <> 'DELETE' then
    n := new;
    n.device_id := case when n.device_id is null then null else md5(n.device_id) end;
    n.scorer_id := null;
  end if;
  if tg_op <> 'INSERT' then
    o := old;
    o.device_id := case when o.device_id is null then null else md5(o.device_id) end;
    o.scorer_id := null;
  end if;
  perform realtime.broadcast_changes('tournament:' || tid::text, tg_op, tg_op, tg_table_name, tg_table_schema, n, o);
  return null;
end $$;

create function broadcast_tournament() returns trigger language plpgsql security definer set search_path = '' as $$
declare n public.tournaments;
declare o public.tournaments;
declare tid uuid := coalesce(new.id, old.id);
begin
  if tg_op <> 'DELETE' then
    n := new;
    n.offline_device_id := case when n.offline_device_id is null then null else md5(n.offline_device_id) end;
  end if;
  if tg_op <> 'INSERT' then
    o := old;
    o.offline_device_id := case when o.offline_device_id is null then null else md5(o.offline_device_id) end;
  end if;
  perform realtime.broadcast_changes('tournament:' || tid::text, tg_op, tg_op, tg_table_name, tg_table_schema, n, o);
  return null;
end $$;

create function broadcast_tournament_entry() returns trigger language plpgsql security definer set search_path = '' as $$
declare tid uuid := coalesce(new.tournament_id, old.tournament_id);
begin
  perform realtime.broadcast_changes('tournament:' || tid::text, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  return null;
end $$;

create function broadcast_player() returns trigger language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.id, old.id);
declare cid uuid := coalesce(new.club_id, old.club_id);
declare tid uuid;
begin
  if cid is not null then
    perform realtime.broadcast_changes('club:' || cid::text, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end if;
  for tid in
    select distinct tp.tournament_id
    from public.tournament_players tp
    join public.tournaments t on t.id = tp.tournament_id
    where tp.player_id = pid and t.finished_at is null
  loop
    perform realtime.broadcast_changes('tournament:' || tid::text, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end loop;
  return null;
end $$;

create trigger broadcast after insert or update or delete on matches
  for each row execute function broadcast_match();
create trigger broadcast after update or delete on tournaments
  for each row execute function broadcast_tournament();
create trigger broadcast after insert or update or delete on tournament_players
  for each row execute function broadcast_tournament_entry();
create trigger broadcast after insert or update or delete on players
  for each row execute function broadcast_player();

create policy "members follow scoped topics" on realtime.messages for select to authenticated
  using (
    (realtime.topic() like 'tournament:%'
      and substring(realtime.topic() from 12) ~ '^[0-9a-fA-F-]{36}$'
      and public.tournament_role((substring(realtime.topic() from 12))::uuid) is not null)
    or
    (realtime.topic() like 'club:%'
      and substring(realtime.topic() from 6) ~ '^[0-9a-fA-F-]{36}$'
      and public.club_role((substring(realtime.topic() from 6))::uuid) is not null)
  );
