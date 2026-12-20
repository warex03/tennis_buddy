// One person in several clubs. Every club keeps its own card for them (name, nickname, level); the server remembers which
// cards are the same person and lets their results count in each of those clubs. Like PINs, this needs a connection.
import type { Level } from '@/domain/matchmaking';
import { db } from './db';
import { Unreachable, ask } from './errors';
import { flushed } from './outbox';
import { addableSchema, readPlayer } from './schemas';
import { refreshLinked, scopeArgs } from './snapshot';
import { putPlayer, type Scope } from './store';
import { patience, sb } from './supabase';
import type { PlayerRow, TournamentRow } from './types';

type Raw = Record<string, unknown>;

/** Someone from another club this person runs. */
export interface Addable { id: string; first: string; last: string; nick: string; level: Level | null; /** Empty for tournaments without a club. */ clubs: string[] }
/** A player of a club this person runs, or the code another club's organizer gave them. */
export type Source = { player: string } | { code: string };
/** `same`: nothing was changed, because someone here already has that name. */
export type Added = { player: PlayerRow } | { same: { id: string; first: string; last: string } };

/** A player made a moment ago has to be on the server before it can be linked. */
async function settled(t: TournamentRow): Promise<void> { if (!await flushed(t.id)) throw new Unreachable() }
/** Other results count now. If this fails, opening the tournament again fetches them too. */
const relink = (t: Scope): Promise<void> => refreshLinked(t).catch(() => undefined);

export async function listAddable(t: Scope): Promise<Addable[]> {
  return addableSchema.parse(await ask(sb().rpc('addable_players', scopeArgs(t)).abortSignal(patience())))
    .map(p => ({ id: p.id, first: p.first_name, last: p.last_name, nick: p.nickname, level: p.level, clubs: p.clubs }));
}

/** `as`: this is the player we already have under that id. `isNew`: it really is someone else with the same name. */
export async function addLinked(t: TournamentRow, from: Source, as: string | null = null, isNew = false): Promise<Added> {
  await settled(t);
  const r = await ask<{ player?: Raw; same?: { id: string; first_name: string; last_name: string } }>(sb().rpc('add_linked_player', {
    ...scopeArgs(t), p_player: 'player' in from ? from.player : null, p_code: 'code' in from ? from.code : null, p_as: as, p_new: isNew,
  }).abortSignal(patience()));
  if (r.same) return { same: { id: r.same.id, first: r.same.first_name, last: r.same.last_name } };
  const player = readPlayer(r.player!);
  await db.transaction('rw', db.players, () => putPlayer(player)); await relink(t);
  return { player };
}

/** A code for the organizer of another club, valid for 7 days. */
export async function playerCode(t: TournamentRow, id: string): Promise<string> {
  await settled(t); return ask<string>(sb().rpc('share_player', { p_player: id }).abortSignal(patience()));
}

export async function unlink(t: TournamentRow, id: string): Promise<void> {
  await settled(t); await ask(sb().rpc('unlink_player', { p_player: id }).abortSignal(patience())); await relink(t);
}
