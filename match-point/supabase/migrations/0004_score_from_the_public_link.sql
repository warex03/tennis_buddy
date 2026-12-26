-- Anyone with a tournament's public link can follow it and score its matches. No PIN and no account.
--
-- 1. Scoring: the functions scorers use now ask can_score() instead of tournament_role(). That is a member, or anybody
--    while the public link is on. Link scorers get no role and no membership, so row level security keeps showing them
--    nothing. All they can read is get_public_tournament(), without last names, levels, ratings or device ids.
-- 2. One device scores a match, for as long as it is online. It checks in every 15 seconds; 45 seconds after the last
--    sign of life anyone who can score may carry on. Admins can still take over at any time.
-- 3. PINs are gone, along with everyone who joined with one. They can use the public link instead. A tournament whose
--    public link is off is for its members only.
--
-- Run it before deploying the app version that uses it.

-- ---------- Who may score ----------

create function public.can_score(p_tournament uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    public.tournament_role(p_tournament) is not null
    or exists (select 1 from public.tournaments t where t.id = p_tournament and t.is_public)
  )
$$;

-- Strangers can call these functions now, so nothing they send may be huge or break the match for everyone else.
alter table public.matches
  add constraint matches_sets_short check (length(sets::text) <= 2000),
  add constraint matches_device_short check (length(device_id) <= 200);

-- The next rev of a match: what the device asks for, but never so high that the number runs out.
create function public.next_rev(p_current int, p_asked int)
returns int language sql immutable set search_path = '' as $$
  select least(greatest(p_current + 1, p_asked), p_current + 10000)
$$;

-- ---------- Who is scoring right now ----------

-- The last sign of life from the device that holds a match. Kept out of matches, because every change there is
-- broadcast to everyone who follows the tournament.
create table public.match_scoring (
  match_id uuid primary key references public.matches on delete cascade,
  seen_at timestamptz not null
);
alter table public.match_scoring enable row level security; -- no policies: only the functions below look in here
revoke all on public.match_scoring from anon, authenticated;

create function public.scored_now(m public.matches)
returns boolean language sql stable security definer set search_path = '' as $$
  select m.status = 'ongoing' and exists (
    select 1 from public.match_scoring s where s.match_id = m.id and s.seen_at > now() - interval '45 seconds'
  )
$$;

-- Starting, taking over, reopening and every saved point count as a sign of life.
create function public.saw_scorer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.match_scoring (match_id, seen_at) values (new.id, now())
  on conflict (match_id) do update set seen_at = excluded.seen_at;
  return null;
end $$;
create trigger saw_scorer after insert or update on public.matches
  for each row when (new.status = 'ongoing') execute function public.saw_scorer();

-- The scoring screen calls this every 15 seconds, and once with p_here = false when someone walks away from a running
-- match, so the next person doesn't have to wait. The answer is whether the match still belongs to this device.
create function public.still_scoring(p_match uuid, p_device text, p_here boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if not found then return false; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  if m.device_id is null
     or m.device_id is distinct from p_device
     or (m.scorer_id is distinct from auth.uid() and not public.is_tournament_admin(m.tournament_id)) then
    return false;
  end if;

  if not p_here then
    delete from public.match_scoring where match_id = p_match;
  elsif m.status = 'ongoing' then
    insert into public.match_scoring (match_id, seen_at) values (p_match, now())
    on conflict (match_id) do update set seen_at = excluded.seen_at;
  end if;
  return true;
end $$;

-- For the page of a match another device holds.
create function public.is_being_scored(p_match uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  return public.scored_now(m);
end $$;

-- Admins take over whenever they want. Everyone else waits until the other device has gone quiet.
create or replace function public.takeover_match(p_match uuid, p_device text)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);
  if m.status <> 'ongoing' then raise exception 'not_ongoing'; end if;
  if m.device_id = p_device and m.scorer_id = auth.uid() then return m; end if; -- an earlier try got through
  if public.scored_now(m) and not public.is_tournament_admin(m.tournament_id) then raise exception 'being_scored'; end if;

  update public.matches
  set device_id = p_device, scorer_id = auth.uid(), rev = rev + 1
  where id = p_match
  returning * into m;
  return m;
end $$;

-- ---------- Scoring ----------

-- The same functions as in 0001_init.sql, except that they ask can_score() and next_rev(). A repeated end_match or
-- release_match now gets the same answer again, because a link scorer's device can't look the match up itself.

create or replace function public.start_match(p_match uuid, p_device text, p_first smallint, p_order smallint[], p_swapped boolean, p_rev int)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare t public.tournaments;
begin
  if btrim(coalesce(p_device, '')) = '' then raise exception 'invalid_device'; end if;
  select * into m from public.matches where id = p_match;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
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
      rev = public.next_rev(rev, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

create or replace function public.save_score(p_match uuid, p_device text, p_rev int, p_points text, p_swapped boolean, p_sets jsonb, p_winner smallint)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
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
      rev = public.next_rev(rev, p_rev),
      winner = p_winner,
      status = case when p_winner is null then 'ongoing' else 'done' end::public.match_status,
      outcome = case when p_winner is null then null else 'played' end::public.match_outcome,
      finished_at = case when p_winner is null then null else now() end
  where id = p_match
  returning * into m;
  return m;
end $$;

create or replace function public.end_match(p_match uuid, p_device text, p_rev int, p_outcome public.match_outcome, p_winner smallint, p_sets jsonb)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare won smallint := case when p_outcome = 'cancelled' then null else p_winner end;
begin
  if p_outcome not in ('retired', 'default', 'walkover', 'cancelled') then
    raise exception 'invalid_outcome';
  end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);

  if m.status = 'done' and m.device_id is null and m.outcome = p_outcome and m.winner is not distinct from won then
    return m; -- an earlier try got through
  end if;
  if m.device_id is null
     or m.device_id is distinct from p_device
     or m.status = 'ready'
     or (m.scorer_id is distinct from auth.uid() and not public.is_tournament_admin(m.tournament_id)) then
    raise exception 'not_holder';
  end if;

  update public.matches
  set status = 'done',
      outcome = p_outcome,
      winner = won,
      sets = case when p_outcome in ('walkover', 'cancelled') then '[]'::jsonb else p_sets end,
      rev = public.next_rev(rev, p_rev),
      device_id = null,
      edited = false,
      edited_by = auth.uid(),
      edited_at = now(),
      finished_at = now()
  where id = p_match
  returning * into m;
  return m;
end $$;

create or replace function public.release_match(p_match uuid, p_device text, p_rev int)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  perform public.assert_tournament_writable(m.tournament_id, p_device, false);

  if m.status = 'ready' then return m; end if; -- an earlier try got through
  if m.device_id is null
     or m.device_id is distinct from p_device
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
      rev = public.next_rev(rev, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

create or replace function public.close_match(p_match uuid, p_device text)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
  if m.status <> 'done' or m.device_id is distinct from p_device then
    if m.device_id is distinct from p_device then m.device_id := md5(m.device_id); end if; -- someone else's: never show it
    return m;
  end if;

  update public.matches
  set device_id = null, rev = rev + 1
  where id = p_match
  returning * into m;
  return m;
end $$;

create or replace function public.record_walkover(p_match uuid, p_winner smallint, p_rev int, p_device text default null)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare m public.matches;
declare t public.tournaments;
begin
  if p_winner not in (0, 1) then raise exception 'invalid_winner'; end if;
  select * into m from public.matches where id = p_match for update;
  if not found then raise exception 'match_gone'; end if;
  if not public.can_score(m.tournament_id) then raise exception 'not_allowed'; end if;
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
      rev = public.next_rev(rev, p_rev)
  where id = p_match
  returning * into m;
  return m;
end $$;

-- ---------- What the link shows ----------

-- The public page reads this, and so does the app on a device that only has the link. Device ids are hashed, the way
-- Broadcast sends them: a device recognises its own match, and nobody learns the id that holds one.
create or replace function public.get_public_tournament(p_slug text)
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
      'is_public', t.is_public,
      'offline_device_id', md5(t.offline_device_id),
      'finished_at', t.finished_at,
      'created_at', t.created_at,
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
        'tournament_id', m.tournament_id,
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
        'server_order', m.server_order,
        'swapped', m.swapped,
        'points', m.points,
        'sets', m.sets,
        'rev', m.rev,
        'edited', m.edited,
        'finished_at', m.finished_at,
        'device_id', md5(m.device_id),
        'scored_now', public.scored_now(m)
      ) order by m.position)
      from public.matches m
      where m.tournament_id = t.id
    ), '[]'::jsonb)
  );
end $$;

-- ---------- Live updates ----------

-- Link scorers follow tournament:<id> too, so full player rows move to roster:<id>, which is for members only.
create or replace function public.broadcast_player()
returns trigger language plpgsql security definer set search_path = '' as $$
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
    perform realtime.broadcast_changes('roster:' || tid::text, tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  end loop;
  return null;
end $$;

drop policy "members follow scoped topics" on realtime.messages;
create policy "people follow scoped topics" on realtime.messages for select to authenticated
  using (
    (realtime.topic() like 'tournament:%'
      and substring(realtime.topic() from 12) ~ '^[0-9a-fA-F-]{36}$'
      and public.can_score((substring(realtime.topic() from 12))::uuid))
    or
    (realtime.topic() like 'roster:%'
      and substring(realtime.topic() from 8) ~ '^[0-9a-fA-F-]{36}$'
      and public.tournament_role((substring(realtime.topic() from 8))::uuid) is not null)
    or
    (realtime.topic() like 'club:%'
      and substring(realtime.topic() from 6) ~ '^[0-9a-fA-F-]{36}$'
      and public.club_role((substring(realtime.topic() from 6))::uuid) is not null)
  );

-- ---------- No more PINs ----------

drop function public.set_tournament_pin(uuid, text, boolean);
drop function public.join_tournament_with_pin(text, text);
drop function public.list_members(uuid, uuid); -- its answer has one column less
drop table public.tournament_secrets;
alter table public.tournaments drop column has_scorer_pin;
delete from public.tournament_members where via_pin;
alter table public.tournament_members drop column via_pin;

create or replace function public.bootstrap_tournament_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.club_id is null and new.owner_id is not null then
    insert into public.tournament_members (tournament_id, user_id, role)
    values (new.id, new.owner_id, 'super_admin')
    on conflict (tournament_id, user_id) do nothing;
  end if;
  return new;
end $$;

create function public.list_members(p_club uuid default null, p_tournament uuid default null)
returns table (user_id uuid, email text, role public.member_role, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_club is not null then
    if not public.is_club_super_admin(p_club) then raise exception 'not_allowed'; end if;
    return query
      select cm.user_id, u.email::text, cm.role, cm.created_at
      from public.club_members cm join auth.users u on u.id = cm.user_id
      where cm.club_id = p_club
      order by cm.created_at, cm.user_id;
  else
    if not public.is_tournament_super_admin(p_tournament) then raise exception 'not_allowed'; end if;
    return query
      select tm.user_id, u.email::text, tm.role, tm.created_at
      from public.tournament_members tm join auth.users u on u.id = tm.user_id
      where tm.tournament_id = p_tournament
      order by tm.created_at, tm.user_id;
  end if;
end $$;

create or replace function public.add_member(p_email text, p_role public.member_role, p_club uuid default null, p_tournament uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if p_club is not null then
    if not public.is_club_super_admin(p_club) then raise exception 'not_allowed'; end if;
  elsif not public.is_tournament_super_admin(p_tournament) then
    raise exception 'not_allowed';
  end if;

  select u.id into uid from auth.users u
  where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null
  limit 1;
  if uid is null then raise exception 'no_account'; end if;
  if uid = auth.uid() then raise exception 'own_role'; end if;

  if p_club is not null then
    insert into public.club_members (club_id, user_id, role) values (p_club, uid, p_role)
    on conflict (club_id, user_id) do update set role = excluded.role;
  else
    insert into public.tournament_members (tournament_id, user_id, role) values (p_tournament, uid, p_role)
    on conflict (tournament_id, user_id) do update set role = excluded.role;
  end if;
end $$;

-- ---------- Who may call what ----------

revoke execute on function public.scored_now(public.matches) from public, anon, authenticated;
revoke execute on function public.saw_scorer() from public, anon, authenticated;
revoke execute on function public.next_rev(int, int) from public, anon;
revoke execute on function public.can_score(uuid) from public, anon;
revoke execute on function public.still_scoring(uuid, text, boolean) from public, anon;
revoke execute on function public.is_being_scored(uuid) from public, anon;
revoke execute on function public.list_members(uuid, uuid) from public, anon;
grant execute on function public.can_score(uuid) to authenticated;
grant execute on function public.still_scoring(uuid, text, boolean) to authenticated;
grant execute on function public.is_being_scored(uuid) to authenticated;
grant execute on function public.list_members(uuid, uuid) to authenticated;
