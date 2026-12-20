// Sends one change to the server: the RPCs for anything that must be atomic or locked, plain table writes for the rest.
import { db } from './db';
import { deviceId } from './device';
import { Refused, ask } from './errors';
import type { Op } from './ops';
import { lineupRowSchema, pointsSchema, readMatch, readTournament } from './schemas';
import { patience, sb } from './supabase';
import type { MatchRow, TournamentRow } from './types';

type Raw = Record<string, unknown>;
/** Rows the server answered with. They are the truth, so they replace the local guess. */
export interface Answer { matches?: MatchRow[]; tournament?: TournamentRow }

const rpc = <T>(name: string, args: Raw) => ask<T>(sb().rpc(name, args).abortSignal(patience()));
const one = async (name: string, args: Raw): Promise<Answer> => ({ matches: [readMatch(await rpc<Raw>(name, args))] });
const many = async (name: string, args: Raw): Promise<Answer> => ({ matches: (await rpc<Raw[]>(name, args)).map(r => readMatch(r)) });

/** The server only accepts a score with a higher rev than its own, so a late answer must never leave us behind. */
const revFor = async (mid: string, rev: number) => Math.max(rev, ((await db.matches.get(mid))?.rev ?? 0) + 1);
const serverRow = async (mid: string) => { const r = await ask<Raw | null>(sb().from('matches').select('*').eq('id', mid).abortSignal(patience()).maybeSingle()); return r && readMatch(r) };

/** A retry after a lost answer is refused as "not yours any more", although the first try worked. */
async function unlessDone(send: Promise<Answer>, mid: string, done: (m: MatchRow) => boolean): Promise<Answer> {
  try { return await send } catch (e) {
    if (!(e instanceof Refused) || e.code !== 'not_holder') throw e;
    const m = await serverRow(mid); if (m && done(m)) return { matches: [m] }; throw e;
  }
}

/** Adds a row. A duplicate id means an earlier try already got through. */
async function insert(table: string, row: Raw): Promise<void> {
  try { await ask(sb().from(table).insert(row).abortSignal(patience())) }
  catch (e) { if (!(e instanceof Refused && e.code === '23505' && e.detail.includes(`${table}_pkey`))) throw e }
}
/** Row level security hides rows instead of complaining, so "nothing changed" is a refusal. */
async function update(table: string, id: string, patch: Raw): Promise<Raw> {
  const rows = await ask<Raw[]>(sb().from(table).update(patch).eq('id', id).select('*').abortSignal(patience()));
  if (!rows.length) throw new Refused(table === 'matches' ? 'match_gone' : 'not_allowed'); return rows[0];
}

/** Columns of a match that is back to "not started". */
export const READY = { status: 'ready', outcome: null, winner: null, format: null, first_side: null, server_order: [0, 0], swapped: false, points: '', sets: [], device_id: null, scorer_id: null, edited: false, edited_by: null, edited_at: null, finished_at: null };

export async function perform(op: Op, uid: string): Promise<Answer> {
  const iso = (t: number) => new Date(t).toISOString(), dev = deviceId();
  switch (op.type) {
    case 'create_club': await insert('clubs', { id: op.id, slug: op.slug, name: op.name }); return {};
    case 'update_club': await update('clubs', op.id, { name: op.name }); return {};
    case 'delete_club': await ask(sb().from('clubs').delete().eq('id', op.id).abortSignal(patience())); return {};
    // No .select() on these inserts: the read rules look the new row up in a snapshot taken before it existed.
    case 'create_tournament': await insert('tournaments', { ...op.row, owner_id: uid }); return {};
    case 'save_player': {
      const { id, ...fields } = op.row;
      if (op.isNew) await insert('players', { ...op.row, created_at: iso(op.at) }); else await update('players', id, { first_name: fields.first_name, last_name: fields.last_name, nickname: fields.nickname, level: fields.level });
      return {};
    }
    case 'remove_player': await update('players', op.id, { removed_at: iso(op.at) }); return {};

    case 'update_tournament': return { tournament: readTournament(await update('tournaments', op.tid, op.patch)) };
    case 'finish_tournament': {
      const live = await ask<Raw[]>(sb().from('matches').select('id').eq('tournament_id', op.tid).eq('status', 'ongoing').limit(1).abortSignal(patience()));
      if (live.length) throw new Refused('match_ongoing');
      return { tournament: readTournament(await update('tournaments', op.tid, { finished_at: iso(op.at) })) };
    }
    case 'delete_tournament': await ask(sb().from('tournaments').delete().eq('id', op.tid).abortSignal(patience())); return {};
    case 'set_entries': await ask(sb().from('tournament_players').upsert(op.entries.map(e => ({ tournament_id: op.tid, ...e })), { onConflict: 'tournament_id,player_id' }).abortSignal(patience())); return {};
    case 'remove_entry': await ask(sb().from('tournament_players').delete().eq('tournament_id', op.tid).eq('player_id', op.player_id).abortSignal(patience())); return {};

    case 'create_round': return many('create_round', { p_tournament: op.tid, p_round: op.round, p_matches: op.matches.map(m => lineupRowSchema.parse(m)), p_device: dev });
    case 'create_round_robin': return many('create_round_robin', { p_tournament: op.tid, p_matches: op.matches.map(m => lineupRowSchema.parse(m)), p_device: dev });
    case 'save_lineup': return many('save_lineup', { p_tournament: op.tid, p_upserts: op.upserts.map(m => lineupRowSchema.parse(m)), p_deletes: op.deletes, p_unaway: op.unaway, p_device: dev });

    case 'start_match': return one('start_match', { p_match: op.mid, p_device: dev, p_first: op.first, p_order: op.order, p_swapped: op.swapped, p_rev: op.rev });
    case 'save_score': return one('save_score', { p_match: op.mid, p_device: dev, p_rev: await revFor(op.mid, op.rev), p_points: pointsSchema.parse(op.points), p_swapped: op.swapped, p_sets: op.sets, p_winner: op.winner });
    case 'end_match': return unlessDone(one('end_match', { p_match: op.mid, p_device: dev, p_rev: op.rev, p_outcome: op.outcome, p_winner: op.winner, p_sets: op.sets }), op.mid, m => m.status === 'done' && m.outcome === op.outcome && m.winner === (op.outcome === 'cancelled' ? null : op.winner));
    case 'release_match': return unlessDone(one('release_match', { p_match: op.mid, p_device: dev, p_rev: op.rev }), op.mid, m => m.status === 'ready' && !m.device_id);
    case 'close_match': return one('close_match', { p_match: op.mid, p_device: dev });
    case 'record_walkover': return one('record_walkover', { p_match: op.mid, p_winner: op.winner, p_rev: op.rev, p_device: dev });
    case 'takeover_match': return one('takeover_match', { p_match: op.mid, p_device: dev });
    case 'reopen_match': return one('reopen_match', { p_match: op.mid, p_device: dev, p_points: pointsSchema.parse(op.points) });

    case 'edit_result': return { matches: [readMatch(await update('matches', op.mid, {
      status: 'done', outcome: op.outcome, winner: op.winner, sets: op.sets, format: op.format, device_id: null, scorer_id: null,
      edited: op.outcome === 'played', edited_by: uid, edited_at: iso(op.at), finished_at: iso(op.finished_at), rev: await revFor(op.mid, op.rev),
    }))] };
    case 'reset_match': return { matches: [readMatch(await update('matches', op.mid, { ...READY, rev: await revFor(op.mid, op.rev) }))] };
  }
}
