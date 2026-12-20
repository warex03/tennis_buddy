/* Ported from prototype/matchmaking.js. Keep the logic identical: the prototype is the reference.

   1. rate(players, history, kind)  strength of every player, replayed from all their matches;
                                kind "singles" or "doubles" uses only those, so the two never mix
   2. buildInput({...})         everything a strategy may look at, as plain JSON
   3. strategies[name](input)   proposes a round: {matches:[{a:[ids], b:[ids]}], byes:[ids]}
   4. validate(input, result)   checks any proposal, whoever made it
   5. run(input, name)          strategy + check, falling back to "balanced"

   To plug in an LLM: strategies.llm = async input => ({matches, byes}).
   Send `input` as it is. An invalid or failed answer falls back to "balanced" by itself.

   Strength is a Glicko rating (a rating plus how unsure we are of it, "rd"):
   - the profile level is only the starting point; results take over as they come in
   - a win never lowers a rating and a loss never raises it; beating someone stronger moves it more
   - clear scores and longer matches count more than narrow and short ones
   - in doubles each partner carries half of the team's result
   - retirements count half; walkovers, defaults, byes and cancelled matches say nothing about skill
   - time away makes a rating less certain again, so a returning player adjusts faster            */
import type { SetScore, Side } from './scoring';
import type { MatchStatus, Outcome } from './tournament';

export type Level = 'newbie' | 'beginner' | 'intermediate' | 'advanced';
export type Kind = 'singles' | 'doubles';
type SideIds = string | readonly string[] | null | undefined;

export interface RatedPlayer { id: string; level?: Level | '' | null; away?: boolean; gone?: boolean }
export interface HistoryMatch {
  a: SideIds;
  b: SideIds;
  type: Outcome | null;
  winner: Side | null;
  sets?: readonly SetScore[];
  at?: number | null;
  round?: number | null;
  status?: MatchStatus;
}
export interface Rating { rating: number; rd: number; played: number; won: number; last: number }
interface Meeting { against: number; together: number; past: number; lastRound: number }
export interface InputPlayer { id: string; level: Level | null; rating: number; uncertainty: number; played: number; won: number; matchesThisTournament: number; byesThisTournament: number }
export interface PairingInput { kind: Kind; round: number; seed: number; met: Record<string, Meeting>; players: InputPlayer[] }
export interface Proposal { matches: { a: string[]; b: string[] }[]; byes: string[]; cost?: number }
export type Strategy = (input: PairingInput) => Proposal | Promise<Proposal>;

export const LEVELS: Record<Level, number> = { newbie: 1000, beginner: 1250, intermediate: 1500, advanced: 1750 };
const UNKNOWN = { rating: 1350, rd: 280 }, RD_LEVEL = 180, RD_MIN = 45, RD_MAX = 300, RD_PER_DAY = 79;
const Q = Math.LN10 / 400, DAY = 864e5;
const ids = (x: SideIds): string[] => x == null ? [] : Array.isArray(x) ? x.filter(Boolean) : [x as string];
const g = (rd: number) => 1 / Math.sqrt(1 + 3 * Q * Q * rd * rd / (Math.PI * Math.PI));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

const start = (p: { level?: Level | '' | null }): Rating => ({ rating: LEVELS[p.level as Level] || UNKNOWN.rating, rd: LEVELS[p.level as Level] ? RD_LEVEL : UNKNOWN.rd, played: 0, won: 0, last: 0 });
const counts = (m: HistoryMatch) => (m.type === 'played' || m.type === 'retired') && (m.winner === 0 || m.winner === 1) && ids(m.a).length > 0 && ids(m.b).length > 0;
const inOrder = (h: readonly HistoryMatch[]) => h.map((m, i) => [m, i] as [HistoryMatch, number]).sort((x, y) => (x[0].at || 0) - (y[0].at || 0) || x[1] - y[1]).map(x => x[0]);

// How much one result tells us: 1 is a normal set, more for clear or long matches, less for narrow or short ones.
function weight(m: HistoryMatch, gap: number) {
  let w = 0, l = 0;
  for (const s of m.sets || []) { w += +s.g[m.winner!] || 0; l += +s.g[1 - m.winner!] || 0 }
  const n = w + l, margin = n ? clamp((w - l) / n, 0, 1) : 0.25;
  const size = n ? clamp(Math.sqrt(n / 10), 0.6, 1.4) : 0.6;
  const expected = 2.2 / (2.2 + 0.001 * Math.max(0, gap)); // a favourite's big win is less of a surprise
  return (0.75 + 0.75 * margin) * size * expected * (m.type === 'retired' ? 0.5 : 1);
}

const isKind = (m: HistoryMatch, kind?: Kind) => !kind || (Math.max(ids(m.a).length, ids(m.b).length) > 1) === (kind === 'doubles');

export function rate(players: readonly RatedPlayer[], history: readonly HistoryMatch[], kind?: Kind, now = 0): Record<string, Rating> {
  const R: Record<string, Rating> = {}; for (const p of players) R[p.id] = start(p);
  for (const m of inOrder(history)) {
    if (!counts(m) || !isKind(m, kind)) continue;
    const T = [ids(m.a), ids(m.b)], all = [...T[0], ...T[1]]; for (const i of all) R[i] = R[i] || start({});
    if (m.at) for (const i of all) { const r = R[i]; if (r.last) r.rd = Math.min(RD_MAX, Math.sqrt(r.rd * r.rd + RD_PER_DAY * Math.max(0, m.at - r.last) / DAY)); }
    const avg = T.map(t => mean(t.map(i => R[i].rating))), W = weight(m, avg[m.winner!] - avg[1 - m.winner!]), next: Record<string, Rating> = {};
    T.forEach((t, s) => t.forEach(i => {
      const me = R[i], share = 1 / t.length; // this player's part of the team's strength
      const other = Math.sqrt([0, 1].reduce((v, k) => v + T[k].reduce((u, j) => u + (j === i ? 0 : (R[j].rd / T[k].length) ** 2), 0), 0));
      const G = g(other), E = 1 / (1 + 10 ** (-G * (avg[s] - avg[1 - s]) / 400)), won = m.winner === s ? 1 : 0;
      const info = W * (share * Q * G) ** 2 * E * (1 - E), v = 1 / (1 / (me.rd * me.rd) + info);
      next[i] = { rating: me.rating + v * W * share * Q * G * (won - E), rd: clamp(Math.sqrt(v), RD_MIN, RD_MAX), played: me.played + 1, won: me.won + won, last: m.at || me.last };
    }));
    Object.assign(R, next);
  }
  if (now > 0) for (const r of Object.values(R)) if (r.last && now > r.last) r.rd = Math.min(RD_MAX, Math.sqrt(r.rd * r.rd + RD_PER_DAY * (now - r.last) / DAY));
  return R;
}

export const pairKey = (a: string, b: string) => a < b ? a + '|' + b : b + '|' + a;

// current: this tournament's matches; past: matches of earlier tournaments.
export function buildInput({ kind, round, players, current, past, seed = 0, now = 0 }: {
  kind: Kind; round: number; players: readonly RatedPlayer[]; current: readonly HistoryMatch[]; past: readonly HistoryMatch[]; seed?: number; now?: number;
}): PairingInput {
  const R = rate(players, [...past, ...current.filter(m => m.status === 'done')], kind, now), met: Record<string, Meeting> = {}, byes: Record<string, number> = {}, games: Record<string, number> = {};
  const note = (x: string, y: string, k: 'against' | 'together' | 'past', r?: number | null) => { const o = met[pairKey(x, y)] = met[pairKey(x, y)] || { against: 0, together: 0, past: 0, lastRound: 0 }; o[k]++; if (r) o.lastRound = Math.max(o.lastRound, r) };
  const add = (m: HistoryMatch, isPast: boolean) => {
    const a = ids(m.a), b = ids(m.b); if (!b.length) { if (!isPast) a.forEach(i => byes[i] = (byes[i] || 0) + 1); return }
    if (m.type === 'cancelled') return;
    for (const x of a) for (const y of b) note(x, y, isPast ? 'past' : 'against', isPast ? 0 : m.round);
    if (!isPast) { for (const t of [a, b]) { if (t.length > 1) note(t[0], t[1], 'together', m.round); t.forEach(i => games[i] = (games[i] || 0) + 1) } }
  };
  past.forEach(m => add(m, true)); current.forEach(m => add(m, false));
  return {
    kind, round, seed, met,
    players: players.filter(p => !p.away && !p.gone).map(p => ({ id: p.id, level: p.level || null, rating: Math.round(R[p.id].rating), uncertainty: Math.round(R[p.id].rd), played: R[p.id].played, won: R[p.id].won, matchesThisTournament: games[p.id] || 0, byesThisTournament: byes[p.id] || 0 }))
  };
}

const rng = (s: number) => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };

// Lower is better. 150 rating points apart costs 1; an earlier meeting costs about as much as 335 points.
function costs(input: PairingInput) {
  const by = Object.fromEntries(input.players.map(p => [p.id, p])), least = Math.min(...input.players.map(p => p.matchesThisTournament));
  const jitter: Record<string, number> = {}, rnd = rng(input.seed * 7919 + 17);
  const seen = (x: string, y: string, k: 'against' | 'together') => {
    const m = input.met[pairKey(x, y)]; let c = 0;
    if (m) { const n = m[k]; c = n * (k === 'against' ? 5 : 4) + (n && m.lastRound === input.round - 1 ? 3 : 0); if (k === 'against') c += 0.25 * Math.min(m.past, 4) }
    if (input.seed) { const j = pairKey(x, y); c += (jitter[j] = jitter[j] ?? rnd()) * 2.5 } // "another suggestion"
    return c;
  };
  return {
    match(a: string[], b: string[]) {
      const r = (x: string) => by[x].rating, A = mean(a.map(r)), B = mean(b.map(r)), d = (A - B) / 150; let c = d * d;
      if (a.length > 1) { const all = [...a, ...b].map(r), m = mean(all); c = 1.5 * c + 0.5 * mean(all.map(x => ((x - m) / 150) ** 2)) + seen(a[0], a[1], 'together') + seen(b[0], b[1], 'together') }
      let s = 0; for (const x of a) for (const y of b) s += seen(x, y, 'against');
      return c + s / a.length;
    },
    bye(x: string) { return 30 * by[x].byesThisTournament - 2 * (by[x].matchesThisTournament - least) }
  };
}

// Close matches, few rematches, fair byes. Starts from the rating order, then swaps players while that helps.
function balanced(input: PairingInput): Proposal {
  const t = input.kind === 'doubles' ? 2 : 1, size = 2 * t, all = [...input.players].sort((a, b) => b.rating - a.rating || (a.id < b.id ? -1 : 1)).map(p => p.id);
  const n = all.length, full = n - n % size, C = costs(input), rnd = rng(input.seed + 1);
  const slot = (i: number) => i < full ? Math.floor(i / size) * size : i;
  const cost = (o: string[], s: number) => s < full ? C.match(o.slice(s, s + t), o.slice(s + t, s + size)) : C.bye(o[s]);
  const total = (o: string[]) => { let c = 0; for (let i = 0; i < n; i = i < full ? i + size : i + 1) c += cost(o, i); return c };
  let best: string[] | null = null, low = Infinity;
  for (let k = 0; k < (n > 40 ? 3 : n > 24 ? 8 : 24); k++) {
    const o = [...all]; if (k) for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]] }
    for (let better = true; better;) {
      better = false;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const x = slot(i), y = slot(j); if (x === y && t === 1) continue;
        const was = cost(o, x) + (x === y ? 0 : cost(o, y)); [o[i], o[j]] = [o[j], o[i]];
        if (cost(o, x) + (x === y ? 0 : cost(o, y)) < was - 1e-9) better = true; else [o[i], o[j]] = [o[j], o[i]];
      }
    }
    const c = total(o); if (c < low - 1e-9) { low = c; best = o }
  }
  const matches: { a: string[]; b: string[] }[] = []; for (let i = 0; i < full; i += size) matches.push({ a: best!.slice(i, i + t), b: best!.slice(i + t, i + size) });
  return { matches, byes: best ? best.slice(full) : [], cost: low };
}

// Returns a reason when a proposal can't be used, or null when it is fine.
export function validate(input: PairingInput, r: Proposal | null | undefined): string | null {
  const t = input.kind === 'doubles' ? 2 : 1, want = new Set(input.players.map(p => p.id)), used = new Set<string>();
  if (!r || !Array.isArray(r.matches) || !Array.isArray(r.byes)) return 'not a round';
  for (const m of r.matches) if (!Array.isArray(m.a) || !Array.isArray(m.b) || m.a.length !== t || m.b.length !== t) return 'wrong team size';
  for (const i of [...r.matches.flatMap(m => [...m.a, ...m.b]), ...r.byes]) { if (!want.has(i)) return 'unknown player ' + i; if (used.has(i)) return 'player used twice ' + i; used.add(i) }
  if (used.size !== want.size) return 'player missing'; if (r.byes.length !== want.size % (2 * t)) return 'wrong number of byes';
  return null;
}

export const strategies: Record<string, Strategy> = { balanced };
export async function run(input: PairingInput, name = 'balanced'): Promise<Proposal & { by: string }> {
  try { const r = await strategies[name](input); if (!validate(input, r)) return { ...r, by: name } } catch { /* fall back below */ }
  return { ...balanced(input), by: 'balanced' };
}
