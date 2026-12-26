'use client';
// The interval timer. It runs outside React and counts towards end times, so it stays right when the page is busy
// or the phone slept in between.
import { phasesOf, type Intervals, type Phase } from '@/domain/workouts';
import { local } from './local';
import { createStore } from './store';

interface Timer { phases: Phase[]; at: number; /** Milliseconds left of this phase. */ left: number; running: boolean }
export const timer = createStore<Timer>({ phases: [], at: 0, left: 0, running: false });
/** Sound is about where this device is right now, so unlike the intervals it isn't part of the account. */
export const sound = createStore(true);

let end = 0, every: ReturnType<typeof setInterval> | undefined, audio: AudioContext | null = null, counted = 0;

function beep(pitch: number, seconds: number): void {
  if (!sound.get() || !audio) return;
  const tone = audio.createOscillator(), volume = audio.createGain(), now = audio.currentTime;
  tone.frequency.value = pitch; volume.gain.setValueAtTime(.25, now); volume.gain.exponentialRampToValueAtTime(.001, now + seconds);
  tone.connect(volume).connect(audio.destination); tone.start(); tone.stop(now + seconds);
}

function step(): void {
  const { phases } = timer.get(), now = Date.now(); let { at } = timer.get(), moved = false;
  while (at < phases.length && now >= end) { at++; moved = true; if (at < phases.length) end += phases[at].seconds * 1000 }
  if (at >= phases.length) { clearInterval(every); beep(520, .9); timer.set({ phases, at, left: 0, running: false }); return }
  const left = end - now, seconds = Math.ceil(left / 1000), work = phases[at].name === 'Work';
  if (moved) { counted = 0; beep(work ? 1050 : 600, .45) }
  else if (seconds <= 3 && seconds !== counted && !work) { counted = seconds; beep(800, .1) } // counts you in
  timer.set({ phases, at, left, running: true });
}

export function resetTimer(s: Intervals): void {
  clearInterval(every); const phases = phasesOf(s); timer.set({ phases, at: 0, left: phases[0].seconds * 1000, running: false });
}
export function pauseTimer(): void {
  if (!timer.get().running) return;
  clearInterval(every); timer.set(t => ({ ...t, left: Math.max(0, end - Date.now()), running: false }));
}
export function startTimer(s: Intervals): void {
  if (timer.get().running) return;
  // Browsers only allow sound that starts with a tap, so this can't be done earlier
  try { audio ??= new AudioContext(); void audio.resume() } catch { /* no sound here */ }
  if (timer.get().at >= timer.get().phases.length) resetTimer(s);
  end = Date.now() + timer.get().left; every = setInterval(step, 100); step();
}

export const loadSound = () => sound.set(local.get<boolean>('mp-sound') !== false);
/** `keep` remembers it on this device: only for people with an account. */
export const setSound = (on: boolean, keep: boolean) => { if (keep) local.set('mp-sound', on); sound.set(on) };
