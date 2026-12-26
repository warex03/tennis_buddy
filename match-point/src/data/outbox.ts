// The ordered queue between the screens and the server. A change is written here first, so it shows at once and
// survives a reload, and then goes out in the order it was made: strictly one by one per tournament.
import { db, serverTables, type OutboxItem } from './db';
import { auth, hasSession, onSession } from './auth';
import { deviceHash } from './device';
import { Refused, Unreachable, say } from './errors';
import { ROOT_LANE } from './lanes';
import { applyOp, at, coalesce, idsOf, lagOf, laneOf, tournamentOf, type Op, type Who } from './ops';
import { perform, type Answer } from './remote';
import { refreshTournament } from './snapshot';
import { putClubMember, putMatch, putTournament, putTournamentMember, readDocs, readWorkoutDocs, writeDiff } from './store';
import { configured } from './supabase';
import type { DocMap } from './sync';

export const who = (): Who => ({ device: deviceHash(), uid: auth.get().me?.id ?? null });

// ---------- In ----------

let tail: Promise<unknown> = Promise.resolve();
/**
 * Records one or more changes on this device. Calls are written in the order they were made.
 * In Offline mode they go straight into the offline copy and nothing is sent until Sync.
 */
export function dispatch(...ops: Op[]): Promise<void> {
  const job = tail.then(() => db.transaction('rw', db.outbox, db.offline_copies, async () => { for (const op of ops) await record(op) }));
  tail = job.catch(() => undefined);
  return job.then(() => kick());
}

async function record(op: Op): Promise<void> {
  const tid = tournamentOf(op), copy = tid ? await db.offline_copies.get(tid) : undefined;
  if (copy) { const docs = { ...copy.docs }; applyOp(docs, op, who()); await db.offline_copies.put({ ...copy, docs }); return }

  const lane = laneOf(op), now = Date.now(), due = now + lagOf(op);
  const ahead = await db.outbox.where('lane').anyOf([lane, ROOT_LANE]).sortBy('seq'), last = ahead.at(-1);
  const merged = last && last.lane === lane ? coalesce(last.op, op) : null;
  if (last && merged) { await db.outbox.put({ ...last, ...idsOf(merged), op: merged, version: last.version + 1, due: last.tries ? last.due : Math.min(last.due, due) }); return }
  // Nothing can merge with the changes before this one any more, so they needn't wait
  for (const i of ahead) if (!i.tries && i.due > now) await db.outbox.update(i.seq!, { due: now });
  await db.outbox.add({ lane, op, ...idsOf(op), version: 0, created_at: now, due, tries: 0 });
}

// ---------- Out ----------

export interface Refusal { op: Op; refs: string[]; code: string; text: string }
const refusedFns = new Set<(r: Refusal) => void>();
export const onRefused = (fn: (r: Refusal) => void) => { refusedFns.add(fn); return () => { refusedFns.delete(fn) } };

let timer: ReturnType<typeof setTimeout> | null = null, timerAt = Infinity;
/** Looks at the queue after `ms`. An earlier look that is already planned stays. */
export function kick(ms = 0): void {
  const t = Date.now() + ms; if (timer && t >= timerAt) return;
  if (timer) clearTimeout(timer);
  timerAt = t; timer = setTimeout(() => { timer = null; timerAt = Infinity; void pump() }, ms);
}

let running = false, again = false;
async function pump(): Promise<void> {
  if (running) { again = true; return }
  running = true;
  try { await alone(drain) } catch (e) { console.error('outbox', e); kick(5000) } finally { running = false; if (again) { again = false; kick() } }
}
/** Two tabs of the same browser share one queue, so only one of them may send at a time. */
const alone = (fn: () => Promise<void>): Promise<void> => navigator.locks ? navigator.locks.request('match-point-outbox', fn) as Promise<void> : fn();

/**
 * What may go out now: the first change of each tournament. Root changes (clubs, players, new tournaments)
 * wait for everything before them and hold back everything after them.
 */
export function ready(items: readonly OutboxItem[], now: number): { send: OutboxItem[]; next: number } {
  const send: OutboxItem[] = [], seen = new Set<string>(); let next = Infinity;
  const offer = (i: OutboxItem) => { if (i.due <= now) send.push(i); else next = Math.min(next, i.due) };
  for (const i of items) {
    if (i.lane === ROOT_LANE) { if (!seen.size) offer(i); break }
    if (!seen.has(i.lane)) { seen.add(i.lane); offer(i) }
  }
  return { send, next };
}

async function drain(): Promise<void> {
  while (configured && navigator.onLine !== false) {
    const items = await db.outbox.orderBy('seq').toArray(); if (!items.length) return;
    const now = Date.now(), { send, next } = ready(items, now);
    if (!send.length) { if (next < Infinity) kick(Math.max(20, next - now)); return }
    if (!await hasSession()) { if (auth.get().me && !auth.get().expired) kick(15_000); return } // the token couldn't be refreshed just now; signing in also starts it again
    const uid = auth.get().me?.id; if (!uid) return;
    await Promise.all(send.map(i => deliver(i, uid)));
  }
}

async function deliver(item: OutboxItem, uid: string): Promise<void> {
  try { await settle(item, await perform(item.op, uid)) } catch (e) {
    if (e instanceof Unreachable) {
      const tries = item.tries + 1, due = Date.now() + Math.min(15_000, 600 * 2 ** Math.min(tries, 5));
      await db.outbox.update(item.seq!, { tries, due }); return;
    }
    // Anything else would fail in exactly the same way next time
    if (!(e instanceof Refused)) console.error('outbox', item.op.type, e);
    await drop(item, e instanceof Refused ? e.code : 'unknown');
  }
}

const SINGLE = new Set<Op['type']>(['start_match', 'save_score', 'end_match', 'release_match', 'close_match', 'record_walkover', 'takeover_match', 'reopen_match', 'edit_result', 'reset_match']);

/** The change and the server's answer move into the server copy together, so the screen never flickers back. */
async function settle(item: OutboxItem, answer: Answer): Promise<void> {
  await db.transaction('rw', [...serverTables(), db.outbox], async () => {
    const cur = await db.outbox.get(item.seq!);
    if (cur && cur.version === item.version) await db.outbox.delete(item.seq!);
    else if (cur) await db.outbox.update(item.seq!, { tries: 0, due: Date.now(), created_at: Date.now() }); // something newer was merged in meanwhile: send that too
    if (!SINGLE.has(item.op.type) && !answer.tournament) await applyToServerCopy(item.op);
    if (answer.tournament) await putTournament(answer.tournament);
    for (const m of answer.matches ?? []) await putMatch(m);
  });
}

async function applyToServerCopy(op: Op): Promise<void> {
  const tid = tournamentOf(op), before: DocMap = tid ? await readDocs(tid) : 'user' in op ? await readWorkoutDocs() : {};
  if ('id' in op && op.type.endsWith('_club')) { const c = await db.clubs.get(op.id); if (c) before[at.club(op.id)] = c }
  if (op.type === 'create_club') await putClubMember({ club_id: op.id, user_id: op.owner, role: 'super_admin', created_at: new Date(op.at).toISOString() });
  if (op.type === 'create_tournament' && !op.row.club_id) await putTournamentMember({ tournament_id: op.row.id, user_id: op.row.owner_id, role: 'super_admin', created_at: new Date(op.at).toISOString() });
  const after = { ...before }; applyOp(after, op, who()); await writeDiff(before, after);
}

/** Forgets a refused change and everything queued after it that depended on it, then shows the server's version. */
async function drop(item: OutboxItem, code: string): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    const lost = new Set(item.owns); await db.outbox.delete(item.seq!);
    for (const i of await db.outbox.orderBy('seq').toArray()) if (i.seq! > item.seq! && i.refs.some(r => lost.has(r))) { i.owns.forEach(o => lost.add(o)); await db.outbox.delete(i.seq!) }
  });
  const tid = tournamentOf(item.op); if (tid) void refreshTournament(tid).catch(() => undefined);
  if ('user' in item.op && item.op.user !== who().uid) return; // left by the last person on this device: nothing to tell this one
  refusedFns.forEach(f => f({ op: item.op, refs: item.refs, code, text: say(code) }));
}

/** Waits until everything queued so far has been answered, or gives up. */
export async function flushed(tid: string, ms = 12_000): Promise<boolean> {
  const end = Date.now() + ms; await tail; kick();
  for (;;) {
    if (!await db.outbox.where('lane').anyOf([tid, ROOT_LANE]).count()) return true;
    if (Date.now() > end) return false;
    await new Promise(r => setTimeout(r, 150));
  }
}

let started = false;
export function startOutbox(): void {
  if (started) return; started = true;
  onSession(() => kick());
  addEventListener('online', () => void hurry());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void hurry() });
  kick();
}
/** The connection is probably back: don't sit out the rest of the back-off. */
async function hurry(): Promise<void> {
  const now = Date.now(); await db.outbox.filter(i => i.due > now && i.tries > 0).modify({ due: now }); kick();
}
