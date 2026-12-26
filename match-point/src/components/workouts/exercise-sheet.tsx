'use client';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { exercise } from '@/domain/exercises';
import type { WorkoutSettings } from '@/domain/workouts';
import { closeSheet, openSheet, type Sheet } from '@/lib/ui';
import { saveSettings, type WorkoutsView } from '@/lib/workouts';
import type { ExercisePlayer } from '@/vendor/talktofit/index.js';
import { Chip, FILES, Picture } from './bits';

type Shown = NonNullable<ReturnType<typeof exercise>>;

/** One exercise: the figure in 3D, how to do it, and what goes wrong. Back and Next go through the list it was opened from. */
export function ExerciseSheet({ s, v }: { s: Extract<Sheet, { type: 'exercise' }>; v: WorkoutsView }) {
  const [tries, setTries] = useState(0), e = exercise(s.id); if (!e) return null;
  const i = s.list.indexOf(e.id), show = (id: string | undefined) => { if (id) openSheet({ ...s, id }) };
  const dose = v.shown.find(w => w.id === s.workout)?.exercises.find(x => x.id === e.id)?.dose ?? e.dose;
  return (
    <SheetDialog wide title={e.name} onClose={closeSheet} tools={s.list.length > 1 && (
      <span className="-my-1.5 flex">
        <Button variant="ghost" size="icon" aria-label="Previous exercise" disabled={i <= 0} onClick={() => show(s.list[i - 1])}><ChevronLeft /></Button>
        <Button variant="ghost" size="icon" aria-label="Next exercise" disabled={i >= s.list.length - 1} onClick={() => show(s.list[i + 1])}><ChevronRight /></Button>
      </span>
    )}>
      <p className="hint -mt-3.5 font-semibold">{dose}</p>
      <Body key={tries} e={e} figure={v.settings.figure} setFigure={figure => saveSettings(v, { figure })} retry={() => setTries(n => n + 1)} />
    </SheetDialog>
  );
}

interface State { /** What this is about: another exercise or figure starts afresh. */ of: string; status: 'loading' | 'ready' | 'failed'; /** From 1; 0 shows all of them. */ muscle: number; /** Index in mistakes, or -1 for good form. */ mistake: number; playing: boolean }

/** Inside the dialog, so the canvas has a place in the page before the player starts. */
function Body({ e, figure, setFigure, retry }: { e: Shown; figure: WorkoutSettings['figure']; setFigure: (f: WorkoutSettings['figure']) => void; retry: () => void }) {
  const of = `${e.id}/${figure}`, fresh: State = { of, status: 'loading', muscle: 0, mistake: -1, playing: true };
  const [state, setState] = useState(fresh), [slow, setSlow] = useState(false), now = state.of === of ? state : fresh, ready = now.status === 'ready';
  const box = useRef<HTMLDivElement>(null), player = useRef<ExercisePlayer | null>(null), starting = useRef<Promise<ExercisePlayer | null> | null>(null), tapped = useRef<(muscle: number) => void>(() => undefined);

  // One player for as long as the dialog is open. three.js is only downloaded here, never with the page
  useEffect(() => {
    const canvas = document.createElement('canvas'); canvas.className = 'block size-full cursor-grab'; box.current!.append(canvas);
    let off = false, mine: ExercisePlayer | null = null;
    const start = import('@/vendor/talktofit/index.js').then(({ ExercisePlayer }) => {
      if (off) return null;
      mine = new ExercisePlayer(canvas, { data: FILES, accent: 0xe6f53c, background: 0x2468ad, onMuscle: m => tapped.current(m) });
      canvas.style.touchAction = 'pan-y'; // sideways turns the figure, up and down still scrolls the dialog
      return mine;
    });
    starting.current = start; start.catch(() => undefined); // the effect below says what went wrong
    return () => { off = true; player.current = null; mine?.dispose(); mine?.renderer.forceContextLoss(); canvas.remove() };
  }, []);

  useEffect(() => {
    let stale = false; const answer = (status: State['status']) => { if (!stale) setState({ of: `${e.id}/${figure}`, status, muscle: 0, mistake: -1, playing: true }) };
    starting.current?.then(async p => {
      if (!p || stale || !await p.load(e.id, figure, e.muscles.map(m => m[1])) || stale) return;
      player.current = p; p.play(); answer('ready');
    }).catch(x => { if (x instanceof Error && x.name === 'AbortError') return; console.error('3D view', x); answer('failed') });
    return () => { stale = true };
  }, [e, figure]);

  const isolate = (muscle: number) => { const p = player.current; if (!p || !ready) return; if (now.mistake >= 0) p.compare(null); p.select(muscle); setState({ ...now, muscle, mistake: -1 }) };
  const compare = (mistake: number) => { const p = player.current; if (!p || !ready) return; if (now.muscle) p.select(0); p.compare(e.mistakes[mistake] ?? null); setState({ ...now, muscle: 0, mistake }) };
  const toggle = () => { const p = player.current; if (!p) return; if (p.playing) p.pause(); else p.play(); setState({ ...now, playing: p.playing }) };
  const half = () => { const p = player.current; if (!p) return; p.speed = slow ? 1 : .5; setSlow(!slow) };
  useEffect(() => { tapped.current = m => isolate(m === now.muscle ? 0 : m) });

  return (
    <div className="grid gap-x-8 gap-y-4 md:grid-cols-[1.15fr_1fr]">
      <div>
        <div ref={box} role="img" aria-label={`3D figure doing the exercise: ${e.name}`} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-[#2468ad] md:aspect-square">
          {!ready && <Picture index={e.picture} figure={figure} className="absolute inset-x-0 top-1/2 -translate-y-1/2" />}
        </div>
        <p role="status" className="hint mt-2 min-h-[2.8em] sm:min-h-0">{ready ? 'Drag sideways to turn. Tap a muscle to single it out.' : now.status === 'loading' ? 'Loading 3D…' : 'The 3D view couldn’t load. Check the connection and try again.'}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {now.status === 'failed' ? <Button variant="primary" onClick={retry}>Try again</Button> : <>
            <Button disabled={!ready} onClick={toggle} className="min-w-[106px]">{now.playing ? <><Pause className="size-4" />Pause</> : <><Play className="size-4" />Play</>}</Button>
            <Chip on={slow} disabled={!ready} onClick={half}>Half speed</Chip>
          </>}
          <span role="group" aria-label="Figure" className="flex gap-2"><Chip on={figure === 'male'} onClick={() => setFigure('male')}>Man</Chip><Chip on={figure === 'female'} onClick={() => setFigure('female')}>Woman</Chip></span>
        </div>
      </div>
      <div className="grid content-start gap-5">
        <section>
          <h3 className="text-lg">How to do it</h3>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5">{e.steps.map(x => <li key={x}>{x}</li>)}</ol>
          <p className="mt-2.5"><b>Watch:</b> {e.tip}</p>
          <p className="mt-1.5"><b>Equipment:</b> {e.equipment === 'None' ? 'none' : e.equipment.toLowerCase()}</p>
        </section>
        {e.mistakes.length > 0 && <section><h3 className="text-lg">Common mistakes</h3><div className="mt-2 flex flex-wrap gap-2">
          <Chip on={now.mistake < 0} disabled={!ready} onClick={() => compare(-1)}>Good form</Chip>
          {e.mistakes.map((m, i) => <Chip key={m.id} on={now.mistake === i} disabled={!ready} onClick={() => compare(i)} className="aria-pressed:border-[#b3261e] aria-pressed:bg-[#b3261e] aria-pressed:text-white">{m.text}</Chip>)}
        </div></section>}
        <section><h3 className="text-lg">Muscles</h3><div className="mt-2 flex flex-wrap gap-2">{e.muscles.map(([name], i) => <Chip key={name} on={now.muscle === i + 1} disabled={!ready} onClick={() => isolate(now.muscle === i + 1 ? 0 : i + 1)}>{name}</Chip>)}</div></section>
        <a className="link self-start" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.name} exercise form`)}`}>Find real-life videos on YouTube</a>
      </div>
    </div>
  );
}
