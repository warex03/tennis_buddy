// Things that only make sense with a connection: opening a public link, and members. They ask the server directly
// instead of going through the outbox, so an email never waits on this device.
import { local } from '@/lib/local';
import { hasSession, startAuth, type Me } from './auth';
import { Refused, Unreachable, ask } from './errors';
import { slugSchema } from './schemas';
import { linkWorks, loadShared, refreshTournament } from './snapshot';
import { patience, sb } from './supabase';
import type { Role } from './types';

type Raw = Record<string, unknown>;

/** "https://…/t/sat-open-k3f9" or "sat-open-k3f9" → the code. */
export const codeFrom = (text: string): string | null => { const s = text.trim().replace(/[?#].*$/, '').replace(/\/+$/, ''), r = slugSchema.safeParse(s.slice(s.lastIndexOf('/') + 1)); return r.success ? r.data : null };

/**
 * Puts a tournament on this device from its public link, ready to score, and returns its id. Nobody needs an account:
 * a device without one signs in anonymously, so the server can tell which device holds a match.
 */
export async function openShared(slug: string): Promise<string> {
  startAuth();
  if (await hasSession()) {
    // Members use the link too, and they get to see more than it shows
    const own = await ask<{ id: string } | null>(sb().from('tournaments').select('id').eq('slug', slug).abortSignal(patience()).maybeSingle());
    if (own) { await refreshTournament(own.id); return own.id }
  } else {
    // An organizer whose sign-in ran out may have changes waiting here, and those would be refused from anyone else
    if (local.get<Me>('mp-me')?.anonymous === false) throw new Refused('signed_out');
    // Before signing in: that replaces the form this was typed into, and its message. A typing mistake needs no account either
    if (!await linkWorks(slug)) throw new Refused('link_off');
    const { error } = await sb().auth.signInAnonymously();
    if (error) { if (error.status && error.status < 500 && error.status !== 429) throw new Refused('not_allowed'); throw new Unreachable(error.message) }
  }
  const tid = await loadShared(slug); if (!tid) throw new Refused('link_off'); return tid;
}

export interface Member { user_id: string; email: string | null; role: Role; created_at: string }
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
