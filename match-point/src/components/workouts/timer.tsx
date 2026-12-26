'use client';
import { Volume2, VolumeX } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Stepper } from '@/components/ui/field';
import { DEFAULT_SETTINGS, INTERVALS, INTERVAL_PRESETS, clock, lengthOf, sameIntervals, type Intervals } from '@/domain/workouts';
import { loadSound, pauseTimer, resetTimer, setSound, sound, startTimer, timer } from '@/lib/interval-timer';
import { useAwake } from '@/lib/ui';
import { saveSettings, type WorkoutsView } from '@/lib/workouts';
import { Chip, H2 } from './bits';

const time = (s: number) => `${clock(s)}${s < 60 ? ' s' : ' min'}`;

export function IntervalTimer({ v }: { v: WorkoutsView | undefined }) {
  const s = v?.settings ?? DEFAULT_SETTINGS, { phases, at, left, running } = timer.use(), loud = sound.use();
  const { work, rest, points, changeover, games } = s;
  useEffect(loadSound, []);
  // Also when the settings arrive from another device, but never in the middle of a session
  useEffect(() => { if (!timer.get().running) resetTimer({ work, rest, points, changeover, games }) }, [work, rest, points, changeover, games]);
  useAwake(running);

  const change = (i: Partial<Intervals>) => { if (!v) return; pauseTimer(); saveSettings(v, i) };
  const phase = phases.at(at), over = phases.length > 0 && at >= phases.length, seconds = Math.max(0, Math.ceil(left / 1000)), sum = lengthOf(s);
  return (
    <section id="timer" className="mt-16 scroll-mt-6 lg:mt-24">
      <h2 className={H2}>Match-pace interval timer</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">Use it with the footwork drills. Points last seconds, so train hard and short, then recover as you would between points.</p>
      <div className="mt-6 grid gap-x-12 gap-y-6 md:grid-cols-[1.1fr_1fr]">
        <div>
          <div className={`grid min-h-[260px] content-center justify-items-center rounded-2xl p-6 text-center md:min-h-[320px] ${phase?.name === 'Work' ? 'bg-[#e4ff3a] text-[#0b0f14]' : 'bg-[#0b3d91] text-white'}`}>
            <p aria-live="polite" className="text-[22px] font-bold">{over ? 'Done' : phase?.name ?? 'Get ready'}</p>
            <p role="timer" className="num text-[clamp(96px,22vw,168px)] leading-[.95] font-extrabold">{phase ? clock(seconds) : over ? 0 : 5}</p>
            <p>{over ? 'Walk, breathe and drink some water.' : `Game ${phase?.game ?? 1} of ${games}, point ${phase?.point ?? 1} of ${points}`}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <Button variant="primary" className="min-h-[52px] flex-1" disabled={!v} onClick={() => running ? pauseTimer() : startTimer(s)}>{running ? 'Pause' : at > 0 && !over ? 'Resume' : 'Start'}</Button>
            <Button className="min-h-[52px] flex-1" disabled={!v} onClick={() => resetTimer(s)}>Reset</Button>
            <Button className="min-h-[52px]" aria-pressed={loud} aria-label="Sound" onClick={() => setSound(!loud, !!v?.account)}>{loud ? <><Volume2 className="size-5" />On</> : <><VolumeX className="size-5" />Off</>}</Button>
          </div>
        </div>
        <div>
          <div role="group" aria-label="Presets" className="mb-3 flex flex-wrap gap-2">{INTERVAL_PRESETS.map(p => <Chip key={p.name} on={sameIntervals(p.intervals, s)} disabled={!v} onClick={() => change(p.intervals)}>{p.name}</Chip>)}</div>
          {INTERVALS.map(i => (
            <div key={i.key} className="grid grid-cols-[1fr_176px] items-center gap-3 border-t py-2">
              <span>{i.label}</span><Stepper label={i.label} value={s[i.key]} min={i.min} max={i.max} step={i.step} unit={i.unit} onChange={x => change({ [i.key]: x })} />
            </div>
          ))}
          <p className="mt-2 border-t pt-3 font-semibold">Total {time(sum.total)}, with {time(sum.work)} of hard work</p>
          <p className="hint mt-2">Based on published match data: <a className="link" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2465283">5–10 seconds of work with 10–20 seconds of rest</a>, and the <a className="link" href="https://itftennis.com/media/2297/conditioning-overview.pdf">ITF’s figure</a> of 15–25 seconds of rest per point.</p>
        </div>
      </div>
    </section>
  );
}
