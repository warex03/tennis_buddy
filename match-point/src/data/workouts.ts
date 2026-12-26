// Someone's own workouts: fetching them, and drawing changes that aren't sent yet over them.
// Saving goes through the outbox like everything else, so a set can be ticked off in a gym without a signal.
import { mine, type Workout } from '@/domain/starters';
import type { WorkoutFields, WorkoutSettings } from '@/domain/workouts';
import { auth } from './auth';
import { db } from './db';
import { ask } from './errors';
import { WORKOUT_LANE } from './lanes';
import { applyOp, at, docsOf } from './ops';
import { who } from './outbox';
import { readTick, readWorkout, readWorkoutSettings } from './schemas';
import { signedIn } from './snapshot';
import { mark, readWorkoutDocs, replaceRows } from './store';
import { patience, sb } from './supabase';
import type { TickRow, WorkoutRow, WorkoutSettingsRow } from './types';

type Raw = Record<string, unknown>;
const LOADED = 'workouts';

/** Reloads this person's workouts and settings, and what they ticked off on `day`. */
export async function refreshWorkouts(uid: string, day: string): Promise<void> {
  await signedIn();
  const since = mark(), s = sb();
  const [workouts, ticks, settings] = await Promise.all([
    ask<Raw[]>(s.from('workouts').select('*').eq('user_id', uid).order('created_at').abortSignal(patience())).then(x => x.map(readWorkout)),
    ask<Raw[]>(s.from('workout_ticks').select('*').eq('user_id', uid).eq('day', day).abortSignal(patience())).then(x => x.map(readTick)),
    ask<Raw[]>(s.from('workout_settings').select('*').eq('user_id', uid).abortSignal(patience())).then(x => x.map(readWorkoutSettings)),
  ]);
  await db.transaction('rw', db.workouts, db.workout_ticks, db.workout_settings, db.meta, async () => {
    if (auth.get().me?.id !== uid) return; // signed out, or someone else signed in, while this was on its way
    await replaceRows(db.workouts, await db.workouts.toArray(), workouts, w => at.workout(w.id), w => w.id, since);
    // Ticks of earlier days stay on the server; this device only needs today's
    await replaceRows(db.workout_ticks, await db.workout_ticks.toArray(), ticks, t => at.tick(t.day, t.workout, t.exercise), t => [t.day, t.workout, t.exercise], since);
    await replaceRows(db.workout_settings, await db.workout_settings.toArray(), settings, x => at.workoutSettings(x.user_id), x => x.user_id, since);
    await db.meta.put({ key: LOADED, at: Date.now() });
  });
}

export interface AccountWorkouts {
  shown: Workout[]; removed: Workout[];
  /** `${workout}/${exercise}` of everything ticked off on the day. */
  ticks: ReadonlySet<string>;
  /** null when this person never changed them. */
  settings: WorkoutSettings | null;
  /** Fetched at least once. Before that, this device can't tell a starter workout from one this person has changed. */
  loaded: boolean;
}
export const tickKey = (workout: string, exercise: string): string => `${workout}/${exercise}`;

export async function loadWorkouts(uid: string, day: string): Promise<AccountWorkouts> {
  const d = await readWorkoutDocs();
  for (const { op } of await db.outbox.where('lane').equals(WORKOUT_LANE).sortBy('seq')) if ('user' in op && op.user === uid) applyOp(d, op, who());
  const own = <T extends { user_id: string }>(table: string) => docsOf<T>(d, table).filter(r => r.user_id === uid), saved: WorkoutFields[] = own<WorkoutRow>('workouts');
  return {
    ...mine(saved), ticks: new Set(own<TickRow>('workout_ticks').filter(t => t.day === day).map(t => tickKey(t.workout, t.exercise))),
    settings: own<WorkoutSettingsRow>('workout_settings')[0] ?? null, loaded: !!await db.meta.get(LOADED),
  };
}
/** How many changes have been waiting to be sent for more than 6 seconds. */
export const countUnsent = async (now: number): Promise<number> => (await db.outbox.where('lane').equals(WORKOUT_LANE).toArray()).filter(i => now - i.created_at > 6000).length;
