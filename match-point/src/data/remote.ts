// Sends one change to the server: the RPCs for anything that must be atomic or locked, plain table writes for the rest.
import { db } from './db';
import { deviceId } from './device';
import { Refused, ask } from './errors';
import type { Op } from './ops';
import { lineupRowSchema, pointsSchema, readMatch, readTournament, workoutSchema, workoutSettingsSchema } from './schemas';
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
  if ('user' in op && op.user !== uid) throw new Refused('not_allowed'); // made by the person who was signed in here before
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
    case 'end_match': return one('end_match', { p_match: op.mid, p_device: dev, p_rev: op.rev, p_outcome: op.outcome, p_winner: op.winner, p_sets: op.sets });
    case 'release_match': return one('release_match', { p_match: op.mid, p_device: dev, p_rev: op.rev });
    case 'close_match': return one('close_match', { p_match: op.mid, p_device: dev });
    case 'record_walkover': return one('record_walkover', { p_match: op.mid, p_winner: op.winner, p_rev: op.rev, p_device: dev });
    case 'takeover_match': return one('takeover_match', { p_match: op.mid, p_device: dev });
    case 'reopen_match': return one('reopen_match', { p_match: op.mid, p_device: dev, p_points: pointsSchema.parse(op.points) });

    case 'edit_result': return { matches: [readMatch(await update('matches', op.mid, {
      status: 'done', outcome: op.outcome, winner: op.winner, sets: op.sets, format: op.format, device_id: null, scorer_id: null,
      edited: op.outcome === 'played', edited_by: uid, edited_at: iso(op.at), finished_at: iso(op.finished_at), rev: await revFor(op.mid, op.rev),
    }))] };
    case 'reset_match': return { matches: [readMatch(await update('matches', op.mid, { ...READY, rev: await revFor(op.mid, op.rev) }))] };

    case 'save_workout': await ask(sb().from('workouts').upsert({ user_id: uid, ...workoutSchema.parse(op.row) }, { onConflict: 'user_id,id' }).abortSignal(patience())); return {};
    case 'delete_workout': await ask(sb().from('workouts').delete().eq('user_id', uid).eq('id', op.id).abortSignal(patience())); return {};
    case 'tick': {
      const row = { user_id: uid, day: op.day, workout: op.workout, exercise: op.exercise }, t = sb().from('workout_ticks');
      await ask((op.done ? t.upsert(row, { onConflict: 'user_id,day,workout,exercise', ignoreDuplicates: true }) : t.delete().match(row)).abortSignal(patience())); return {};
    }
    case 'save_workout_settings': await ask(sb().from('workout_settings').upsert({ user_id: uid, ...workoutSettingsSchema.partial().parse(op.change) }, { onConflict: 'user_id' }).abortSignal(patience())); return {};
  }
}

// ---------- Who is scoring right now ----------

// These two skip the outbox: they are about this very moment, so sending them later would be wrong.

/** Says that this device is still at the match, or with `here` false that it has been put down. Is the match still ours? */
export const stillScoring = (mid: string, here: boolean) => rpc<boolean>('still_scoring', { p_match: mid, p_device: deviceId(), p_here: here });
/** Is the device that holds this match online and scoring? */
export const isBeingScored = (mid: string) => rpc<boolean>('is_being_scored', { p_match: mid });
