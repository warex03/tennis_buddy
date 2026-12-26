'use client';
// The match being scored on this device. Every tap changes this first and draws in the same frame;
// saving happens right after, through the outbox.
import { createStore } from './store';
import { local } from './local';
import { closeSheet, toast } from './ui';
import { draftSets, playersOf, score, type Match, type ResultDraft } from '@/domain/match';
import { play, pointList, type Format, type Pair, type Side } from '@/domain/scoring';
import { auth } from '@/data/auth';
import { db } from '@/data/db';
import { deviceHash } from '@/data/device';
import { explain } from '@/data/errors';
import { dispatch, flushed, type Refusal } from '@/data/outbox';
import { perform, stillScoring } from '@/data/remote';
import { refreshTournament } from '@/data/snapshot';
import { putMatch } from '@/data/store';
import { loadTournament, toMatch, type TournamentView } from '@/data/view';

export interface Session {
  tid: string; id: string; a: string[]; b: string[]; fmt: Format; first: Side; so: Pair; swap: boolean; ev: string; rev: number;
  /** rev when this device got the match. A row at least this new that isn't ours means someone took it. */
  since: number;
}
/** Choosing who serves first. */
export interface Picking { tid: string; id: string; first: Side | null; so: Pair; swap: boolean; rev: number }

export const session = createStore<Session | null>(null);
export const picking = createStore<Picking | null>(null);
const keep = (s: Session | null) => { session.set(s); local.set('mp-live', s) };
export const scoreOf = (s: Session) => play(s.fmt, s.first, pointList(s.ev));

// ---------- Who serves first ----------

export const pick = (tid: string, m: Match) => picking.set({ tid, id: m.id, first: null, so: [0, 0], swap: m.swap, rev: m.rev });

export function chooseServer(v: TournamentView, side: Side, partner: number): void {
  const p = picking.get(), m = p && v.match(p.id); if (!p || !m) return;
  const so: Pair = side === 0 ? [partner, p.so[1]] : [p.so[0], partner], first = p.first ?? side;
  if (p.first == null && m.a.length > 1) { picking.set({ ...p, first, so }); return } // doubles: now the other team's server
  const busy = v.busy(m); if (busy) { toast(`${v.names.list([busy])[0]} is still playing.`); picking.set(null); return }
  const rev = Math.max(m.rev, p.rev) + 1, fmt = v.t.format;
  picking.set(null); keep({ tid: p.tid, id: m.id, a: m.a, b: m.b, fmt, first, so, swap: p.swap, ev: '', rev, since: rev });
  save(dispatch({ type: 'start_match', tid: p.tid, mid: m.id, first, order: so, swapped: p.swap, format: fmt, rev }));
}

// ---------- Scoring ----------

const save = (job: Promise<void>) => void job.catch(() => toast('This browser is out of storage, so the score can’t be saved.'));

/** Opens a match this device already holds. */
export function enter(tid: string, m: Match, fallback: Format): void {
  picking.set(null); keep({ tid, id: m.id, a: m.a, b: m.b, fmt: m.fmt ?? fallback, first: m.first ?? 0, so: m.so, swap: m.swap, ev: m.ev, rev: m.rev, since: m.rev });
}

let later: ReturnType<typeof setTimeout> | null = null;
function commit(): void {
  const s = session.get(); if (!s) return; const r = scoreOf(s), rev = s.rev + 1; keep({ ...s, rev });
  save(dispatch({ type: 'save_score', tid: s.tid, mid: s.id, points: s.ev, swapped: s.swap, rev, at: Date.now(), winner: r.winner, sets: r.over ? r.sets.map(x => ({ g: x.g, tb: x.tb, mtb: x.mtb })) : [] }));
}
const commitSoon = () => { later ??= setTimeout(() => { later = null; commit() }) }; // the screen first, saving right after
const commitNow = () => { if (later) { clearTimeout(later); later = null; commit() } };
const forget = () => { if (later) { clearTimeout(later); later = null } keep(null) };
/** A tap has been drawn but not queued yet. */
export const uncommitted = () => later !== null;

let lastTap = 0;
/** A finger landed on one half. Returns false when it was ignored. */
export function tap(w: Side): boolean {
  const s = session.get(), t = performance.now(); if (!s || t - lastTap < 180 || scoreOf(s).over) return false;
  lastTap = t; keep({ ...s, ev: s.ev + w }); commitSoon(); return true;
}
export function undo(): void {
  const s = session.get(); if (!s) return;
  if (s.ev) { keep({ ...s, ev: s.ev.slice(0, -1) }); commitSoon(); return }
  // No points left to undo: back to choosing the server, and the match is free again
  commitNow(); const rev = session.get()!.rev + 1; forget();
  save(dispatch({ type: 'release_match', tid: s.tid, mid: s.id, rev }));
  picking.set({ tid: s.tid, id: s.id, first: s.a.length > 1 ? s.first : null, so: s.so, swap: s.swap, rev });
}
export function switchSides(): void { const s = session.get(); if (s) { keep({ ...s, swap: !s.swap }); commitSoon() } }

/** Back to the list. A finished match is closed, so it can't be changed from here any more. */
export function leave(): void {
  commitNow(); const s = session.get(); if (!s) return; forget();
  if (scoreOf(s).over) save(dispatch({ type: 'close_match', tid: s.tid, mid: s.id })); else void putDown(s).catch(() => undefined);
}

/**
 * The server lets someone else carry on with a match 45 seconds after the device that holds it was last heard of, so the
 * scoring screen calls this every 15. Saved points count too: while some are on their way there is nothing to add.
 */
export async function checkIn(tid: string, mid: string): Promise<void> {
  if (document.hidden || await db.outbox.where('lane').equals(tid).count()) return;
  if (!await stillScoring(mid, true)) await refreshTournament(tid); // someone has it now, and the live update didn't reach us
}
/** Left in the middle of a match: the next person can carry on at once. */
async function putDown(s: Session): Promise<void> {
  if (await flushed(s.tid) && session.get()?.id !== s.id) await stillScoring(s.id, false);
}
/** The match went to someone else: stop at once, without sending anything more. */
export function kicked(text: string): void { forget(); picking.set(null); closeSheet(); toast(text) }

export function endEarly(d: ResultDraft): void {
  commitNow(); const s = session.get(); if (!s || d.type === 'played' || d.type === 'bye') return; const sets = draftSets(d, s.fmt, scoreOf(s).sets); forget();
  save(dispatch({ type: 'end_match', tid: s.tid, mid: s.id, outcome: d.type, winner: d.type === 'cancelled' ? null : d.winner, sets, rev: s.rev + 1, at: Date.now() }));
}

/** The running match as a Match, for the early-end form. */
export const asMatch = (s: Session): Match => ({ id: s.id, n: 0, round: null, a: s.a, b: s.b, status: 'ongoing', type: null, winner: null, sets: [], fmt: s.fmt, first: s.first, so: s.so, swap: s.swap, ev: s.ev, rev: s.rev, edited: false, at: null, holder: deviceHash() });

export function onRefusal(r: Refusal): void {
  const s = session.get(), p = picking.get();
  if ((s && r.refs.includes(s.id)) || (p && r.refs.includes(p.id))) kicked(r.text); else toast(r.text);
}

// ---------- Carrying on from another device, reopening ----------

/**
 * Takes a match from another device. The server only allows that once the device has gone quiet, unless an admin asks.
 * This one does wait for the answer: the other phone may be a few points ahead
 * of what we have seen, and opening with the old score would wipe those points.
 */
export async function takeOver(v: TournamentView, m: Match): Promise<void> {
  const op = { type: 'takeover_match' as const, tid: v.t.id, mid: m.id, rev: m.rev + 1 };
  if (v.offline) { await dispatch(op); enter(v.t.id, { ...m, rev: m.rev + 1 }, v.t.format); return }
  try {
    const row = (await perform(op, auth.get().me?.id ?? '')).matches![0];
    await db.transaction('rw', db.matches, () => putMatch(row)); enter(v.t.id, toMatch(row), v.t.format);
  } catch (e) { toast(explain(e)) }
}

/** Opens a finished match again, just before the point that ended it. */
export function reopen(v: TournamentView, m: Match): void {
  const busy = v.busy(m); if (busy) { toast(`${v.names.list([busy])[0]} is still playing.`); return }
  const fmt = m.fmt ?? v.t.format; let ev = m.ev; while (ev && score({ ...m, ev }, fmt).over) ev = ev.slice(0, -1);
  save(dispatch({ type: 'reopen_match', tid: v.t.id, mid: m.id, points: ev, format: fmt, rev: m.rev + 1, at: Date.now() }));
  enter(v.t.id, { ...m, ev, fmt, rev: m.rev + 1 }, fmt);
}

/** After a reload in the middle of a match: straight back to the score, including a tap that was never queued. */
export async function resume(): Promise<void> {
  const s = local.get<Session>('mp-live'); if (!s || session.get()) return;
  const v = await loadTournament(s.tid, auth.get().me?.id ?? null), m = v?.match(s.id);
  if (session.get()) return;
  if (!m || m.holder !== deviceHash() || m.status === 'ready' || playersOf(m).join() !== [...s.a, ...s.b].join()) { local.set('mp-live', null); return }
  session.set(s); if (s.ev !== m.ev || s.swap !== m.swap) commitSoon();
}
