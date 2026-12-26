'use client';
import { useEffect, useState } from 'react';
import { Toast } from '@/components/app/bits';
import { HEADER_LINK, SiteHeader } from '@/components/site-header';
import type { Muscle } from '@/domain/exercises';
import { sheet, startNav } from '@/lib/ui';
import { useToday, useWorkouts, useWorkoutsSync } from '@/lib/workouts';
import { Advice } from './advice';
import { Credits } from './credits';
import { EditWorkoutSheet } from './edit-sheet';
import { ExerciseSheet } from './exercise-sheet';
import { Library, NO_FILTER } from './library';
import { IntervalTimer } from './timer';
import { Today } from './today';

/** Prerendered and kept on the device like the rest of the app. Who is here, and their own workouts, are filled in by the browser. */
export function WorkoutsPage() {
  const day = useToday(); useWorkoutsSync(day);
  const v = useWorkouts(day), s = sheet.use(), [filter, setFilter] = useState(NO_FILTER);
  useEffect(startNav, []); // the phone's back button closes an open sheet
  const byMuscle = (muscle: Muscle) => { setFilter({ ...NO_FILTER, muscle }); document.getElementById('library')?.scrollIntoView() };

  return (
    <div className="min-h-dvh">
      <SiteHeader>{v?.account && <a href="/dashboard" className={HEADER_LINK}>Dashboard</a>}</SiteHeader>
      <main className="mx-auto max-w-[1080px] px-4 pb-20 sm:px-6">
        <h1 className="mt-5 text-[clamp(34px,6vw,56px)] leading-none font-extrabold tracking-tight text-balance lg:mt-8">Tennis strength and conditioning</h1>
        <p className="mt-4 mb-7 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">Pick a workout for today. The map shows the muscles it trains. Tap a muscle to see every exercise for it, or a picture to see the movement in 3D.</p>
        <Today v={v} onMuscle={byMuscle} />
        <Library filter={filter} setFilter={setFilter} figure={v?.settings.figure ?? null} />
        <IntervalTimer v={v} />
        <Advice />
        <Credits />
      </main>
      {v && s?.type === 'exercise' && <ExerciseSheet s={s} v={v} />}
      {v?.account && s?.type === 'editWorkout' && <EditWorkoutSheet key={s.id} user={v.account} w={v.shown.find(w => w.id === s.id) ?? null} figure={v.settings.figure} />}
      <Toast top={!!s} />
    </div>
  );
}
