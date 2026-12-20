-- A player can be in several clubs, and results from all of them count in match-making.
--
-- Every club keeps its own card for a player (name, nickname, level, removed or not), so one club never edits another
-- club's list. person_id says which cards are the same person. Nothing else about players, entries, matches, Offline
-- mode or the public page changes.
--
-- "Scope" below is where a player belongs: a club, or the owner of tournaments without a club. p_owner only matters
-- when p_club is null.

-- ---------- Who is who ----------

alter table public.players add column person_id uuid not null default gen_random_uuid(); -- different for every existing row
create index players_person on public.players (person_id);
-- The same person is in a club at most once, counting removed players
create unique index players_person_per_club on public.players (club_id, person_id) where club_id is not null;
create unique index players_person_per_owner on public.players (owner_id, person_id) where club_id is null;

-- Linking gives access to someone's results, so person_id is readable but only the functions below may set it.
-- Everything else about a player is still written directly, as decided by the policies in 0001_init.sql.
revoke insert, update on public.players from authenticated;
grant
  insert (id, club_id, owner_id, first_name, last_name, nickname, level, reclub_user_id, removed_at, created_at, updated_at),
  update (id, club_id, owner_id, first_name, last_name, nickname, level, reclub_user_id, removed_at, created_at, updated_at)
  on public.players to authenticated;

-- A code lets the organizer of another club add this player, without either club seeing the other's list.
create table public.player_codes (
  player_id uuid primary key references public.players on delete cascade,
  code text not null unique,
  expires_at timestamptz not null
);
alter table public.player_codes enable row level security; -- no policies: only the functions below look in here
revoke all on public.player_codes from anon, authenticated;

-- ---------- Adding and linking ----------

-- The code of one player, valid for 7 days from now. Asking again within that time gives the same code.
create function public.share_player(p_player uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare p public.players;
declare fresh text;
begin
  select * into p from public.players where id = p_player;
  if not found or public.can_write_player(p.club_id, p.owner_id) is not true then raise exception 'not_allowed'; end if;

  -- 8 characters people can type (no 0/o, 1/i/l), from the random bytes of a uuid
  select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + get_byte(r.b, i) % 31, 1), '') into fresh
  from (select uuid_send(gen_random_uuid()) as b) r, unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as i;

  insert into public.player_codes as pc (player_id, code, expires_at) values (p_player, fresh, now() + interval '7 days')
  on conflict (player_id) do update
    set code = case when pc.expires_at > now() then pc.code else excluded.code end, expires_at = excluded.expires_at
  returning pc.code into fresh;
  return fresh;
end $$;

-- People the caller has in their other clubs (or tournaments without a club) who aren't in this scope yet.
create function public.addable_players(p_club uuid, p_owner uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if public.can_write_player(p_club, p_owner) is not true then raise exception 'not_allowed'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) - 'person_id' order by lower(x.first_name), lower(x.last_name), x.id)
    from (
      select distinct on (p.person_id) p.person_id, p.id, p.first_name, p.last_name, p.nickname, p.level,
        array_remove(array_agg(c.name) over (partition by p.person_id), null) as clubs
      from public.players p
      left join public.clubs c on c.id = p.club_id
      where p.removed_at is null
        and (
          p.club_id in (select cm.club_id from public.club_members cm where cm.user_id = me and cm.role in ('super_admin', 'admin'))
          or (p.club_id is null and p.owner_id = me)
        )
        and not exists (
          select 1 from public.players h
          where h.person_id = p.person_id and h.removed_at is null
            and case when p_club is not null then h.club_id = p_club else h.club_id is null and h.owner_id = p_owner end
        )
      order by p.person_id, p.created_at, p.id
    ) x
  ), '[]'::jsonb);
end $$;

-- Brings someone from another club into this scope. They come from p_code, or from p_player when the caller runs that
-- club too. p_as links them to a player who is already here; otherwise they get a card of their own.
-- Returns {"player": row}. When someone here has the same name it returns {"same": {...}} and changes nothing, so the
-- caller can ask: then p_as means "that is them" and p_new means "somebody else".
create function public.add_linked_player(
  p_club uuid, p_owner uuid, p_player uuid default null, p_code text default null, p_as uuid default null, p_new boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare src public.players; -- the person, as the other club knows them
declare cur public.players; -- the same person here
begin
  if public.can_write_player(p_club, p_owner) is not true then raise exception 'not_allowed'; end if;

  if p_code is not null then
    select p.* into src from public.player_codes pc join public.players p on p.id = pc.player_id
    where pc.code = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g') and pc.expires_at > now();
    if not found then raise exception 'invalid_code'; end if;
  else
    select * into src from public.players where id = p_player;
    if not found or public.can_write_player(src.club_id, src.owner_id) is not true then raise exception 'not_allowed'; end if;
  end if;

  select * into cur from public.players h
  where h.person_id = src.person_id
    and case when p_club is not null then h.club_id = p_club else h.club_id is null and h.owner_id = p_owner end;
  if found then
    if p_as is not null and p_as <> cur.id then raise exception 'player_twice'; end if;
    if cur.removed_at is null then raise exception 'already_here'; end if;
    update public.players set removed_at = null where id = cur.id returning * into cur; -- was here before: welcome back
    return jsonb_build_object('player', to_jsonb(cur));
  end if;

  if p_as is not null then
    select * into cur from public.players h
    where h.id = p_as and h.removed_at is null
      and case when p_club is not null then h.club_id = p_club else h.club_id is null and h.owner_id = p_owner end;
    if not found then raise exception 'player_gone'; end if;
    begin -- whoever was linked to the player here comes along
      update public.players set person_id = src.person_id where person_id = cur.person_id;
    exception when unique_violation then raise exception 'player_twice';
    end;
    update public.players set level = coalesce(level, src.level) where id = cur.id returning * into cur;
    return jsonb_build_object('player', to_jsonb(cur));
  end if;

  if not p_new then
    select * into cur from public.players h
    where h.removed_at is null
      and case when p_club is not null then h.club_id = p_club else h.club_id is null and h.owner_id = p_owner end
      and lower(btrim(h.first_name || ' ' || h.last_name)) = lower(btrim(src.first_name || ' ' || src.last_name))
    order by h.created_at, h.id limit 1;
    if found then
      return jsonb_build_object('same', jsonb_build_object('id', cur.id, 'first_name', cur.first_name, 'last_name', cur.last_name));
    end if;
  end if;

  insert into public.players (club_id, owner_id, first_name, last_name, nickname, level, person_id)
  values (p_club, case when p_club is null then p_owner else auth.uid() end, src.first_name, src.last_name, src.nickname, src.level, src.person_id)
  returning * into cur;
  return jsonb_build_object('player', to_jsonb(cur));
exception when unique_violation then raise exception 'already_here'; -- two organizers added the same person at once
end $$;

-- "That isn't the same person after all": from now on this card only has its own club's results.
create function public.unlink_player(p_player uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.players;
begin
  select * into p from public.players where id = p_player;
  if not found or public.can_write_player(p.club_id, p.owner_id) is not true then raise exception 'not_allowed'; end if;
  update public.players set person_id = gen_random_uuid() where id = p_player;
end $$;

-- ---------- Results from elsewhere ----------

-- What this scope's players did in their other clubs: their own matches from finished tournaments, and nothing else.
-- They come back under the id they have here. Other people get their person_id and a starting level, which ratings need;
-- their names, and those of the club and tournament, are only there if the caller is in that club.
create function public.linked_history(p_club uuid, p_owner uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if public.can_write_player(p_club, p_owner) is not true then raise exception 'not_allowed'; end if;
  return (
    with cards as ( -- our players' cards elsewhere
      select o.id, h.id as here, o.club_id, case when o.club_id is null then o.owner_id end as owner_id
      from public.players h
      join public.players o on o.person_id = h.person_id and o.id <> h.id
      where case when p_club is not null then h.club_id = p_club else h.club_id is null and h.owner_id = p_owner end
    ), scopes as (
      select s.club_id, s.owner_id, c.name as club,
        coalesce(s.owner_id = me, false) or exists (select 1 from public.club_members cm where cm.club_id = s.club_id and cm.user_id = me) as mine
      from (select distinct club_id, owner_id from cards) s
      left join public.clubs c on c.id = s.club_id
    ), found as (
      select m.id, m.position, m.round, m.outcome, m.winner, m.sets, m.finished_at, m.a1, m.a2, m.b1, m.b2,
        case when s.mine then t.name end as tournament, case when s.mine then s.club end as club
      from scopes s
      join public.tournaments t on t.finished_at is not null
        and (t.club_id = s.club_id or (s.club_id is null and t.club_id is null and t.owner_id = s.owner_id))
      join public.matches m on m.tournament_id = t.id and m.status = 'done' and m.outcome not in ('bye', 'cancelled')
      where exists (select 1 from cards k where k.id in (m.a1, m.a2, m.b1, m.b2))
    ), people as (
      select p.id, coalesce(k.here, p.person_id) as known_as, k.here is null as other, p.level, s.mine, p.first_name, p.last_name, p.nickname
      from (select distinct u.id from found f cross join lateral unnest(array[f.a1, f.a2, f.b1, f.b2]) as u(id) where u.id is not null) i
      join public.players p on p.id = i.id
      left join cards k on k.id = p.id
      left join scopes s on s.club_id = p.club_id or (p.club_id is null and s.club_id is null and s.owner_id = p.owner_id)
    )
    select jsonb_build_object(
      'links', coalesce((
        select jsonb_agg(jsonb_build_object('player', k.here, 'club', case when s.mine then s.club end, 'own', s.mine and s.club_id is null) order by k.here, s.club)
        from cards k join scopes s on s.club_id = k.club_id or (k.club_id is null and s.club_id is null and s.owner_id = k.owner_id)
      ), '[]'::jsonb),
      'players', coalesce((
        select jsonb_agg(to_jsonb(x) order by x.id)
        from (
          select distinct on (known_as) known_as as id, level,
            case when mine then first_name end as first_name, case when mine then last_name end as last_name, case when mine then nickname end as nickname
          from people where other
          order by known_as, mine desc nulls last, level is null, id
        ) x
      ), '[]'::jsonb),
      'matches', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', f.id, 'position', f.position, 'round', f.round, 'outcome', f.outcome, 'winner', f.winner, 'sets', f.sets,
          'finished_at', f.finished_at, 'tournament', f.tournament, 'club', f.club,
          'a', array_remove(array[a1.known_as, a2.known_as], null), 'b', array_remove(array[b1.known_as, b2.known_as], null)
        ) order by f.finished_at, f.id)
        from found f
        join people a1 on a1.id = f.a1
        left join people a2 on a2.id = f.a2
        join people b1 on b1.id = f.b1
        left join people b2 on b2.id = f.b2
      ), '[]'::jsonb)
    )
  );
end $$;

revoke execute on function public.share_player(uuid) from public, anon;
revoke execute on function public.addable_players(uuid, uuid) from public, anon;
revoke execute on function public.add_linked_player(uuid, uuid, uuid, text, uuid, boolean) from public, anon;
revoke execute on function public.unlink_player(uuid) from public, anon;
revoke execute on function public.linked_history(uuid, uuid) from public, anon;
grant execute on function public.share_player(uuid) to authenticated;
grant execute on function public.addable_players(uuid, uuid) to authenticated;
grant execute on function public.add_linked_player(uuid, uuid, uuid, text, uuid, boolean) to authenticated;
grant execute on function public.unlink_player(uuid) to authenticated;
grant execute on function public.linked_history(uuid, uuid) to authenticated;
