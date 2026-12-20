// Ported from /*TOURNEY*/ in prototype/index.html. Keep the logic identical: the prototype is the reference.
import { ids } from './names';
import type { Pair, SetScore, Side } from './scoring';

export type Outcome = 'played' | 'walkover' | 'retired' | 'default' | 'cancelled' | 'bye';
export type MatchStatus = 'ready' | 'ongoing' | 'done';
type SideIds = string | readonly string[] | null;

export interface TableMatch {
  a: SideIds;
  b: SideIds;
  status: MatchStatus;
  type: Outcome | null;
  winner: Side | null;
  sets?: readonly SetScore[];
}
export interface TableRow { p: string[]; w: number; l: number; s: number; g: number }

export const roundRobin = (ids: readonly string[]): { round: number; a: string; b: string | null }[] => { // circle method; an odd count gives one bye per round
  const a: (string | null)[] = ids.length % 2 ? [...ids, null] : [...ids], n = a.length, out: { round: number; a: string; b: string | null }[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) { let x = a[i], y = a[n - 1 - i]; if (r % 2 && i === 0) [x, y] = [y, x]; if (x === null) [x, y] = [y, x]; out.push({ round: r + 1, a: x!, b: y }) }
    a.splice(1, 0, a.pop()!);
  }
  return out;
};
export const setWon = (x: SetScore): Side | null => { const v = (x.mtb ? x.tb : x.g) as Pair; return v[0] === v[1] ? null : v[0] > v[1] ? 0 : 1 };
// Wins table, per team, or per player when partners change. A bye counts as a win.
export const table = (matches: readonly TableMatch[]): TableRow[] => {
  const key = (x: SideIds) => [...ids(x)].sort().join('+'), seen: Record<string, string> = {}; let rot = false;
  for (const m of matches) for (const x of [m.a, m.b]) for (const p of ids(x)) { if (seen[p] && seen[p] !== key(x)) rot = true; seen[p] = seen[p] || key(x) }
  const ent = (x: SideIds): string[][] => rot ? ids(x).map(p => [p]) : ids(x).length ? [ids(x)] : [], t: Record<string, TableRow> = {};
  const get = (e: string[]) => t[key(e)] = t[key(e)] || { p: e, w: 0, l: 0, s: 0, g: 0 };
  for (const m of matches) for (const x of [m.a, m.b]) ent(x).forEach(get);
  const done = matches.filter(m => m.status === 'done' && m.winner != null && m.type !== 'cancelled');
  for (const m of done) [m.a, m.b].forEach((x, i) => ent(x).map(get).forEach(r => {
    r[m.winner === i ? 'w' : 'l']++;
    for (const y of m.sets || []) { const k = y.part ? null : setWon(y), d = y.g[0] - y.g[1]; r.g += i ? -d : d; if (k != null) r.s += k === i ? 1 : -1 }
  }));
  const L = Object.values(t).sort((a, b) => b.w - a.w || b.s - a.s || b.g - a.g || a.l - b.l), on = (x: SideIds, e: string[]) => e.every(p => ids(x).includes(p));
  for (let i = 0; i < L.length - 1; i++) { // two level on wins: whoever beat the other goes first
    const a = L[i], b = L[i + 1]; if (a.w !== b.w || L.filter(x => x.w === a.w).length !== 2) continue;
    const beat = (x: TableRow, y: TableRow) => done.filter(m => { const W = m.winner ? m.b : m.a, Z = m.winner ? m.a : m.b; return on(W, x.p) && on(Z, y.p) }).length;
    if (beat(b, a) > beat(a, b)) [L[i], L[i + 1]] = [b, a];
  }
  return L;
};
