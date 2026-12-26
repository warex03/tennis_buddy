'use client';
// What the /workouts page shows, and what its buttons do. People with an account have their own workouts, ticks and
// settings, the same on every device. Everyone else can look at the starter workouts and use the timer, and nothing they
// do is kept: not on a server, and not on this device either.
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect } from 'react';
import { auth, authReady, startAuth } from '@/data/auth';
import { Refused } from '@/data/errors';
import type { Op } from '@/data/ops';
import { dispatch, onRefused, startOutbox } from '@/data/outbox';
import { countUnsent, loadWorkouts, refreshWorkouts, type AccountWorkouts } from '@/data/workouts';
import { STARTERS, mine } from '@/domain/starters';
import { DEFAULT_SETTINGS, dayOf, type WorkoutFields, type WorkoutSettings } from '@/domain/workouts';
import { local, uuid } from './local';
import { useRefresh } from './refresh';
import { createStore } from './store';
import { toast, useNow } from './ui';

/** The figure and the timer of someone without an account. Gone when the page is closed. */
const visitor = createStore<WorkoutSettings>(DEFAULT_SETTINGS);
const NO_TICKS: ReadonlySet<string> = new Set();

// ---------- What the page sees ----------

export interface WorkoutsView extends AccountWorkouts {
  /** null for visitors, also for those who only signed in anonymously to score a match. They can't tick or save anything. */
  account: string | null;
  settings: WorkoutSettings;
  day: string;
  /** Why the account's workouts aren't here. */
  problem: 'offline' | 'refused' | null;
}
const accountId = (): string | null => { const me = auth.get().me; return me && !me.anonymous ? me.id : null };
const problem = createStore<WorkoutsView['problem']>(null);
export const useToday = (): string => dayOf(useNow(30_000));

/** undefined until it is clear who is here, so nobody sees the starter workouts flash by before their own. */
export function useWorkouts(day: string): WorkoutsView | undefined {
  const me = auth.use().me, account = me && !me.anonymous ? me.id : null, ready = authReady.use(), settings = visitor.use(), why = problem.use();
  const got = useLiveQuery(async () => account ? { account, day, view: await loadWorkouts(account, day) } : null, [account, day]);
  if (!ready) return undefined;
  if (!account) return { ...mine([]), account, ticks: NO_TICKS, settings, loaded: true, day, problem: null };
  if (!got || got.account !== account || got.day !== day) return undefined;
  return { ...got.view, account, settings: got.view.settings ?? DEFAULT_SETTINGS, day, problem: got.view.loaded ? null : why };
}

/** The workout that is open. With an account it is remembered on this device: a phone at the gym and a laptop at home needn't show the same one. */
const CHOSEN = 'mp-workout', chosen = createStore<string | null>(null);
export const useChosen = chosen.use;
export const choose = (id: string): void => { chosen.set(id); if (accountId()) local.set(CHOSEN, id) };

/** Changes of this account that have been waiting to be sent for a while. */
export const useUnsent = (account: string | null): number => { const now = useNow(3000); return useLiveQuery(() => account ? countUnsent(now) : 0, [account, now]) ?? 0 };

/** Starts sign-in, and for people with an account the outbox and the refreshes. Call it once, from the page. */
export function useWorkoutsSync(day: string): void {
  const me = auth.use().me, account = me && !me.anonymous ? me.id : null;
  useEffect(() => { startAuth(); return onRefused(r => toast(r.text)) }, []);
  useEffect(() => { if (account) { chosen.set(local.get<string>(CHOSEN)); startOutbox() } }, [account]);
  useRefresh(useCallback(() => void fetchMine(day), [day]));
}
async function fetchMine(day: string): Promise<void> {
  const uid = accountId(); if (!uid) return;
  try { await refreshWorkouts(uid, day); problem.set(null) } catch (e) {
    if (e instanceof Refused) console.error('workouts', e);
    problem.set(e instanceof Refused ? 'refused' : 'offline');
  }
}

// ---------- What the buttons do ----------

const send = (...ops: Op[]) => dispatch(...ops).catch(() => toast('This browser is out of storage, so nothing can be saved here.'));

export function tick(v: WorkoutsView, workout: string, exercises: string[], done: boolean): void {
  const user = v.account; if (user) void send(...exercises.map((exercise): Op => ({ type: 'tick', user, day: v.day, workout, exercise, done })));
}
export function saveSettings(v: WorkoutsView, change: Partial<WorkoutSettings>): void {
  if (v.account) void send({ type: 'save_workout_settings', user: v.account, change }); else visitor.set(s => ({ ...s, ...change }));
}

/** Saves a workout and returns its id. Without an id it is a new one. */
export async function saveWorkout(user: string, w: Pick<WorkoutFields, 'name' | 'note' | 'exercises'> & { id: string | null; created_at?: string }): Promise<string> {
  const id = w.id ?? uuid(), row: WorkoutFields = {
    id, name: w.name.trim(), note: w.note.trim(), exercises: w.exercises.map(x => ({ id: x.id, dose: x.dose.trim() })), removed: false, created_at: w.created_at ?? new Date().toISOString(),
  };
  await send({ type: 'save_workout', user, row }); return id;
}
/** A starter is only hidden, so it can come back; someone's own workout is gone. */
export function removeWorkout(user: string, w: WorkoutFields): void {
  const { id, name, note, exercises, created_at } = w;
  void send(STARTERS.some(s => s.id === id) ? { type: 'save_workout', user, row: { id, name, note, exercises, created_at, removed: true } } : { type: 'delete_workout', user, id });
}
/** Shows a hidden starter again, with the changes it had. */
export function bringBack(user: string, w: WorkoutFields): void {
  const { id, name, note, exercises, created_at } = w, s = STARTERS.find(x => x.id === id);
  const same = s && JSON.stringify([s.name, s.note, s.exercises]) === JSON.stringify([name, note, exercises]);
  if (same) backToOriginal(user, id); else void send({ type: 'save_workout', user, row: { id, name, note, exercises, created_at, removed: false } });
}
/** Drops someone's own version of a starter workout. */
export const backToOriginal = (user: string, id: string) => void send({ type: 'delete_workout', user, id });
