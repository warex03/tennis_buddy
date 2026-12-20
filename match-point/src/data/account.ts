// Things that only make sense with a connection: PINs, joining, members. They ask the server directly
// instead of going through the outbox, so a PIN or an email never waits on this device.
import { db, serverTables } from './db';
import { hasSession } from './auth';
import { Refused, Unreachable, ask } from './errors';
import { pinSchema, readTournament, slugSchema } from './schemas';
import { putTournament, putTournamentMember } from './store';
import { patience, sb } from './supabase';
import type { Role, TournamentRow } from './types';

type Raw = Record<string, unknown>;

/** "https://…/join/sat-open-k3f9" or "sat-open-k3f9" → the code. */
export const codeFrom = (text: string): string | null => { const s = text.trim().replace(/[?#].*$/, '').replace(/\/+$/, ''), r = slugSchema.safeParse(s.slice(s.lastIndexOf('/') + 1)); return r.success ? r.data : null };

/** Signs in anonymously if nobody is signed in here, then joins as a scorer. Returns the tournament's id. */
export async function joinWithPin(code: string, pin: string): Promise<string> {
  const p = pinSchema.safeParse(pin); if (!p.success) throw new Refused('invalid_pin');
  if (!await hasSession()) { const { error } = await sb().auth.signInAnonymously(); if (error) { if (error.status && error.status < 500 && error.status !== 429) throw new Refused('not_allowed'); throw new Unreachable(error.message) } }
  const t = readTournament(await ask<Raw>(sb().rpc('join_tournament_with_pin', { p_slug: code, p_pin: p.data }).abortSignal(patience())));
  const uid = (await sb().auth.getSession()).data.session?.user.id;
  await db.transaction('rw', serverTables(), async () => {
    await putTournament(t);
    if (uid && !await db.tournament_members.get([t.id, uid])) await putTournamentMember({ tournament_id: t.id, user_id: uid, role: 'scorer', via_pin: true, created_at: new Date().toISOString() });
  });
  return t.id;
}

/** An empty PIN turns joining off and signs out everyone who used it. */
export async function setPin(tid: string, pin: string, revoke: boolean): Promise<TournamentRow> {
  const clean = pin.trim(); if (clean && !pinSchema.safeParse(clean).success) throw new Refused('invalid_pin');
  const t = readTournament(await ask<Raw>(sb().rpc('set_tournament_pin', { p_tournament: tid, p_pin: clean, p_revoke_existing: revoke }).abortSignal(patience())));
  await db.transaction('rw', db.tournaments, () => putTournament(t)); return t;
}

export interface Member { user_id: string; email: string | null; role: Role; via_pin: boolean; created_at: string }
export interface MemberScope { club: string | null; tid: string | null }
const args = (s: MemberScope) => ({ p_club: s.club, p_tournament: s.club ? null : s.tid });

export const listMembers = (s: MemberScope) => ask<Member[]>(sb().rpc('list_members', args(s)).abortSignal(patience()));
export const addMember = (s: MemberScope, email: string, role: Role) => ask<void>(sb().rpc('add_member', { p_email: email, p_role: role, ...args(s) }).abortSignal(patience()));
const table = (s: MemberScope) => s.club ? { name: 'club_members', column: 'club_id', id: s.club } : { name: 'tournament_members', column: 'tournament_id', id: s.tid! };
export async function setRole(s: MemberScope, user: string, role: Role): Promise<void> {
  const t = table(s); const rows = await ask<Raw[]>(sb().from(t.name).update({ role }).eq(t.column, t.id).eq('user_id', user).select('role').abortSignal(patience())); if (!rows.length) throw new Refused('not_allowed');
}
export async function removeMember(s: MemberScope, user: string): Promise<void> {
  const t = table(s); await ask(sb().from(t.name).delete().eq(t.column, t.id).eq('user_id', user).abortSignal(patience()));
}
