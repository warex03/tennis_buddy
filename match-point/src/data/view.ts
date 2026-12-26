// What the screens see: the server copy with unsent changes drawn over it, or the offline copy.
import { useLiveQuery } from 'dexie-react-hooks';
import { busyPlayer, type Match } from '@/domain/match';
import type { HistoryMatch, Level } from '@/domain/matchmaking';
import { base, initials, makeNamer, type Named, type Namer } from '@/domain/names';
import { auth } from './auth';
import { db, type OutboxItem } from './db';
import { deviceHash } from './device';
import { ROOT_LANE } from './lanes';
import { applyOp, at, docsOf, type Who } from './ops';
import { unsynced } from './offline';
import { historyOf } from './snapshot';
import { loaded, readDocs, scopeOf } from './store';
import { toMatch } from './to-match';
import type { DocMap } from './sync';
import type { ClubRow, EntryRow, LinkedHistory, MatchEditRow, MatchRow, PlayerRow, Role, TournamentRow } from './types';

export { toMatch };

export interface Player extends Named {
  id: string; first: string; last: string; nick: string; level: Level | null;
  /** Removed from the club; kept so old results stay readable. */
  gone: boolean;
  entered: boolean;
  away: boolean;
}

export interface TournamentView {
  t: TournamentRow;
  role: Role | null;
  isAdmin: boolean;
  isOwner: boolean;
  /** Members, and everyone who has the public link, until the tournament is finished. */
  canScore: boolean;
  /** Everyone the tournament can use: the club's players, or the organizer's. */
  pool: Player[];
  /** The pool plus removed players: ratings need everyone's starting level, also of those who aren't here today. */
  everyone: Player[];
  /** Entered in this tournament. */
  roster: Player[];
  player: (id: string) => Player | undefined;
  matches: Match[];
  match: (id: string) => Match | undefined;
  names: Namer;
  busy: (m: Pick<Match, 'id' | 'a' | 'b'>, skip?: string) => string | null;
  /** Matches with changes that have not reached the server. */
  pending: ReadonlySet<string>;
  offline: { unsynced: number; gone: boolean } | null;
  /** Another device has this tournament in Offline mode. */
  lockedElsewhere: boolean;
  /** Loaded from the server at least once, so an empty list really is empty. */
  loaded: boolean;
}

export const fullName = (p: Pick<Player, 'first' | 'last'> | undefined): string => p ? [p.first, p.last].filter(Boolean).join(' ') || 'Unnamed player' : 'Removed player';

const RANK: Record<Role, number> = { super_admin: 3, admin: 2, scorer: 1 };
const best = (...r: (Role | null | undefined)[]): Role | null => r.reduce<Role | null>((a, b) => b && (!a || RANK[b] > RANK[a]) ? b : a, null);
/** The same answer as tournament_role() in the database, from the memberships kept on this device. */
async function roleIn(t: TournamentRow, uid: string | null): Promise<Role | null> {
  if (!uid) return null;
  const [club, own] = await Promise.all([t.club_id ? db.club_members.get([t.club_id, uid]) : undefined, db.tournament_members.get([t.id, uid])]);
  return best(!t.club_id && t.owner_id === uid ? 'super_admin' : null, club?.role, own?.role);
}

const me = (): Who => ({ device: deviceHash(), uid: auth.get().me?.id ?? null });
const overlay = (d: DocMap, items: OutboxItem[]) => { for (const i of items) applyOp(d, i.op, me()) };
/** Changes made just now are the last word on a club that isn't on the server yet. */
async function clubRole(d: DocMap, clubId: string | null, uid: string | null): Promise<Role | null> {
  if (!clubId || !uid) return null; const m = await db.club_members.get([clubId, uid]);
  return m?.role ?? ((d[at.club(clubId)] as ClubRow | undefined)?.created_by === uid ? 'super_admin' : null);
}

export async function loadTournament(tid: string, uid: string | null): Promise<TournamentView | null> {
  const copy = await db.offline_copies.get(tid);
  const d: DocMap = copy ? copy.docs : await readDocs(tid), pending = new Set<string>();
  if (!copy) {
    const items = await db.outbox.where('lane').anyOf([tid, ROOT_LANE]).sortBy('seq'); overlay(d, items);
    for (const i of items) if ('mid' in i.op) pending.add(i.op.mid); else i.refs.forEach(r => pending.add(r));
  }
  const t = d[at.tournament(tid)] as TournamentRow | undefined; if (!t) return null;
  const [known, member, first] = await Promise.all([roleIn(t, uid), clubRole(d, t.club_id, uid), db.meta.get(loaded(tid))]), role = best(known, member);

  const entries = new Map(docsOf<EntryRow>(d, 'tournament_players').filter(e => e.tournament_id === tid).map(e => [e.player_id, e]));
  const rows = docsOf<PlayerRow>(d, 'players').sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const all = rows.map((p): Player => ({ id: p.id, first: p.first_name, last: p.last_name, nick: p.nickname, level: p.level, gone: !!p.removed_at, entered: entries.has(p.id), away: !!entries.get(p.id)?.away }));
  const byId = new Map(all.map(p => [p.id, p])), inScope = new Set(rows.filter(p => t.club_id ? p.club_id === t.club_id : !p.club_id && p.owner_id === t.owner_id).map(p => p.id));
  const matches = docsOf<MatchRow>(d, 'matches').filter(m => m.tournament_id === tid).map(toMatch), byMatch = new Map(matches.map(m => [m.id, m]));
  // Names are told apart among everyone who is in the tournament or in one of its matches: exactly what the public page knows too
  const playing = new Set(matches.flatMap(m => [...m.a, ...m.b])), naming = all.filter(p => !p.gone && (p.entered || playing.has(p.id)));

  return {
    t, role, isAdmin: role === 'admin' || role === 'super_admin', isOwner: role === 'super_admin', canScore: !t.finished_at && (!!role || t.is_public),
    everyone: all, pool: all.filter(p => !p.gone && (inScope.has(p.id) || p.entered)), roster: all.filter(p => !p.gone && p.entered),
    player: id => byId.get(id), matches, match: id => byMatch.get(id), names: makeNamer(naming, byId),
    busy: (m, skip) => busyPlayer(matches, m, skip), pending,
    offline: copy ? { unsynced: unsynced(copy), gone: !!copy.gone } : null,
    lockedElsewhere: !copy && !!t.offline_device_id && t.offline_device_id !== deviceHash(),
    loaded: !!copy || !!first || pending.has(tid),
  };
}
/** undefined while loading, null when this person can't see the tournament (any more). */
export const useTournament = (tid: string | null): TournamentView | null | undefined => {
  const uid = auth.use().me?.id ?? null;
  const r = useLiveQuery(async () => ({ tid, view: tid ? await loadTournament(tid, uid) : null }), [tid, uid]);
  return r && r.tid === tid ? r.view : undefined; // while switching, the last tournament must not flash by
};

export interface PastMatch extends HistoryMatch { a: string[]; b: string[]; t: string; n: number; id: string }
const past = (name: string) => (r: MatchRow): PastMatch => { const m = toMatch(r); return { id: m.id, a: m.a, b: m.b, type: m.type, winner: m.winner, sets: m.sets, at: m.at, round: m.round, status: m.status, t: name, n: m.n } };
const elsewhere = (m: LinkedHistory['matches'][number]): PastMatch => ({
  id: m.id, a: m.a, b: m.b, type: m.outcome, winner: m.winner, sets: m.sets, at: Date.parse(m.finished_at), round: m.round, status: 'done', n: m.position,
  t: [m.tournament, m.club].filter(Boolean).join(' · ') || 'Another club',
});
/** Someone from another club one of our players has met. No name when this person isn't in that club. */
export interface Outsider { id: string; level: Level | null; name: string | null }
export interface Past { matches: PastMatch[]; /** Ratings need their starting level too. */ outsiders: Outsider[]; links: LinkedHistory['links'] }
/**
 * Results of the finished tournaments in the same club, or of the same owner, and those our players had in their other
 * clubs. A player has one id in all of them: the one they have here.
 */
export async function loadPast(tid: string): Promise<Past> {
  const t = await db.tournaments.get(tid); if (!t) return { matches: [], outsiders: [], links: [] };
  const list = historyOf(await db.tournaments.toArray(), t), name = new Map(list.map(x => [x.id, x.name]));
  const rows = await db.matches.where('tournament_id').anyOf([...name.keys()]).toArray();
  const other = await db.linked.get(scopeOf(t));
  return {
    matches: [...rows.filter(m => m.status === 'done').map(m => past(name.get(m.tournament_id) ?? '')(m)), ...(other?.matches ?? []).map(elsewhere)],
    outsiders: (other?.players ?? []).map(p => { const n = { first: p.first_name ?? '', last: p.last_name ?? '', nick: p.nickname ?? '' }; return { id: p.id, level: p.level, name: n.first || n.last ? `${base(n)} ${initials(n)}`.trim() : null } }),
    links: other?.links ?? [],
  };
}
export const usePast = (tid: string): Past | undefined => useLiveQuery(() => loadPast(tid), [tid]);
export const thisTournament = (v: TournamentView): PastMatch[] => v.matches.map(m => ({ id: m.id, a: m.a, b: m.b, type: m.type, winner: m.winner, sets: m.sets, at: m.at, round: m.round, status: m.status, t: v.t.name, n: m.n }));

export const useEdits = (mid: string): MatchEditRow[] | undefined =>
  useLiveQuery(async () => (await db.match_edits.where('match_id').equals(mid).toArray()).sort((a, b) => b.created_at.localeCompare(a.created_at)), [mid]);

// ---------- Clubs and tournaments ----------

export interface HomeClub { club: ClubRow; role: Role | null; tournaments: TournamentRow[] }
export interface HomeView { clubs: HomeClub[]; standalone: TournamentRow[]; /** Opened from a public link, without being a member. */ shared: TournamentRow[]; loaded: boolean }

/** Active tournaments first, then finished ones; newest first in both. */
export const newest = (a: TournamentRow, b: TournamentRow) => Number(!!a.finished_at) - Number(!!b.finished_at) || (b.finished_at ?? b.created_at).localeCompare(a.finished_at ?? a.created_at);

export async function loadHome(uid: string | null): Promise<HomeView> {
  const d: DocMap = {};
  for (const c of await db.clubs.toArray()) d[at.club(c.id)] = c;
  for (const t of await db.tournaments.toArray()) d[at.tournament(t.id)] = t;
  overlay(d, await db.outbox.orderBy('seq').toArray());
  for (const c of await db.offline_copies.toArray()) { const t = c.docs[at.tournament(c.tournament_id)]; if (t) d[at.tournament(c.tournament_id)] = t }
  const tournaments = docsOf<TournamentRow>(d, 'tournaments').sort(newest), clubs: HomeClub[] = [];
  for (const club of docsOf<ClubRow>(d, 'clubs').sort((a, b) => a.name.localeCompare(b.name))) clubs.push({ club, role: await clubRole(d, club.id, uid), tournaments: tournaments.filter(t => t.club_id === club.id) });
  const known = new Set(clubs.map(c => c.club.id)), links = new Set(await db.shared.toCollection().primaryKeys()), shared = (t: TournamentRow) => links.has(t.id) || (!!t.club_id && !known.has(t.club_id));
  return { clubs, standalone: tournaments.filter(t => !t.club_id && !shared(t)), shared: tournaments.filter(shared), loaded: !!await db.meta.get('home') };
}
export const useHome = (): HomeView | undefined => { const uid = auth.use().me?.id ?? null; return useLiveQuery(() => loadHome(uid), [uid]) };

/** How many changes have been waiting for more than 6 seconds, and which matches they belong to. */
export const useWaiting = (now: number): { count: number; matches: Set<string> } => useLiveQuery(async () => {
  const late = (await db.outbox.toArray()).filter(i => now - i.created_at > 6000);
  return { count: late.length, matches: new Set(late.flatMap(i => 'mid' in i.op ? [i.op.mid] : [])) };
}, [now]) ?? { count: 0, matches: new Set<string>() };
