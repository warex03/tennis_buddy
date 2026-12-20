'use client';
// What the buttons do. Each one checks what it can on this device, then hands plain changes to the outbox.
import { auth } from '@/data/auth';
import { dispatch } from '@/data/outbox';
import type { PlayerFields, TournamentPatch } from '@/data/ops';
import { addLinked, type Source } from '@/data/links';
import { fullName, loadPast, thisTournament, type Player, type TournamentView } from '@/data/view';
import { draftSets, isOpen, lastPosition, lineupRow, nextRound, planLineup, playersOf, type Match, type ResultDraft } from '@/domain/match';
import { buildInput, run, type Kind, type Level } from '@/domain/matchmaking';
import { DEFAULT_FORMAT, type Side } from '@/domain/scoring';
import { roundRobin } from '@/domain/tournament';
import { makeSlug, uuid } from './local';
import { toast } from './ui';

const FULL = 'This browser is out of storage, so nothing can be saved here.';
const send = (...ops: Parameters<typeof dispatch>) => dispatch(...ops).catch(() => toast(FULL));
export const LOCKED = 'Another device has this tournament in Offline mode. Rounds and players are locked until it syncs.';

// ---------- Pairing ----------

export interface RoundPlan { matches: { a: string[]; b: string[] }[]; byes: string[] }

/** The only place the app talks to the match-maker. */
export async function propose(v: TournamentView, seed: number): Promise<RoundPlan> {
  // Ratings are replayed from everyone's level, over every club our players are in; only those entered and not away are paired
  const past = await loadPast(v.t.id);
  const players = [...v.everyone.map(p => ({ ...p, away: p.away || !p.entered })), ...past.outsiders.map(p => ({ ...p, gone: true }))];
  const input = buildInput({ kind: v.t.kind, round: nextRound(v.matches), players, current: thisTournament(v), past: past.matches, seed, now: Date.now() });
  const r = input.players.length < 2 ? { matches: [], byes: input.players.map(p => p.id) } : await run(input);
  const R = Object.fromEntries(input.players.map(p => [p.id, p.rating])), top = (m: { a: string[]; b: string[] }) => Math.max(...[...m.a, ...m.b].map(i => R[i]));
  return { matches: r.matches.map(m => ({ a: [...m.a], b: [...m.b] })).sort((p, q) => top(q) - top(p)), byes: [...r.byes] };
}
export async function createRound(v: TournamentView, plan: RoundPlan): Promise<void> {
  const round = nextRound(v.matches); let n = lastPosition(v.matches);
  const matches = [...plan.matches, ...plan.byes.map(i => ({ a: [i], b: [] as string[] }))].map(m => lineupRow(uuid(), ++n, round, m.a, m.b));
  await send({ type: 'create_round', tid: v.t.id, round, matches, at: Date.now() });
}
export async function createRoundRobin(v: TournamentView): Promise<void> {
  const matches = roundRobin(v.roster.filter(p => !p.away).map(p => p.id)).map((x, i) => lineupRow(uuid(), i + 1, x.round, [x.a], x.b ? [x.b] : []));
  await send({ type: 'create_round_robin', tid: v.t.id, matches, at: Date.now() });
}

/** Returns a reason when the line-up can't be saved, or ''. */
export async function saveLineup(v: TournamentView, m: Match | null, p: string[]): Promise<string> {
  const r = planLineup(v.matches, m, p, uuid); if ('error' in r) return r.error;
  const entries = p.filter(i => i && !v.player(i)?.entered).map(player_id => ({ player_id, away: false })), unaway = p.filter(i => i && v.player(i)?.away); // late, but playing now
  if (entries.length) await send({ type: 'set_entries', tid: v.t.id, entries });
  await send({ type: 'save_lineup', tid: v.t.id, ...r, unaway, at: Date.now() }); return '';
}
export const deleteMatch = (v: TournamentView, m: Match) => send({ type: 'save_lineup', tid: v.t.id, upserts: [], deletes: [m.id], unaway: [], at: Date.now() });

// ---------- Results ----------

export const saveWalkover = (v: TournamentView, m: Match, winner: Side) =>
  send({ type: 'record_walkover', tid: v.t.id, mid: m.id, winner, format: v.t.format, rev: m.rev + 1, at: Date.now() });

export async function saveResult(v: TournamentView, m: Match, d: ResultDraft): Promise<void> {
  const f = m.fmt ?? v.t.format, now = Date.now();
  // A walkover before the match goes the same way for admins and scorers
  if (m.status === 'ready' && d.type === 'walkover' && d.winner != null) return saveWalkover(v, m, d.winner);
  await send({ type: 'edit_result', tid: v.t.id, mid: m.id, outcome: d.type, winner: d.type === 'cancelled' ? null : d.winner, sets: draftSets(d, f, m.sets), format: f, finished_at: (m.status === 'done' && m.at) || now, rev: m.rev + 1, at: now });
}
export const resetMatch = (v: TournamentView, m: Match) => send({ type: 'reset_match', tid: v.t.id, mid: m.id, rev: m.rev + 1 });

// ---------- Players ----------

export const setAway = (v: TournamentView, id: string, away: boolean) => send({ type: 'set_entries', tid: v.t.id, entries: [{ player_id: id, away }] });
export const enterPlayers = (v: TournamentView, ids: string[]) => send({ type: 'set_entries', tid: v.t.id, entries: ids.map(player_id => ({ player_id, away: false })) });

const unfinished = (v: TournamentView, id: string): string => {
  const w = v.matches.filter(x => playersOf(x).includes(id));
  return w.some(x => x.status === 'ongoing') ? 'This player is in an ongoing match.' : w.some(x => x.status === 'ready') ? 'Change the players of their upcoming match first.' : '';
};
export function leaveTournament(v: TournamentView, id: string): void {
  const no = unfinished(v, id); if (no) toast(no); else void send({ type: 'remove_entry', tid: v.t.id, player_id: id });
}
export async function savePlayer(v: TournamentView, p: { id: string | null; first: string; last: string; nick: string; level: Level | null }): Promise<void> {
  const id = p.id ?? uuid(), row: PlayerFields = { id, club_id: v.t.club_id, owner_id: v.t.club_id ? auth.get().me?.id ?? null : v.t.owner_id, first_name: p.first.trim(), last_name: p.last.trim(), nickname: p.nick.trim(), level: p.level };
  await send({ type: 'save_player', tid: v.t.id, isNew: !p.id, row, at: Date.now() }, ...(p.id ? [] : [{ type: 'set_entries' as const, tid: v.t.id, entries: [{ player_id: id, away: false }] }]));
}
/**
 * Adds someone from another club, or links them to our own player `as`. Throws when the server can't or won't.
 * Returns the player who already has that name when the organizer first has to say whether it's the same person.
 */
export async function bringPlayer(v: TournamentView, from: Source, o: { as: string | null; isNew?: boolean; enter: boolean }): Promise<{ id: string; name: string } | null> {
  const r = await addLinked(v.t, from, o.as, o.isNew); if ('same' in r) return { id: r.same.id, name: fullName(r.same) };
  if (o.enter && !v.player(r.player.id)?.entered) await enterPlayers(v, [r.player.id]);
  return null;
}
/** Hides a player from new pairings everywhere in the club. Old results keep their name. */
export function removePlayer(v: TournamentView, id: string): boolean {
  const no = unfinished(v, id); if (no) { toast(no); return false }
  const byes = v.matches.filter(m => m.type === 'bye' && isOpen(m) && m.a.includes(id)).map(m => m.id), tid = v.t.id;
  void send({ type: 'remove_player', tid, id, at: Date.now() }, ...(byes.length && !v.t.finished_at ? [{ type: 'save_lineup' as const, tid, upserts: [], deletes: byes, unaway: [], at: Date.now() }] : []), { type: 'remove_entry', tid, player_id: id });
  return true;
}
export const nameTaken = (pool: Player[], id: string | null, first: string, last: string): boolean =>
  pool.some(p => p.id !== id && `${p.first} ${p.last}`.trim().toLowerCase() === `${first} ${last}`.trim().toLowerCase());

// ---------- Tournaments and clubs ----------

export const patchTournament = (v: TournamentView, patch: TournamentPatch) => send({ type: 'update_tournament', tid: v.t.id, patch });
export function finishTournament(v: TournamentView): boolean {
  if (v.matches.some(m => m.status === 'ongoing')) { toast('Finish or reset the ongoing matches first.'); return false }
  void send({ type: 'finish_tournament', tid: v.t.id, at: Date.now() }); return true;
}
export const deleteTournament = (tid: string) => send({ type: 'delete_tournament', tid });

export async function createTournament(name: string, kind: Kind, club: string | null): Promise<string | null> {
  const uid = auth.get().me?.id; if (!uid) return null; const id = uuid();
  await send({ type: 'create_tournament', at: Date.now(), row: { id, club_id: club, owner_id: uid, slug: makeSlug(name), name: name.trim(), kind, format: DEFAULT_FORMAT, is_public: true } }); return id;
}
export async function createClub(name: string): Promise<void> {
  const owner = auth.get().me?.id; if (owner) await send({ type: 'create_club', id: uuid(), slug: makeSlug(name), name: name.trim(), owner, at: Date.now() });
}
export const renameClub = (id: string, name: string) => send({ type: 'update_club', id, name: name.trim() });
export const deleteClub = (id: string) => send({ type: 'delete_club', id });
