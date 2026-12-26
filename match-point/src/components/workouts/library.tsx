'use client';
import { Field, Input, Select } from '@/components/ui/field';
import { EQUIPMENT, EXERCISES, GROUPS, MUSCLES, exercise, search, trains, type Equipment, type Filter, type Muscle } from '@/domain/exercises';
import type { WorkoutSettings } from '@/domain/workouts';
import { openSheet } from '@/lib/ui';
import { H2, Picture } from './bits';

export const NO_FILTER: Filter = { text: '', equipment: '', muscle: '' };
const TRAINED = (Object.keys(MUSCLES) as Muscle[]).filter(m => EXERCISES.some(e => { const t = trains(e); return t.main.includes(m) || t.also.includes(m) }));

export function Library({ filter: f, setFilter, figure }: { filter: Filter; setFilter: (f: Filter) => void; figure: WorkoutSettings['figure'] | null }) {
  const found = search(f), on = !!(f.text.trim() || f.equipment || f.muscle), groups = GROUPS.map((g, i) => ({ ...g, list: found.filter(e => e.group === i) })).filter(g => g.list.length);
  const ids = groups.flatMap(g => g.list.map(e => e.id));
  return (
    <section id="library" className="mt-16 scroll-mt-6 lg:mt-24">
      <h2 className={H2}>Exercise library</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">Open any exercise to see it in 3D. Turn the figure, slow it down, or play the common mistakes. The stronger the yellow, the harder that muscle works.</p>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <Field label="Search" className="col-span-2 sm:col-span-1"><Input type="search" placeholder="Squat, wrist, throw…" value={f.text} onChange={e => setFilter({ ...f, text: e.target.value })} /></Field>
        <Field label="Equipment"><Select value={f.equipment} onChange={e => setFilter({ ...f, equipment: e.target.value as Equipment | '' })}><option value="">Any</option>{EQUIPMENT.map(q => <option key={q} value={q}>{q === 'None' ? 'No equipment' : q}</option>)}</Select></Field>
        <Field label="Muscle"><Select value={f.muscle} onChange={e => setFilter({ ...f, muscle: e.target.value as Muscle | '' })}><option value="">Any</option>{TRAINED.map(m => <option key={m} value={m}>{MUSCLES[m]}</option>)}</Select></Field>
      </div>
      <p className="mt-2 flex min-h-11 items-center gap-4"><span aria-live="polite" className="font-semibold">{found.length ? `${found.length} exercise${found.length > 1 ? 's' : ''}` : 'No exercise matches that.'}</span>{on && <button type="button" className="link" onClick={() => setFilter(NO_FILTER)}>Clear filters</button>}</p>
      {groups.map(g => (
        <div key={g.name} className="mt-6 grid gap-x-10 gap-y-2 border-t-2 border-primary pt-5 md:grid-cols-[220px_1fr]">
          <div><h3 className="text-xl leading-tight font-extrabold">{g.name}</h3><p className="hint mt-1">{g.text}</p></div>
          <ul className="-mt-2">
            {g.list.map(e => (
              <li key={e.id} className="border-b last:border-b-0">
                <button type="button" onClick={() => openSheet({ type: 'exercise', id: e.id, list: ids, workout: null })} className="group grid w-full grid-cols-[84px_1fr] items-center gap-x-4 py-3 text-left sm:grid-cols-[84px_1fr_auto]">
                  <Picture index={exercise(e.id)!.picture} figure={figure} className="w-[84px] rounded-md" />
                  <span className="min-w-0"><b className="block text-lg leading-tight font-bold group-hover:underline">{e.name}</b><span className="mt-0.5 block text-[15px] leading-snug text-muted-foreground">{e.why}</span><span className="mt-1 block text-[15px] font-semibold sm:hidden">{e.dose}</span></span>
                  <span className="hidden text-right text-[15px] font-semibold sm:block">{e.dose}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
