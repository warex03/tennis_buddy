// The workouts everybody starts with, and how someone's own changes replace them.
import { exercise } from './exercises';
import type { WorkoutFields } from './workouts';

export interface Workout extends WorkoutFields {
  /** One of STARTERS, changed or not. */
  starter: boolean;
  /** Saved by this person. A starter workout without changes is only in the code. */
  own: boolean;
}

const starter = (id: string, name: string, note: string, list: string[]): WorkoutFields =>
  ({ id, name, note, exercises: list.map(e => ({ id: e, dose: exercise(e)!.dose })), removed: false, created_at: new Date(0).toISOString() });

// Saved workouts and ticks refer to these ids, so they must not change.
export const STARTERS: WorkoutFields[] = [
  starter('strength-a', 'Strength A', 'About 50 minutes. Rest 2 minutes after leg lifts, 60–90 seconds after the others.',
    ['medicine-ball-rotational-throw', 'trap-bar-deadlift', 'dumbbell-bulgarian-split-squat', 'dumbbell-row-unilateral', 'pallof-press', 'single-leg-standing-calf-raise']),
  starter('strength-b', 'Strength B', 'About 50 minutes. Leave at least a day after Strength A.',
    ['skater-bound', 'dumbbell-goblet-squat', 'single-leg-dumbbell-romanian-deadlift', 'dumbbell-lateral-lunge', 'neutral-grip-pull-up', 'cable-standing-low-to-high-wood-chopper', 'dumbbell-farmer-carry']),
  starter('conditioning', 'Conditioning', 'About 30 minutes on court. Use the timer below for the work and rest.',
    ['lateral-ladder-drill', 'running-intervals', 'cone-drill', 'side-shuttle', 'forward-and-backward-shuffle', 'jump-rope']),
  starter('arm-care', 'Arm care', 'About 15 minutes, light and slow, after you play.',
    ['band-external-rotation', 'band-high-face-pull', 'prone-y-t-raises', 'push-up-plus', 'loaded-wrist-extensor-eccentric', 'controlled-forearm-pronation-supination', 'sleeper-stretch']),
  starter('warm-up', 'Warm-up', 'About 8 minutes before any session or match. Jog for 2 minutes first.',
    ['worlds-greatest-stretch', 'quadruped-thoracic-rotation', '90-90-hip-switches', 'banded-monster-walk', 'pogo-hops']),
];

/**
 * Everything one person sees. A saved workout with the id of a starter takes its place; without one the starter comes
 * from the code. That way nothing has to be copied into an account first, two devices can't make double copies, and
 * deleting the saved version brings the original back.
 */
export function mine(saved: WorkoutFields[]): { shown: Workout[]; removed: Workout[] } {
  const by = new Map(saved.map(w => [w.id, w])), ids = new Set(STARTERS.map(w => w.id));
  const all = [
    ...STARTERS.map((s): Workout => ({ ...(by.get(s.id) ?? s), starter: true, own: by.has(s.id) })),
    ...saved.filter(w => !ids.has(w.id)).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map((w): Workout => ({ ...w, starter: false, own: true })),
  ];
  return { shown: all.filter(w => !w.removed), removed: all.filter(w => w.removed) };
}

/** Exercises this version of the app knows, with this person's sets and reps. */
export const exercisesOf = (w: Pick<WorkoutFields, 'exercises'>) => w.exercises.flatMap(x => { const e = exercise(x.id); return e ? [{ ...e, dose: x.dose }] : [] });
