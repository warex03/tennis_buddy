import type { Format, Pair, SetScore, Side } from '@/domain/scoring';
import type { Kind, Level } from '@/domain/matchmaking';
import type { MatchStatus, Outcome } from '@/domain/tournament';
import type { WorkoutFields, WorkoutSettings } from '@/domain/workouts';

// Rows as kept on this device. They mirror 0001_init.sql, with two differences that make every source
// (REST snapshot, RPC answer, Broadcast) comparable:
//  - device_id and offline_device_id always hold md5(device id), the way Broadcast sends them
//  - scorer_id is always null, because Broadcast strips it

export type Role = 'super_admin' | 'admin' | 'scorer';

export interface ClubRow { id: string; slug: string; name: string; created_by: string | null; created_at: string; updated_at: string }
export interface ClubMemberRow { club_id: string; user_id: string; role: Role; created_at: string }
export interface TournamentRow {
  id: string; club_id: string | null; owner_id: string | null; slug: string; name: string; kind: Kind; format: Format;
  is_public: boolean; offline_device_id: string | null; offline_at: string | null;
  finished_at: string | null; created_at: string; updated_at: string;
}
export interface TournamentMemberRow { tournament_id: string; user_id: string; role: Role; created_at: string }
export interface PlayerRow {
  id: string; club_id: string | null; owner_id: string | null; first_name: string; last_name: string; nickname: string;
  level: Level | null; reclub_user_id: string | null; removed_at: string | null; created_at: string; updated_at: string;
}
export interface EntryRow { tournament_id: string; player_id: string; away: boolean }
export interface MatchRow {
  id: string; tournament_id: string; position: number; round: number | null;
  a1: string; a2: string | null; b1: string | null; b2: string | null;
  status: MatchStatus; outcome: Outcome | null; winner: Side | null; format: Format | null;
  first_side: Side | null; server_order: Pair; swapped: boolean; points: string; sets: SetScore[];
  rev: number; device_id: string | null; scorer_id: null; edited: boolean; edited_by: string | null; edited_at: string | null;
  finished_at: string | null; updated_at: string;
}
/**
 * What one club's (or organizer's) players did in their other clubs, as linked_history() tells it. Our own players
 * appear under the id they have here; other people only as far as ratings need them, without a name if it's none of our business.
 */
export interface LinkedHistory {
  links: { player: string; club: string | null; /** In the organizer's own tournaments without a club. */ own: boolean }[];
  players: { id: string; level: Level | null; first_name: string | null; last_name: string | null; nickname: string | null }[];
  matches: { id: string; position: number; round: number | null; a: string[]; b: string[]; outcome: Outcome; winner: Side | null; sets: SetScore[]; finished_at: string; tournament: string | null; club: string | null }[];
}
export interface LinkedRow extends LinkedHistory { scope: string }
// Workouts (0005_workouts.sql). Only ever the rows of whoever is signed in here
export interface WorkoutRow extends WorkoutFields { user_id: string }
export interface TickRow { user_id: string; day: string; workout: string; exercise: string }
export interface WorkoutSettingsRow extends WorkoutSettings { user_id: string }
export type EditAction = 'walkover' | 'early_end' | 'manual_result' | 'edit_result' | 'reopen' | 'reset';
export interface EditState { status: MatchStatus; outcome: Outcome | null; winner: Side | null; sets: SetScore[]; points_len?: number; edited?: boolean }
export interface MatchEditRow {
  id: string; match_id: string; tournament_id: string; actor_id: string | null; actor_role: Role | null;
  action: EditAction; prev_state: EditState | null; new_state: EditState; created_at: string;
}
