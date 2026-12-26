// Everything that crosses the network is checked here: format JSON, RPC inputs, and rows coming back.
import { z } from 'zod';
import { DEFAULT_FORMAT, type Format } from '@/domain/scoring';
import { DEFAULT_SETTINGS, INTERVALS, LIMITS, type Intervals } from '@/domain/workouts';
import type { EditState, EntryRow, MatchEditRow, MatchRow, PlayerRow, TickRow, TournamentRow, WorkoutRow, WorkoutSettingsRow } from './types';
import { md5 } from './md5';

export const formatSchema = z.object({
  sets: z.union([z.literal(1), z.literal(3), z.literal(5)]),
  games: z.number().int().min(2).max(10),
  deuce: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  tb: z.enum(['all', 'last', 'adv', 'sudden']),
  tbTo: z.number().int().min(3).max(15),
  win2: z.boolean(),
  final: z.enum(['full', 'mtb']),
  mtbTo: z.number().int().min(5).max(21),
});

/** Fills gaps from the default format, so an older or hand-made row can never break the scoring engine. */
export const readFormat = (x: unknown): Format => {
  const r = formatSchema.safeParse({ ...DEFAULT_FORMAT, ...(x && typeof x === 'object' ? x : {}) });
  return r.success ? r.data : DEFAULT_FORMAT;
};

export const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
export const emailSchema = z.email();

const uuid = z.guid();
export const lineupRowSchema = z.object({
  id: uuid, position: z.number().int().min(1), round: z.number().int().min(1).nullable(),
  a1: uuid, a2: uuid.nullable(), b1: uuid.nullable(), b2: uuid.nullable(),
}).refine(m => (m.b1 === null ? m.a2 === null && m.b2 === null : (m.a2 === null) === (m.b2 === null)), 'A bye is one player per row')
  .refine(m => { const p = [m.a1, m.a2, m.b1, m.b2].filter(Boolean); return new Set(p).size === p.length }, 'A player is in there twice');
export const pointsSchema = z.string().regex(/^[01]*$/).max(4000);

const side = z.union([z.literal(0), z.literal(1)]);
const pair = z.tuple([z.number(), z.number()]);
const setScore = z.object({ g: pair, tb: pair.nullish(), mtb: z.boolean().nullish().transform(x => x ?? false), part: z.literal(true).optional() });
const setsSchema = z.array(setScore).catch([]);

type Raw = Record<string, unknown>;
const iso = (x: unknown): string | null => { if (typeof x !== 'string') return null; const t = Date.parse(x); return Number.isNaN(t) ? null : new Date(t).toISOString() };
const now0 = new Date(0).toISOString();

/** `hashed` is true for rows from Broadcast and from the public link, whose device id is already md5. */
export function readMatch(r: Raw, hashed = false): MatchRow {
  const device = typeof r.device_id === 'string' ? (hashed ? r.device_id : md5(r.device_id)) : null;
  const order = pair.safeParse(r.server_order);
  return {
    id: r.id as string, tournament_id: r.tournament_id as string, position: Number(r.position), round: (r.round as number) ?? null,
    a1: r.a1 as string, a2: (r.a2 as string) ?? null, b1: (r.b1 as string) ?? null, b2: (r.b2 as string) ?? null,
    status: r.status as MatchRow['status'], outcome: (r.outcome as MatchRow['outcome']) ?? null, winner: side.nullable().catch(null).parse(r.winner ?? null),
    format: r.format ? readFormat(r.format) : null, first_side: side.nullable().catch(null).parse(r.first_side ?? null),
    server_order: order.success ? order.data : [0, 0], swapped: !!r.swapped, points: pointsSchema.catch('').parse(r.points ?? ''),
    sets: setsSchema.parse(r.sets ?? []) as MatchRow['sets'], rev: Number(r.rev) || 0, device_id: device, scorer_id: null,
    edited: !!r.edited, edited_by: (r.edited_by as string) ?? null, edited_at: iso(r.edited_at), finished_at: iso(r.finished_at), updated_at: iso(r.updated_at) ?? now0,
  };
}

export function readTournament(r: Raw, hashed = false): TournamentRow {
  return {
    id: r.id as string, club_id: (r.club_id as string) ?? null, owner_id: (r.owner_id as string) ?? null, slug: r.slug as string, name: r.name as string,
    kind: r.kind === 'doubles' ? 'doubles' : 'singles', format: readFormat(r.format), is_public: !!r.is_public,
    offline_device_id: typeof r.offline_device_id === 'string' ? (hashed ? r.offline_device_id : md5(r.offline_device_id)) : null,
    offline_at: iso(r.offline_at), finished_at: iso(r.finished_at), created_at: iso(r.created_at) ?? now0, updated_at: iso(r.updated_at) ?? now0,
  };
}

export function readPlayer(r: Raw): PlayerRow {
  return {
    id: r.id as string, club_id: (r.club_id as string) ?? null, owner_id: (r.owner_id as string) ?? null,
    first_name: (r.first_name as string) ?? '', last_name: (r.last_name as string) ?? '', nickname: (r.nickname as string) ?? '',
    level: (r.level as PlayerRow['level']) ?? null, reclub_user_id: (r.reclub_user_id as string) ?? null,
    removed_at: iso(r.removed_at), created_at: iso(r.created_at) ?? now0, updated_at: iso(r.updated_at) ?? now0,
  };
}

const readEditState = (x: unknown): EditState | null => {
  if (!x || typeof x !== 'object') return null;
  const s = x as Raw;
  return { ...(s as unknown as EditState), outcome: (s.outcome as EditState['outcome']) ?? null, winner: side.nullable().catch(null).parse(s.winner ?? null), sets: setsSchema.parse(s.sets ?? []) as EditState['sets'] };
};
export const readEdit = (r: Raw): MatchEditRow => ({ ...(r as unknown as MatchEditRow), prev_state: readEditState(r.prev_state), new_state: readEditState(r.new_state)! });

const level = z.enum(['newbie', 'beginner', 'intermediate', 'advanced']).nullable().catch(null);
export const linkedSchema = z.object({
  links: z.array(z.object({ player: z.string(), club: z.string().nullable(), own: z.boolean() })),
  players: z.array(z.object({ id: z.string(), level, first_name: z.string().nullable(), last_name: z.string().nullable(), nickname: z.string().nullable() })),
  matches: z.array(z.object({
    id: z.string(), position: z.number(), round: z.number().nullable(), a: z.array(z.string()), b: z.array(z.string()),
    outcome: z.enum(['played', 'walkover', 'retired', 'default']), winner: side.nullable(), sets: setsSchema.transform(x => x as MatchRow['sets']),
    finished_at: z.string(), tournament: z.string().nullable(), club: z.string().nullable(),
  })),
});
export const addableSchema = z.array(z.object({ id: z.string(), first_name: z.string(), last_name: z.string(), nickname: z.string(), level, clubs: z.array(z.string()) }));

// ---------- Workouts ----------

const workoutExercise = z.object({ id: z.string().min(1).max(80), dose: z.string().trim().max(LIMITS.dose) });
export const workoutSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: z.string().trim().min(1).max(LIMITS.name), note: z.string().trim().max(LIMITS.note),
  exercises: z.array(workoutExercise).max(LIMITS.exercises), removed: z.boolean(), created_at: z.string(),
});
const range = (key: keyof Intervals) => { const { min, max } = INTERVALS.find(i => i.key === key)!; return z.number().int().min(min).max(max) };
export const workoutSettingsSchema = z.object({ figure: z.enum(['male', 'female']), work: range('work'), rest: range('rest'), points: range('points'), changeover: range('changeover'), games: range('games') });

export const readWorkout = (r: Raw): WorkoutRow => ({
  user_id: r.user_id as string, id: r.id as string, name: r.name as string, note: (r.note as string) ?? '',
  exercises: z.array(workoutExercise).catch([]).parse(r.exercises), removed: !!r.removed, created_at: iso(r.created_at) ?? now0,
});
export const readTick = (r: Raw): TickRow => ({ user_id: r.user_id as string, day: r.day as string, workout: r.workout as string, exercise: r.exercise as string });
export const readWorkoutSettings = (r: Raw): WorkoutSettingsRow => ({ user_id: r.user_id as string, ...workoutSettingsSchema.catch(DEFAULT_SETTINGS).parse(r) });

// What the public endpoint of the database may return. Unknown keys are dropped on purpose.
export const publicPayloadSchema = z.object({
  tournament: z.object({
    id: z.string(), slug: z.string(), name: z.string(), kind: z.enum(['singles', 'doubles']), format: z.unknown(), is_public: z.boolean(),
    offline_device_id: z.string().nullable(), finished_at: z.string().nullable(), created_at: z.string(), updated_at: z.string(),
  }),
  players: z.array(z.object({ id: z.string(), first_name: z.string(), last_initials: z.string(), nickname: z.string(), removed: z.boolean() })),
  matches: z.array(z.record(z.string(), z.unknown())),
});

/** "DC" → "D C", so the naming rules read the same initials from it as from a full last name. */
export const spaced = (initials: string): string => [...initials].join(' ');

/** What the public link shows, as the rows a member would get. */
export function readShared(data: unknown): { t: TournamentRow; entries: EntryRow[]; matches: MatchRow[]; players: PlayerRow[] } {
  const p = publicPayloadSchema.parse(data), t = readTournament(p.tournament, true);
  return {
    t, matches: p.matches.map(m => readMatch(m, true)),
    // Names are told apart among everyone in the answer, exactly like on the public page
    entries: p.players.map(x => ({ tournament_id: t.id, player_id: x.id, away: false })),
    // The dates are made up: they keep the order of the answer, which decides who is Ana 1 and who is Ana 2
    players: p.players.map((x, i) => readPlayer({ ...x, last_name: spaced(x.last_initials), removed_at: x.removed ? now0 : null, created_at: new Date(i).toISOString() })),
  };
}
