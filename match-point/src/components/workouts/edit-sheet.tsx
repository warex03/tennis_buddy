'use client';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { GROUPS, exercise, search } from '@/domain/exercises';
import { exercisesOf, type Workout } from '@/domain/starters';
import { LIMITS, type WorkoutExercise, type WorkoutSettings } from '@/domain/workouts';
import { closeSheet, toast, useSure } from '@/lib/ui';
import { backToOriginal, choose, removeWorkout, saveWorkout } from '@/lib/workouts';
import { Picture } from './bits';

/** A new workout, or someone's own version of one. Nothing changes until Save. */
export function EditWorkoutSheet({ user, w, figure }: { user: string; w: Workout | null; figure: WorkoutSettings['figure'] }) {
  const [name, setName] = useState(w?.name ?? ''), [note, setNote] = useState(w?.note ?? '');
  const [list, setList] = useState<WorkoutExercise[]>(() => w ? exercisesOf(w).map(({ id, dose }) => ({ id, dose })) : []);
  const [adding, setAdding] = useState(false), [changed, setChanged] = useState(false), [armed, sure] = useSure();
  const change = (next: WorkoutExercise[]) => { setList(next); setChanged(true) };
  const swap = (i: number, j: number) => { const next = [...list]; [next[i], next[j]] = [next[j], next[i]]; change(next) };

  const missing = !name.trim() ? 'Give the workout a name.' : !list.length ? 'Add at least one exercise.' : '';
  const save = async () => { choose(await saveWorkout(user, { id: w?.id ?? null, created_at: w?.own ? w.created_at : undefined, name, note, exercises: list })); closeSheet() };
  const close = () => { if (changed && armed !== 'close') toast('Not saved yet. Close again to drop your changes.'); if (changed) sure('close', closeSheet); else closeSheet() };

  if (adding) return <SheetDialog title="Add exercises" onClose={() => setAdding(false)}><Picker list={list} change={change} figure={figure} /><Button variant="primary" onClick={() => setAdding(false)}>Done</Button></SheetDialog>;
  return (
    <SheetDialog title={w ? 'Edit workout' : 'New workout'} onClose={close}>
      <Field label="Name"><Input value={name} maxLength={LIMITS.name} autoFocus={!w} placeholder="Leg day" onChange={e => { setName(e.target.value); setChanged(true) }} /></Field>
      <Field label="Note"><textarea value={note} maxLength={LIMITS.note} rows={2} placeholder="How long it takes, how long to rest…" onChange={e => { setNote(e.target.value); setChanged(true) }} className="w-full rounded-lg border-[1.5px] bg-background px-2.5 py-2 text-base" /></Field>
      <div>
        <h3 className="text-[15px] font-semibold">Exercises</h3>
        <ol className="mt-1 border-b">
          {list.map((x, i) => {
            const e = exercise(x.id)!;
            return (
              <li key={x.id} className="border-t py-2.5">
                <div className="flex items-center gap-2">
                  <b className="flex-1 leading-tight">{e.name}</b>
                  <span className="flex shrink-0">
                    <Button variant="ghost" size="icon" className="[&_svg]:size-5" aria-label={`Move ${e.name} up`} disabled={!i} onClick={() => swap(i, i - 1)}><ArrowUp /></Button>
                    <Button variant="ghost" size="icon" className="[&_svg]:size-5" aria-label={`Move ${e.name} down`} disabled={i === list.length - 1} onClick={() => swap(i, i + 1)}><ArrowDown /></Button>
                    <Button variant="ghost" size="icon" className="[&_svg]:size-5" aria-label={`Remove ${e.name}`} onClick={() => change(list.filter(o => o !== x))}><X /></Button>
                  </span>
                </div>
                <Input aria-label={`Sets and reps for ${e.name}`} value={x.dose} maxLength={LIMITS.dose} placeholder="3 × 8" onChange={c => change(list.map(o => o === x ? { ...x, dose: c.target.value } : o))} />
              </li>
            );
          })}
          {!list.length && <li className="hint border-t py-3">No exercises yet.</li>}
        </ol>
        <Button className="mt-3" disabled={list.length >= LIMITS.exercises} onClick={() => setAdding(true)}><Plus className="size-5" />Add exercises</Button>
      </div>
      {missing && changed && <p className="hint">{missing}</p>}
      <Button variant="primary" disabled={!!missing} onClick={() => void save()}>Save</Button>
      {w && (
        <div className="flex flex-wrap gap-2.5">
          {w.starter && w.own && <Button onClick={() => sure('original', () => { backToOriginal(user, w.id); closeSheet() })}>{armed === 'original' ? 'Tap again to drop your changes' : 'Back to the original'}</Button>}
          <Button variant="destructive" onClick={() => sure('remove', () => { removeWorkout(user, w); closeSheet() })}>{armed === 'remove' ? `Tap again to ${w.starter ? 'remove' : 'delete'} it` : w.starter ? 'Remove workout' : 'Delete workout'}</Button>
        </div>
      )}
    </SheetDialog>
  );
}

function Picker({ list, change, figure }: { list: WorkoutExercise[]; change: (next: WorkoutExercise[]) => void; figure: WorkoutSettings['figure'] }) {
  const [text, setText] = useState(''), found = search({ text, equipment: '', muscle: '' });
  return (
    <>
      <Input type="search" aria-label="Search exercises" placeholder="Squat, wrist, throw…" value={text} onChange={e => setText(e.target.value)} />
      <div className="min-h-[40dvh]">
        {!found.length && <p className="hint">No exercise matches that.</p>}
        {GROUPS.map((g, i) => ({ ...g, list: found.filter(e => e.group === i) })).filter(g => g.list.length).map(g => (
          <section key={g.name} className="mb-4">
            <h3 className="mb-1 text-[15px] text-muted-foreground">{g.name}</h3>
            <ul>{g.list.map(e => {
              const on = list.some(x => x.id === e.id);
              return (
                <li key={e.id} className="border-t">
                  <button type="button" aria-pressed={on} disabled={!on && list.length >= LIMITS.exercises} onClick={() => change(on ? list.filter(x => x.id !== e.id) : [...list, { id: e.id, dose: e.dose }])} className="flex min-h-[58px] w-full items-center gap-3 py-1.5 text-left disabled:opacity-45">
                    <Picture index={exercise(e.id)!.picture} figure={figure} className="w-[60px] shrink-0 rounded" />
                    <span className="flex-1 leading-tight font-semibold">{e.name}<small className="mt-0.5 block text-sm font-normal text-muted-foreground">{e.equipment === 'None' ? 'No equipment' : e.equipment}</small></span>
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${on ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{on ? <Check className="size-5" /> : <Plus className="size-5" />}</span>
                  </button>
                </li>
              );
            })}</ul>
          </section>
        ))}
      </div>
    </>
  );
}
