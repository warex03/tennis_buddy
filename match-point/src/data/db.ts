import Dexie, { type Table } from 'dexie';
import type { ClubMemberRow, ClubRow, EntryRow, LinkedRow, MatchEditRow, MatchRow, PlayerRow, TickRow, TournamentMemberRow, TournamentRow, WorkoutRow, WorkoutSettingsRow } from './types';
import type { Op } from './ops';
import type { DocMap } from './sync';

export interface OutboxItem {
  seq?: number;
  /** A tournament id, ROOT_LANE for clubs, players and new tournaments, or WORKOUT_LANE. */
  lane: string;
  op: Op;
  /** Every id the change touches. */
  refs: string[];
  /** Ids whose later changes make no sense if this one is refused. */
  owns: string[];
  /** Goes up when a newer change is merged in, so a send that was already running never swallows it. */
  version: number;
  created_at: number;
  /** Not sent before this time: the 350 ms score wait, or the retry back-off. */
  due: number;
  tries: number;
}

/** Offline mode: the whole tournament on this device. `base` is the server copy it started from. */
export interface OfflineCopy { tournament_id: string; docs: DocMap; base: DocMap; at: number; gone?: boolean }

/**
 * A tournament this device only knows from its public link. The link shows less than a member sees (initials instead of
 * last names, no levels), so its players stay in here and never replace a full row in `players`.
 */
export interface SharedRow { tournament_id: string; slug: string; players: PlayerRow[] }

// serverStore = every table except outbox and offline_copies: the last copy from the server, never edited by a tap.
class MatchPointDB extends Dexie {
  clubs!: Table<ClubRow, string>;
  club_members!: Table<ClubMemberRow, [string, string]>;
  tournaments!: Table<TournamentRow, string>;
  tournament_members!: Table<TournamentMemberRow, [string, string]>;
  players!: Table<PlayerRow, string>;
  tournament_players!: Table<EntryRow, [string, string]>;
  matches!: Table<MatchRow, string>;
  match_edits!: Table<MatchEditRow, string>;
  /** Results of this club's players in other clubs, one row per club or organizer (see scopeOf). */
  linked!: Table<LinkedRow, string>;
  shared!: Table<SharedRow, string>;
  workouts!: Table<WorkoutRow, string>;
  workout_ticks!: Table<TickRow, [string, string, string]>;
  workout_settings!: Table<WorkoutSettingsRow, string>;
  outbox!: Table<OutboxItem, number>;
  offline_copies!: Table<OfflineCopy, string>;
  /** Small facts about the store itself, such as which tournaments have been loaded once. */
  meta!: Table<{ key: string; at: number }, string>;

  constructor() {
    super('match-point');
    this.version(1).stores({
      clubs: 'id',
      club_members: '[club_id+user_id], club_id',
      tournaments: 'id, club_id, owner_id',
      tournament_members: '[tournament_id+user_id], tournament_id',
      players: 'id, club_id, owner_id',
      tournament_players: '[tournament_id+player_id], tournament_id',
      matches: 'id, tournament_id',
      match_edits: 'id, match_id, tournament_id',
      outbox: '++seq, lane',
      offline_copies: 'tournament_id',
      meta: 'key',
    });
    this.version(2).stores({ linked: 'scope' });
    this.version(3).stores({ shared: 'tournament_id' });
    this.version(4).stores({ workouts: 'id', workout_ticks: '[day+workout+exercise]', workout_settings: 'user_id' });
  }
}

export const db = new MatchPointDB();
export const serverTables = () => [db.clubs, db.club_members, db.tournaments, db.tournament_members, db.players, db.tournament_players, db.matches, db.match_edits, db.linked, db.shared, db.workouts, db.workout_ticks, db.workout_settings, db.meta];
