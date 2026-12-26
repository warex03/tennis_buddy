// Every change the app can make, as plain data, plus one reducer that applies it to a set of documents.
// The same reducer draws unsent changes over the server copy and edits the offline copy in Offline mode,
// so a tap looks identical online, on a bad connection and checked out.
import type { LineupRow } from '@/domain/match';
import type { Kind, Level } from '@/domain/matchmaking';
import type { Format, Pair, SetScore, Side } from '@/domain/scoring';
import type { Outcome } from '@/domain/tournament';
import { DEFAULT_SETTINGS, type WorkoutFields, type WorkoutSettings } from '@/domain/workouts';
import { ROOT_LANE, WORKOUT_LANE } from './lanes';
import type { DocMap } from './sync';
import type { ClubRow, EntryRow, MatchRow, PlayerRow, TickRow, TournamentRow, WorkoutRow, WorkoutSettingsRow } from './types';

export type TournamentPatch = Partial<Pick<TournamentRow, 'name' | 'kind' | 'format' | 'is_public'>>;
export interface PlayerFields { id: string; club_id: string | null; owner_id: string | null; first_name: string; last_name: string; nickname: string; level: Level | null }
export interface NewTournament { id: string; club_id: string | null; owner_id: string; slug: string; name: string; kind: Kind; format: Format; is_public: boolean }
type EarlyOutcome = Extract<Outcome, 'retired' | 'default' | 'walkover' | 'cancelled'>;

export type Op =
  // Clubs, players and new tournaments
  | { type: 'create_club'; id: string; slug: string; name: string; owner: string; at: number }
  | { type: 'update_club'; id: string; name: string }
  | { type: 'delete_club'; id: string }
  | { type: 'create_tournament'; row: NewTournament; at: number }
  /** tid: the tournament whose Setup made the change, so Offline mode can keep it on this device. */
  | { type: 'save_player'; tid: string; isNew: boolean; row: PlayerFields; at: number }
  | { type: 'remove_player'; tid: string; id: string; at: number }
  // One tournament
  | { type: 'update_tournament'; tid: string; patch: TournamentPatch }
  | { type: 'finish_tournament'; tid: string; at: number }
  | { type: 'delete_tournament'; tid: string }
  | { type: 'set_entries'; tid: string; entries: { player_id: string; away: boolean }[] }
  | { type: 'remove_entry'; tid: string; player_id: string }
  | { type: 'create_round'; tid: string; round: number; matches: LineupRow[]; at: number }
  | { type: 'create_round_robin'; tid: string; matches: LineupRow[]; at: number }
  | { type: 'save_lineup'; tid: string; upserts: LineupRow[]; deletes: string[]; unaway: string[]; at: number }
  // One match
  | { type: 'start_match'; tid: string; mid: string; first: Side; order: Pair; swapped: boolean; format: Format; rev: number }
  | { type: 'save_score'; tid: string; mid: string; points: string; swapped: boolean; sets: SetScore[]; winner: Side | null; rev: number; at: number }
  | { type: 'end_match'; tid: string; mid: string; outcome: EarlyOutcome; winner: Side | null; sets: SetScore[]; rev: number; at: number }
  | { type: 'release_match'; tid: string; mid: string; rev: number }
  | { type: 'close_match'; tid: string; mid: string }
  | { type: 'record_walkover'; tid: string; mid: string; winner: Side; format: Format; rev: number; at: number }
  | { type: 'takeover_match'; tid: string; mid: string; rev: number }
  | { type: 'reopen_match'; tid: string; mid: string; points: string; format: Format; rev: number; at: number }
  | { type: 'edit_result'; tid: string; mid: string; outcome: Outcome; winner: Side | null; sets: SetScore[]; format: Format; finished_at: number; rev: number; at: number }
  | { type: 'reset_match'; tid: string; mid: string; rev: number }
  // Workouts. `user` is whose they are: if someone else signs in here before a change is sent, it must not land in their account
  | { type: 'save_workout'; user: string; row: WorkoutFields }
  | { type: 'delete_workout'; user: string; id: string }
  | { type: 'tick'; user: string; day: string; workout: string; exercise: string; done: boolean }
  /** Only what was changed, so two devices don't undo each other's settings. */
  | { type: 'save_workout_settings'; user: string; change: Partial<WorkoutSettings> };

export interface Who { /** md5 of this device's id. */ device: string; uid: string | null }

export const at = {
  club: (id: string) => `clubs/${id}`,
  tournament: (id: string) => `tournaments/${id}`,
  player: (id: string) => `players/${id}`,
  entry: (t: string, p: string) => `tournament_players/${t}:${p}`,
  match: (id: string) => `matches/${id}`,
  workout: (id: string) => `workouts/${id}`,
  tick: (day: string, workout: string, exercise: string) => `workout_ticks/${day}/${workout}/${exercise}`,
  workoutSettings: (user: string) => `workout_settings/${user}`,
};
export const docsOf = <T>(d: DocMap, table: string): T[] => Object.keys(d).filter(k => k.startsWith(table + '/')).map(k => d[k] as T);

export const tournamentOf = (op: Op): string | null => 'tid' in op ? op.tid : op.type === 'create_tournament' ? op.row.id : null;

const ROOT_OPS = new Set<Op['type']>(['create_club', 'update_club', 'delete_club', 'create_tournament', 'save_player', 'remove_player']);
export const laneOf = (op: Op): string => 'user' in op ? WORKOUT_LANE : ROOT_OPS.has(op.type) ? ROOT_LANE : (op as { tid: string }).tid;

/** Every id a change touches, and the ids whose later changes must go too if this one is refused. */
export function idsOf(op: Op): { refs: string[]; owns: string[] } {
  switch (op.type) {
    case 'create_club': return { refs: [op.id], owns: [op.id] };
    case 'update_club': case 'delete_club': return { refs: [op.id], owns: [] };
    case 'create_tournament': return { refs: [op.row.id, ...(op.row.club_id ? [op.row.club_id] : [])], owns: [op.row.id] };
    case 'save_player': return { refs: [op.row.id, ...(op.row.club_id ? [op.row.club_id] : [])], owns: op.isNew ? [op.row.id] : [] };
    case 'remove_player': return { refs: [op.id], owns: [] };
    case 'set_entries': return { refs: [op.tid, ...op.entries.map(e => e.player_id)], owns: [] };
    case 'remove_entry': return { refs: [op.tid, op.player_id], owns: [] };
    case 'create_round': case 'create_round_robin': { const m = op.matches.map(x => x.id); return { refs: [op.tid, ...m, ...op.matches.flatMap(lineupPlayers)], owns: m } }
    case 'save_lineup': return { refs: [op.tid, ...op.upserts.map(x => x.id), ...op.deletes, ...op.upserts.flatMap(lineupPlayers)], owns: op.upserts.map(x => x.id) };
    case 'update_tournament': case 'finish_tournament': case 'delete_tournament': return { refs: [op.tid], owns: [] };
    case 'save_workout': return { refs: [op.row.id], owns: [] };
    case 'delete_workout': return { refs: [op.id], owns: [] };
    case 'tick': case 'save_workout_settings': return { refs: [], owns: [] };
    default: return { refs: [op.tid, op.mid], owns: [op.mid] };
  }
}
const lineupPlayers = (x: LineupRow) => [x.a1, x.a2, x.b1, x.b2].filter((i): i is string => !!i);

/** Merges `next` into the change waiting just before it, or returns null when both must be sent. */
export function coalesce(prev: Op, next: Op): Op | null {
  if (prev.type === 'save_score' && next.type === 'save_score' && prev.mid === next.mid) return next;
  if (prev.type === 'update_tournament' && next.type === 'update_tournament' && prev.tid === next.tid) return { ...next, patch: { ...prev.patch, ...next.patch } };
  if (prev.type === 'set_entries' && next.type === 'set_entries' && prev.tid === next.tid) {
    const ids = new Set(next.entries.map(e => e.player_id));
    return { ...next, entries: [...prev.entries.filter(e => !ids.has(e.player_id)), ...next.entries] };
  }
  if ('user' in prev && 'user' in next && prev.user !== next.user) return null;
  if (prev.type === 'save_workout' && next.type === 'save_workout' && prev.row.id === next.row.id) return next;
  if (prev.type === 'save_workout_settings' && next.type === 'save_workout_settings') return { ...next, change: { ...prev.change, ...next.change } };
  if (prev.type === 'tick' && next.type === 'tick' && prev.day === next.day && prev.workout === next.workout && prev.exercise === next.exercise) return next;
  return null;
}
/** How long a change may wait for another one to merge with. */
export const lagOf = (op: Op): number => op.type === 'save_score' ? (op.winner == null ? 350 : 0) : op.type === 'update_tournament' ? 350 : op.type === 'save_workout_settings' ? 800 : 0;

const iso = (t: number) => new Date(t).toISOString();

const fresh = { outcome: null, winner: null, format: null, first_side: null, server_order: [0, 0] as Pair, swapped: false, points: '', sets: [], device_id: null, scorer_id: null, edited: false, edited_by: null, edited_at: null, finished_at: null };
const lineupDoc = (tid: string, x: LineupRow, t: number, rev: number): MatchRow => ({
  ...fresh, id: x.id, tournament_id: tid, position: x.position, round: x.round, a1: x.a1, a2: x.a2, b1: x.b1, b2: x.b2, rev, updated_at: iso(t),
  ...(x.b1 ? { status: 'ready' as const } : { status: 'done' as const, outcome: 'bye' as const, winner: 0 as const, finished_at: iso(t) }),
});

/** Applies one change to `d`. Rows are replaced, never edited in place; changes the server would refuse are skipped. */
export function applyOp(d: DocMap, op: Op, who: Who): void {
  const row = 'mid' in op ? d[at.match(op.mid)] as MatchRow | undefined : undefined;
  const patch = (x: Partial<MatchRow>) => { if (row) d[at.match(row.id)] = { ...row, ...x } };
  const rev = (r: number) => Math.max(r, (row?.rev ?? 0) + 1);
  const mine = row?.device_id === who.device;

  switch (op.type) {
    case 'create_club':
      d[at.club(op.id)] = { id: op.id, slug: op.slug, name: op.name, created_by: op.owner, created_at: iso(op.at), updated_at: iso(op.at) } satisfies ClubRow; break;
    case 'update_club': { const c = d[at.club(op.id)]; if (c) d[at.club(op.id)] = { ...c, name: op.name }; break }
    case 'delete_club': delete d[at.club(op.id)]; break;
    case 'create_tournament':
      d[at.tournament(op.row.id)] = { ...op.row, offline_device_id: null, offline_at: null, finished_at: null, created_at: iso(op.at), updated_at: iso(op.at) } satisfies TournamentRow; break;
    case 'update_tournament': { const t = d[at.tournament(op.tid)]; if (t) d[at.tournament(op.tid)] = { ...t, ...op.patch }; break }
    case 'finish_tournament': { const t = d[at.tournament(op.tid)]; if (t) d[at.tournament(op.tid)] = { ...t, finished_at: iso(op.at) }; break }
    case 'delete_tournament':
      delete d[at.tournament(op.tid)];
      for (const k in d) if ((k.startsWith('matches/') || k.startsWith('tournament_players/')) && d[k].tournament_id === op.tid) delete d[k];
      break;

    case 'save_player': {
      const p = d[at.player(op.row.id)];
      d[at.player(op.row.id)] = { reclub_user_id: null, removed_at: null, created_at: iso(op.at), ...p, ...op.row, ...(p ? { club_id: p.club_id, owner_id: p.owner_id } : {}), updated_at: iso(op.at) } satisfies PlayerRow; break;
    }
    case 'remove_player': {
      const p = d[at.player(op.id)]; if (p) d[at.player(op.id)] = { ...p, removed_at: iso(op.at) }; break;
    }
    case 'set_entries': for (const e of op.entries) d[at.entry(op.tid, e.player_id)] = { tournament_id: op.tid, ...e } satisfies EntryRow; break;
    case 'remove_entry': delete d[at.entry(op.tid, op.player_id)]; break;

    case 'create_round_robin':
      for (const k in d) if (k.startsWith('matches/') && d[k].tournament_id === op.tid) delete d[k];
      for (const x of op.matches) d[at.match(x.id)] = lineupDoc(op.tid, x, op.at, 0);
      break;
    case 'create_round': for (const x of op.matches) d[at.match(x.id)] = lineupDoc(op.tid, x, op.at, 0); break;
    case 'save_lineup':
      for (const p of op.unaway) { const e = d[at.entry(op.tid, p)]; if (e) d[at.entry(op.tid, p)] = { ...e, away: false } }
      for (const id of op.deletes) delete d[at.match(id)];
      for (const x of op.upserts) { const cur = d[at.match(x.id)]; d[at.match(x.id)] = lineupDoc(op.tid, x, op.at, cur ? cur.rev + 1 : 0) }
      break;

    case 'start_match':
      if (row?.status === 'ready') patch({ ...fresh, status: 'ongoing', device_id: who.device, first_side: op.first, server_order: op.order, swapped: op.swapped, format: op.format, rev: rev(op.rev) }); break;
    case 'save_score':
      if (mine) patch({ points: op.points, swapped: op.swapped, rev: rev(op.rev), winner: op.winner, ...(op.winner == null ? { status: 'ongoing', outcome: null, sets: [], finished_at: null } : { status: 'done', outcome: 'played', sets: op.sets, finished_at: iso(op.at) }) }); break;
    case 'end_match':
      if (mine) patch({ status: 'done', outcome: op.outcome, winner: op.outcome === 'cancelled' ? null : op.winner, sets: op.sets, device_id: null, edited: false, edited_by: who.uid, edited_at: iso(op.at), finished_at: iso(op.at), rev: rev(op.rev) }); break;
    case 'release_match': if (mine) patch({ ...fresh, status: 'ready', swapped: row!.swapped, rev: rev(op.rev) }); break;
    case 'close_match': if (mine && row!.status === 'done') patch({ device_id: null, rev: row!.rev + 1 }); break;
    case 'record_walkover':
      if (row?.status === 'ready') patch({ status: 'done', outcome: 'walkover', winner: op.winner, format: op.format, edited_by: who.uid, edited_at: iso(op.at), finished_at: iso(op.at), rev: rev(op.rev) }); break;

    case 'takeover_match': if (row?.status === 'ongoing') patch({ device_id: who.device, rev: rev(op.rev) }); break;
    case 'reopen_match':
      if (row?.status === 'done' && row.outcome !== 'bye') patch({ status: 'ongoing', device_id: who.device, format: row.format ?? op.format, first_side: row.first_side ?? 0, points: op.points, sets: [], outcome: null, winner: null, edited: false, edited_by: who.uid, edited_at: iso(op.at), finished_at: null, rev: rev(op.rev) }); break;
    case 'edit_result':
      patch({ status: 'done', outcome: op.outcome, winner: op.winner, sets: op.sets, format: op.format, device_id: null, edited: op.outcome === 'played', edited_by: who.uid, edited_at: iso(op.at), finished_at: iso(op.finished_at), rev: rev(op.rev) }); break;
    case 'reset_match': patch({ ...fresh, status: 'ready', rev: rev(op.rev) }); break;

    case 'save_workout': d[at.workout(op.row.id)] = { user_id: op.user, ...op.row } satisfies WorkoutRow; break;
    case 'delete_workout': delete d[at.workout(op.id)]; break;
    case 'tick': {
      const k = at.tick(op.day, op.workout, op.exercise);
      if (op.done) d[k] = { user_id: op.user, day: op.day, workout: op.workout, exercise: op.exercise } satisfies TickRow; else delete d[k];
      break;
    }
    case 'save_workout_settings': { const k = at.workoutSettings(op.user); d[k] = { ...DEFAULT_SETTINGS, ...d[k], ...op.change, user_id: op.user } satisfies WorkoutSettingsRow; break }
  }
}
