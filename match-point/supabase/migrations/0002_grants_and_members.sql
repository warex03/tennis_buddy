-- Follow-up to 0001_init.sql. Adds nothing to the scoring rules; it makes the schema reachable and manageable.
--
-- 1. Table grants. Supabase no longer grants new public tables to the API roles by itself
--    (default for new projects since May 2026, for every project since October 30, 2026:
--    https://supabase.com/changelog/45329). Without these, every read and write fails with "permission denied"
--    before row level security is even looked at. What a person may see or change is still decided by the
--    policies in 0001_init.sql.
-- 2. Members by email. club_members and tournament_members only hold user ids, and auth.users can't be read from
--    the browser, so an owner had no way to add an admin or to see who is who.

-- ---------- Grants ----------

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.clubs, public.club_members, public.tournaments, public.tournament_members,
  public.players, public.tournament_players, public.matches
  to authenticated;
grant select on public.match_edits to authenticated; -- append-only: written by the audit trigger alone

-- Nobody reads PIN hashes, and signed-out visitors only ever use get_public_tournament().
revoke all on public.tournament_secrets from anon, authenticated;
revoke all on
  public.clubs, public.club_members, public.tournaments, public.tournament_members,
  public.players, public.tournament_players, public.matches, public.match_edits
  from anon;

-- ---------- Members ----------

-- Pass either a club or a standalone tournament. Owners only, because it shows email addresses.
create function public.list_members(p_club uuid default null, p_tournament uuid default null)
returns table (user_id uuid, email text, role public.member_role, via_pin boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_club is not null then
    if not public.is_club_super_admin(p_club) then raise exception 'not_allowed'; end if;
    return query
      select cm.user_id, u.email::text, cm.role, false, cm.created_at
      from public.club_members cm join auth.users u on u.id = cm.user_id
      where cm.club_id = p_club
      order by cm.created_at, cm.user_id;
  else
    if not public.is_tournament_super_admin(p_tournament) then raise exception 'not_allowed'; end if;
    return query
      select tm.user_id, u.email::text, tm.role, tm.via_pin, tm.created_at
      from public.tournament_members tm join auth.users u on u.id = tm.user_id
      where tm.tournament_id = p_tournament
      order by tm.via_pin, tm.created_at, tm.user_id;
  end if;
end $$;

-- Adds someone who has signed in at least once, or changes their role. Removing someone is a plain delete (RLS).
create function public.add_member(p_email text, p_role public.member_role, p_club uuid default null, p_tournament uuid default null)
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
    insert into public.tournament_members (tournament_id, user_id, role, via_pin) values (p_tournament, uid, p_role, false)
    on conflict (tournament_id, user_id) do update set role = excluded.role, via_pin = false;
  end if;
end $$;

revoke execute on function public.list_members(uuid, uuid) from public, anon;
revoke execute on function public.add_member(text, public.member_role, uuid, uuid) from public, anon;
grant execute on function public.list_members(uuid, uuid) to authenticated;
grant execute on function public.add_member(text, public.member_role, uuid, uuid) to authenticated;
