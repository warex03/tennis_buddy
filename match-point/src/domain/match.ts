// One match as the screens and the pure rules see it, plus the line-up and result rules from the prototype.
import { play, pointList, type Format, type Pair, type PlayState, type SetScore, type Side } from './scoring';
import type { MatchStatus, Outcome } from './tournament';

export interface Match {
  id: string;
  /** Position in the tournament. */
  n: number;
  /** null for a match added by hand. */
  round: number | null;
  a: string[];
  b: string[];
  status: MatchStatus;
  type: Outcome | null;
  winner: Side | null;
  sets: SetScore[];
  /** Snapshotted by the server when the match starts. */
  fmt: Format | null;
  first: Side | null;
  /** Which partner of each side serves first. */
  so: Pair;
  swap: boolean;
  /** Point log, e.g. "0110". */
  ev: string;
  rev: number;
  edited: boolean;
  at: number | null;
  /** md5 of the device holding the scoring lock. */
  holder: string | null;
}

export const score = (m: Pick<Match, 'fmt' | 'first' | 'ev'>, fallback: Format): PlayState => play(m.fmt ?? fallback, m.first ?? 0, pointList(m.ev));
export const playersOf = (m: Pick<Match, 'a' | 'b'>): string[] => [...m.a, ...m.b];
export const isBye = (m: Pick<Match, 'b'>): boolean => !m.b.length;
/** Players can still be changed: not started, or a bye. */
export const isOpen = (m: Pick<Match, 'status' | 'type'>): boolean => m.status === 'ready' || m.type === 'bye';
export const nextRound = (ms: readonly Match[]): number => Math.max(0, ...ms.map(m => m.round || 0)) + 1;
export const lastPosition = (ms: readonly Match[]): number => Math.max(0, ...ms.map(m => m.n));

/** A player of m who is still on court in this tournament, or null. */
export function busyPlayer(ms: readonly Match[], m: Pick<Match, 'id' | 'a' | 'b'>, skip?: string): string | null {
  const mine = playersOf(m);
  for (const o of ms) if (o.id !== m.id && o.id !== skip && o.status === 'ongoing') { const p = mine.find(x => o.a.includes(x) || o.b.includes(x)); if (p) return p }
  return null;
}

/** Finished matches first (in the order they finished), then ongoing, to play, and byes. */
export const listOrder = (ms: readonly Match[]): Match[] => {
  const by = (m: Match) => m.type === 'bye' ? 3 : m.status === 'done' ? 0 : m.status === 'ongoing' ? 1 : 2;
  return [...ms].sort((a, b) => {
    const ra = by(a), rb = by(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0) return (a.at ?? Number.MAX_SAFE_INTEGER) - (b.at ?? Number.MAX_SAFE_INTEGER) || a.n - b.n;
    return a.n - b.n;
  });
};

/** Shown at match point: the first waiting match whose players are all free. */
export const upNext = (ms: readonly Match[], current: string): Match | null =>
  ms.filter(m => m.status === 'ready' && m.b.length && m.id !== current).sort((a, b) => a.n - b.n).find(m => !busyPlayer(ms, m, current)) ?? null;

// ---------- Line-ups ----------

export interface LineupRow { id: string; position: number; round: number | null; a1: string; a2: string | null; b1: string | null; b2: string | null }

export const lineupRow = (id: string, position: number, round: number | null, a: readonly string[], b: readonly string[]): LineupRow =>
  ({ id, position, round, a1: a[0], a2: a[1] ?? null, b1: b[0] ?? null, b2: b[1] ?? null });

/** The line-up form's slots for a match: side 1 then side 2, '' where empty. */
export const slots = (m: Pick<Match, 'a' | 'b'>, doubles: boolean): string[] => {
  const k = Math.max(m.a.length, m.b.length, doubles && !m.b.length ? 2 : 1), f = (x: string[]) => Array.from({ length: k }, (_, i) => x[i] || '');
  return [...f(m.a), ...f(m.b)];
};

/** Another match of the same round that player p is waiting in. */
export const otherOf = (ms: readonly Match[], m: Match | null, p: string): Match | null =>
  m?.round ? ms.find(o => o.id !== m.id && o.round === m.round && isOpen(o) && playersOf(o).includes(p)) ?? null : null;

export function lineupError(p: readonly string[]): string {
  const h = p.length / 2, a = p.slice(0, h), b = p.slice(h), u = p.filter(Boolean); if (new Set(u).size !== u.length) return 'A player is in there twice.';
  if (!a[0] && !a[1]) return 'Choose the first player.'; const bye = !b.some(Boolean); return !bye && !p.every(Boolean) ? 'Choose every player, or leave the second side empty for a bye.' : '';
}

/**
 * Works out every row that changes when match m (null for a new one) gets the players in p.
 * A bye is always 1 player per row, so a doubles team without opponents becomes two byes.
 */
export function planLineup(ms: readonly Match[], m: Match | null, p: readonly string[], newId: () => string): { error: string } | { upserts: LineupRow[]; deletes: string[] } {
  const bad = lineupError(p); if (bad) return { error: bad };
  const h = p.length / 2, a = p.slice(0, h).filter(Boolean), b = p.slice(h).filter(Boolean), upserts: LineupRow[] = [], deletes: string[] = [];
  let pos = lastPosition(ms);
  const put = (id: string, n: number, round: number | null, a: readonly string[], b: readonly string[]) => {
    if (b.length) { upserts.push(lineupRow(id, n, round, a, b)); return }
    upserts.push(lineupRow(id, n, round, [a[0]], [])); for (const x of a.slice(1)) upserts.push(lineupRow(newId(), ++pos, round, [x], []));
  };
  if (!m) { const n = ++pos; put(newId(), n, null, a, b); return { upserts, deletes } }
  if (!isOpen(m)) return { error: 'This match has already started.' };
  // players taken from other matches of this round swap places with the ones they replace
  const was = playersOf(m), inn = [...a, ...b].filter(x => !was.includes(x)), out = was.filter(x => ![...a, ...b].includes(x)), ed = new Map<string, { o: Match; a: string[]; b: string[] }>();
  for (const x of inn) {
    const o = otherOf(ms, m, x); if (!o) continue;
    const c = ed.get(o.id) ?? { o, a: [...o.a], b: [...o.b] }, y = out.shift(); ed.set(o.id, c);
    for (const k of ['a', 'b'] as const) { const i = c[k].indexOf(x); if (i >= 0) { if (y) c[k][i] = y; else c[k].splice(i, 1) } }
  }
  for (const { a, b } of ed.values()) if (b.length && a.length !== b.length) return { error: 'That would leave another match a player short. Swap with someone instead.' };
  put(m.id, m.n, m.round, a, b);
  for (const { o, a, b } of ed.values()) { if (!a.length) deletes.push(o.id); else put(o.id, o.n, o.round, a, b) }
  return { upserts, deletes };
}

// ---------- Results ----------

export interface ResultDraft { type: Outcome; winner: Side | null; sets: Pair[] }

/** Fills the result form from a running or finished match. */
export function resultDraft(m: Match, fallback: Format, type?: Outcome): ResultDraft {
  const f = m.fmt ?? fallback, s = m.status === 'ongoing' ? score(m, fallback) : null;
  const src: SetScore[] = s ? [...s.sets, ...(s.kind === 'mtb' && s.p[0] + s.p[1] ? [{ g: s.p }] : s.g[0] + s.g[1] ? [{ g: s.g }] : [])] : m.sets;
  return { type: type ?? (m.type && m.type !== 'bye' ? m.type : 'played'), winner: m.winner, sets: Array.from({ length: f.sets }, (_, i): Pair => { const x = src[i]; return x ? [...((x.mtb && x.tb) || x.g)] as Pair : [0, 0] }) };
}

/** Who leads on sets in the form, or null when level. */
export const draftLeader = (sets: readonly Pair[]): Side | null => { const c = [0, 0]; for (const y of sets) if (y[0] !== y[1]) c[y[0] > y[1] ? 0 : 1]++; return c[0] === c[1] ? null : c[0] > c[1] ? 0 : 1 };
export const draftReady = (d: ResultDraft): boolean => d.type === 'cancelled' || (d.winner != null && (d.type !== 'played' || d.sets.some(x => x[0] + x[1] > 0)));

/** Turns the form into stored sets. `old` keeps tie-break points when a set's games did not change. */
export function draftSets(d: ResultDraft, f: Format, old: readonly SetScore[]): SetScore[] {
  if (d.type === 'walkover' || d.type === 'cancelled') return [];
  return d.sets.flatMap((g, i): SetScore[] => {
    if (!(g[0] + g[1])) return []; const o = old[i];
    if (f.sets > 1 && f.final === 'mtb' && i === f.sets - 1) return [{ g: g[0] > g[1] ? [1, 0] : [0, 1], tb: [...g], mtb: true }];
    const part = d.type !== 'played' && Math.max(...g) < f.games; return [{ g: [...g], tb: o && o.tb && !o.mtb && o.g[0] === g[0] && o.g[1] === g[1] ? o.tb : null, mtb: false, ...(part ? { part: true } : {}) }];
  });
}
