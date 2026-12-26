'use client';
import { Box, Pencil, Plus } from 'lucide-react';
import { auth } from '@/data/auth';
import { configured } from '@/data/supabase';
import { tickKey } from '@/data/workouts';
import { trainsAll, type Muscle } from '@/domain/exercises';
import { exercisesOf } from '@/domain/starters';
import { openSheet } from '@/lib/ui';
import { bringBack, choose, tick, useChosen, useUnsent, type WorkoutsView } from '@/lib/workouts';
import { Chip, Picture } from './bits';
import { MuscleMap } from './muscle-map';

const LINK = 'min-h-11 font-semibold underline decoration-white/50 underline-offset-4';

/** The blue panel: which workout, its exercises, and the muscles it trains. Only people with an account can tick them off. */
export function Today({ v, onMuscle }: { v: WorkoutsView | undefined; onMuscle: (m: Muscle) => void }) {
  const chosen = useChosen();
  // Before the first answer from the server, showing the starter workouts would pass them off as this person's own
  if (!v || (!v.loaded && !v.problem)) return <Panel><p role="status" className="min-h-[420px]">Loading your workouts…</p></Panel>;

  const w = v.shown.find(x => x.id === chosen) ?? v.shown[0], user = v.loaded ? v.account : null;
  const list = w ? exercisesOf(w) : [], done = list.filter(e => v.ticks.has(tickKey(w.id, e.id))).length, muscles = trainsAll(list);
  return (
    <Panel>
      <Status v={v} />
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <div role="group" aria-label="Workout" className="flex flex-wrap gap-2">
            {v.shown.map(x => <Chip key={x.id} court on={x.id === w?.id} onClick={() => choose(x.id)}>{x.name}</Chip>)}
            {user && <button type="button" onClick={() => openSheet({ type: 'editWorkout', id: null })} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-[15px] font-semibold"><Plus className="size-5" />New workout</button>}
          </div>
          {w ? <>
            {w.note && <p className="mt-4">{w.note}</p>}
            <ul className="mt-3 border-b border-white/35">
              {list.map(e => (
                <li key={e.id} className="flex items-center gap-3 border-t border-white/35 py-1.5">
                  {!v.account ? (
                    <div className="flex min-h-[60px] flex-1 flex-col justify-center leading-tight"><b className="font-semibold">{e.name}</b><span className="mt-0.5 text-[15px] text-white/85">{e.dose}</span></div>
                  ) : <label className="flex min-h-[60px] flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={v.ticks.has(tickKey(w.id, e.id))} onChange={x => tick(v, w.id, [e.id], x.target.checked)}
                      className="peer size-[26px] shrink-0 appearance-none rounded-full border-2 border-white checked:border-[#e4ff3a] checked:bg-[#e4ff3a] checked:bg-[radial-gradient(circle_at_-20%_50%,transparent_54%,#fff_55%_62%,transparent_63%)] focus-visible:outline-[#e4ff3a]" />
                    <span className="leading-tight peer-checked:opacity-75"><b className={`font-semibold ${v.ticks.has(tickKey(w.id, e.id)) ? 'line-through' : ''}`}>{e.name}</b><span className="mt-0.5 block text-[15px] text-white/85">{e.dose}</span></span>
                  </label>}
                  <button type="button" aria-label={`Show ${e.name} in 3D`} onClick={() => openSheet({ type: 'exercise', id: e.id, list: list.map(x => x.id), workout: w.id })} className="relative shrink-0 overflow-hidden rounded-md outline-offset-2">
                    <Picture index={e.picture} figure={v.settings.figure} className="w-[84px]" />
                    <span className="absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded bg-[#0b0f14]/70 px-1 py-0.5 text-xs leading-none font-bold"><Box className="size-3" />3D</span>
                  </button>
                </li>
              ))}
            </ul>
            {v.account && <div className="mt-1 flex flex-wrap items-center justify-between gap-x-5">
              <span aria-live="polite" className="py-2.5 font-semibold">{done === list.length ? 'Workout done' : `${done} of ${list.length} done today`}</span>
              <span className="flex gap-x-5">
                {done > 0 && <button type="button" className={LINK} onClick={() => tick(v, w.id, list.map(e => e.id), false)}>Clear ticks</button>}
                {user && <button type="button" className={`inline-flex items-center gap-1.5 ${LINK}`} onClick={() => openSheet({ type: 'editWorkout', id: w.id })}><Pencil className="size-4" />Edit workout</button>}
              </span>
            </div>}
          </> : <p className="mt-5">You removed all the workouts. Make a new one, or bring one back.</p>}
          {user && v.removed.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-4 text-[15px] text-white/85">Removed:{v.removed.map(x => <button key={x.id} type="button" className={LINK} onClick={() => { bringBack(user, x); choose(x.id) }}>Bring back {x.name}</button>)}</p>
          )}
        </div>
        <MuscleMap main={muscles.main} also={muscles.also} onPick={onMuscle} />
      </div>
    </Panel>
  );
}

const Panel = ({ children }: { children: React.ReactNode }) => (
  <section aria-label="Today’s workout" className="-mx-4 bg-[#0b3d91] px-4 py-6 text-white sm:mx-0 sm:rounded-2xl sm:p-8 [&_:focus-visible]:outline-[#e4ff3a]">{children}</section>
);

/** Whose workouts these are, and what is wrong if they aren't up to date. */
function Status({ v }: { v: WorkoutsView }) {
  const { expired } = auth.use(), unsent = useUnsent(v.account);
  const text = !configured ? '' : !v.account ? 'Sign in to tick off exercises, change these workouts and make your own. Without an account nothing is saved.'
    : expired ? 'Sign in again to send and receive changes.'
    : v.problem === 'offline' ? 'Can’t reach the server, so these are the starter workouts. Yours will be here once there is a connection.'
    : v.problem ? 'Your workouts couldn’t be loaded, so these are the starter workouts. Try again later.'
    : unsent ? 'Your last changes are on this device and will be sent once there is a connection.' : '';
  if (!text) return null;
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[10px] bg-white/12 px-4 py-3 text-[15px] leading-snug">
      <span className="min-w-0 flex-[1_1_260px]">{text}</span>
      {(!v.account || expired) && <a href="/login" className="inline-flex min-h-11 items-center rounded-[9px] bg-white px-4 font-bold text-[#0b3d91]">Sign in</a>}
    </div>
  );
}
