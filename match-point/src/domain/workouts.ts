// What is saved about workouts, and the interval timer's plan. The workouts everybody starts with are in starters.ts:
// that one needs the whole exercise library, and this file is also part of the tournament app.

export interface WorkoutExercise { /** Id in EXERCISES. */ id: string; /** Sets and reps, as this person wants them. */ dose: string }
/** What is saved about a workout. */
export interface WorkoutFields {
  /** The id of a starter workout, when this is someone's own version of it, or a uuid. */
  id: string;
  name: string;
  note: string;
  exercises: WorkoutExercise[];
  /** A starter workout this person doesn't want to see. Their own workouts are simply deleted. */
  removed: boolean;
  created_at: string;
}
export const LIMITS = { name: 60, note: 300, dose: 60, exercises: 40 } as const; // the same as in 0005_workouts.sql

/** "2026-12-26" where this device is: a session late in the evening still belongs to that day. */
export const dayOf = (t: number): string => { const d = new Date(t); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') };

// ---------- Settings and the interval timer ----------

export interface Intervals { /** Seconds. */ work: number; /** Seconds. */ rest: number; points: number; /** Seconds. */ changeover: number; games: number }
export interface WorkoutSettings extends Intervals { /** Which 3D figure shows the exercises. */ figure: 'male' | 'female' }

export const INTERVALS: { key: keyof Intervals; label: string; min: number; max: number; step: number; unit: string }[] = [
  { key: 'work', label: 'Work', min: 1, max: 60, step: 1, unit: ' s' },
  { key: 'rest', label: 'Rest between points', min: 5, max: 120, step: 5, unit: ' s' },
  { key: 'points', label: 'Points per game', min: 1, max: 20, step: 1, unit: '' },
  { key: 'changeover', label: 'Changeover rest', min: 10, max: 300, step: 10, unit: ' s' },
  { key: 'games', label: 'Games', min: 1, max: 12, step: 1, unit: '' },
];
export const INTERVAL_PRESETS: { name: string; intervals: Intervals }[] = [
  { name: 'Serve + 1', intervals: { work: 5, rest: 20, points: 8, changeover: 90, games: 4 } },
  { name: 'Rallies', intervals: { work: 8, rest: 20, points: 6, changeover: 90, games: 4 } },
  { name: 'Long points', intervals: { work: 15, rest: 25, points: 6, changeover: 90, games: 3 } },
];
export const DEFAULT_SETTINGS: WorkoutSettings = { figure: 'male', ...INTERVAL_PRESETS[1].intervals };
export const sameIntervals = (a: Intervals, b: Intervals): boolean => INTERVALS.every(({ key }) => a[key] === b[key]);

export interface Phase { name: 'Get ready' | 'Work' | 'Rest' | 'Changeover'; seconds: number; game: number; point: number }
/** The whole session as a flat list, starting with 5 seconds to get into position. */
export function phasesOf(s: Intervals): Phase[] {
  const out: Phase[] = [{ name: 'Get ready', seconds: 5, game: 1, point: 1 }];
  for (let game = 1; game <= s.games; game++) for (let point = 1; point <= s.points; point++) {
    out.push({ name: 'Work', seconds: s.work, game, point });
    if (point < s.points) out.push({ name: 'Rest', seconds: s.rest, game, point });
    else if (game < s.games) out.push({ name: 'Changeover', seconds: s.changeover, game, point });
  }
  return out;
}
/** Seconds in total, and seconds of hard work. */
export function lengthOf(s: Intervals): { total: number; work: number } {
  const sum = (list: Phase[]) => list.reduce((n, p) => n + p.seconds, 0), all = phasesOf(s).slice(1);
  return { total: sum(all), work: sum(all.filter(p => p.name === 'Work')) };
}
/** 45 → "45", 90 → "1:30". */
export const clock = (s: number): string => s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
