// Reads and writes of the server copy in Dexie. A row only ever moves forward: by `rev` for matches,
// and by "was it touched while the snapshot was on its way" for everything else.
import type { Table } from 'dexie';
import { db } from './db';
import { at } from './ops';
import type { DocMap } from './sync';
import type { ClubMemberRow, ClubRow, EntryRow, MatchRow, PlayerRow, TickRow, TournamentMemberRow, TournamentRow, WorkoutRow, WorkoutSettingsRow } from './types';

let clock = 0; const touched = new Map<string, number>();
/** Call before fetching a snapshot; rows changed after this moment win over the snapshot. */
export const mark = (): number => clock;
const touch = (path: string) => { touched.set(path, ++clock) };
/** Did this device learn something about a row after `since`? Then an older snapshot has nothing to say about it. */
export const newer = (path: string, since: number) => (touched.get(path) ?? 0) > since;

export async function putMatch(m: MatchRow, force = false): Promise<void> {
  const cur = await db.matches.get(m.id); if (!force && cur && cur.rev > m.rev) return;
  touch(at.match(m.id)); await db.matches.put(m);
}
export async function dropMatch(id: string): Promise<void> { touch(at.match(id)); await db.matches.delete(id) }
export async function putTournament(t: TournamentRow): Promise<void> { touch(at.tournament(t.id)); await db.tournaments.put(t) }
export async function putPlayer(p: PlayerRow): Promise<void> { touch(at.player(p.id)); await db.players.put(p) }
export async function dropPlayer(id: string): Promise<void> { touch(at.player(id)); await db.players.delete(id) }
export async function putEntry(e: EntryRow): Promise<void> { touch(at.entry(e.tournament_id, e.player_id)); await db.tournament_players.put(e) }
export async function dropEntry(t: string, p: string): Promise<void> { touch(at.entry(t, p)); await db.tournament_players.delete([t, p]) }

export const memberPath = { club: (m: ClubMemberRow) => `club_members/${m.club_id}:${m.user_id}`, tournament: (m: TournamentMemberRow) => `tournament_members/${m.tournament_id}:${m.user_id}` };
export async function putClubMember(m: ClubMemberRow): Promise<void> { touch(memberPath.club(m)); await db.club_members.put(m) }
export async function putTournamentMember(m: TournamentMemberRow): Promise<void> { touch(memberPath.tournament(m)); await db.tournament_members.put(m) }

export async function dropTournament(id: string): Promise<void> {
  touch(at.tournament(id));
  await db.tournaments.delete(id);
  for (const t of [db.tournament_players, db.matches, db.match_edits, db.tournament_members] as Table[]) await t.where('tournament_id').equals(id).delete();
  await db.shared.delete(id); await db.meta.delete(loaded(id));
}
export const loaded = (tid: string) => `loaded:${tid}`;

/** Replaces the rows of one query with a fresh snapshot, keeping anything that changed while it was on its way. */
export async function replaceRows<T>(table: Table<T>, have: T[], fresh: T[], path: (r: T) => string, key: (r: T) => unknown, since: number): Promise<void> {
  const want = new Map(fresh.map(r => [path(r), r])), cur = new Map(have.map(r => [path(r), r]));
  const gone = have.filter(r => !want.has(path(r)) && !newer(path(r), since));
  const put = fresh.filter(r => {
    const p = path(r); if (newer(p, since)) return false;
    const c = cur.get(p) as { rev?: number } | undefined; return !c || c.rev == null || c.rev <= (r as { rev?: number }).rev!;
  });
  if (gone.length) await table.bulkDelete(gone.map(key) as never[]);
  if (put.length) await table.bulkPut(put);
}

/** Where a tournament's players and rating history belong: its club, or its owner when there is no club. */
export type Scope = Pick<TournamentRow, 'club_id' | 'owner_id'>;
export const scopeOf = (t: Scope): string => t.club_id ?? `owner:${t.owner_id}`;

/** Every player of the tournament's club (or of its owner), plus anyone its matches mention. */
export async function scopedPlayers(t: TournamentRow | undefined, mentioned: Iterable<string>): Promise<PlayerRow[]> {
  const list = !t ? [] : t.club_id ? await db.players.where('club_id').equals(t.club_id).toArray()
    : t.owner_id ? (await db.players.where('owner_id').equals(t.owner_id).toArray()).filter(p => !p.club_id) : [];
  const have = new Set(list.map(p => p.id)), more = [...new Set(mentioned)].filter(i => !have.has(i));
  return more.length ? [...list, ...(await db.players.bulkGet(more)).filter((p): p is PlayerRow => !!p)] : list;
}

/** One tournament as a flat map of documents: what applyOp, the offline copy and plan() work on. */
export async function readDocs(tid: string): Promise<DocMap> {
  const [t, entries, matches, link] = await Promise.all([db.tournaments.get(tid), db.tournament_players.where('tournament_id').equals(tid).toArray(), db.matches.where('tournament_id').equals(tid).toArray(), db.shared.get(tid)]);
  if (link) return toDocs(t, entries, matches, link.players);
  const mentioned = [...entries.map(e => e.player_id), ...matches.flatMap(m => [m.a1, m.a2, m.b1, m.b2].filter((i): i is string => !!i))];
  return toDocs(t, entries, matches, await scopedPlayers(t, mentioned));
}
export function toDocs(t: TournamentRow | undefined, entries: EntryRow[], matches: MatchRow[], players: PlayerRow[]): DocMap {
  const d: DocMap = {};
  if (t) d[at.tournament(t.id)] = t;
  for (const p of players) d[at.player(p.id)] = p;
  for (const e of entries) d[at.entry(e.tournament_id, e.player_id)] = e;
  for (const m of matches) d[at.match(m.id)] = m;
  return d;
}

/** The workouts of whoever is signed in here, their ticks and their settings, as the same kind of documents. */
export async function readWorkoutDocs(): Promise<DocMap> {
  const [workouts, ticks, settings] = await Promise.all([db.workouts.toArray(), db.workout_ticks.toArray(), db.workout_settings.toArray()]), d: DocMap = {};
  for (const w of workouts) d[at.workout(w.id)] = w;
  for (const t of ticks) d[at.tick(t.day, t.workout, t.exercise)] = t;
  for (const s of settings) d[at.workoutSettings(s.user_id)] = s;
  return d;
}

/** Writes the difference between two versions of the same documents to the server copy. */
export async function writeDiff(before: DocMap, after: DocMap): Promise<void> {
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[k] === after[k]) continue;
    const doc = after[k], [table, id] = [k.slice(0, k.indexOf('/')), k.slice(k.indexOf('/') + 1)];
    if (table === 'matches') await (doc ? putMatch(doc as MatchRow, true) : dropMatch(id));
    else if (table === 'players') await (doc ? putPlayer(doc as PlayerRow) : dropPlayer(id));
    else if (table === 'tournament_players') { const [t, p] = id.split(':'); await (doc ? putEntry(doc as EntryRow) : dropEntry(t, p)) }
    else if (table === 'tournaments') await (doc ? putTournament(doc as TournamentRow) : dropTournament(id));
    else if (table === 'clubs') { touch(k); await (doc ? db.clubs.put(doc as ClubRow) : db.clubs.delete(id)) }
    else if (table === 'workouts') { touch(k); await (doc ? db.workouts.put(doc as WorkoutRow) : db.workouts.delete(id)) }
    else if (table === 'workout_ticks') { touch(k); await (doc ? db.workout_ticks.put(doc as TickRow) : db.workout_ticks.delete(id.split('/') as [string, string, string])) }
    else if (table === 'workout_settings') { touch(k); await (doc ? db.workout_settings.put(doc as WorkoutSettingsRow) : db.workout_settings.delete(id)) }
  }
}
