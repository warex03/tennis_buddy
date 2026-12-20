// Ported from /*NAMES*/ in prototype/index.html. Keep the logic identical: the prototype is the reference.

export interface Named {
  id?: string;
  first?: string;
  last?: string;
  nick?: string;
}
type Maybe = Named | null | undefined;

// Prefer nickname when unique across the group; on conflict fall back to the prototype first-name rule,
// then last-name initials (Ana R, Ana DC), then stable roster numbering (Ana 1, Ana 2).
export const protoBase = (p: Maybe): string => { const f = (p?.first || '').trim().replace(/\s+/g, ' '), k = (p?.nick || '').trim(); return f.length > 7 && f.includes(' ') ? k || f.slice(0, 7).trim() : f || k || (p?.last || '').trim() || 'Player' };
export const base = protoBase;
export const initials = (p: Maybe): string => (p?.last || '').trim().split(/[\s-]+/).filter(Boolean).map(w => w[0].toUpperCase()).join('');
export const labels = (ps: readonly Maybe[], all: readonly Maybe[] | null = null): string[] => {
  const key = (s: string) => s.toLowerCase(), pb = ps.map(protoBase), nk = ps.map(p => (p?.nick || '').trim());
  const scope = all || ps, spb = scope.map(protoBase), snk = scope.map(p => (p?.nick || '').trim()), scand = scope.map((_, i) => snk[i] || spb[i]);
  const same = (a: Maybe, b: Maybe) => a === b || (a?.id && a.id === b?.id);
  const nickOk = (p: Maybe, k: string) => k && scand.filter(y => key(y) === key(k)).length === 1 && !spb.some((y, j) => !same(scope[j], p) && key(y) === key(k));
  const b = ps.map((p, i) => nickOk(p, nk[i]) ? nk[i] : pb[i]);
  const dup = b.map(x => b.filter(y => key(y) === key(x)).length > 1);
  const l = b.map((x, i) => dup[i] ? (x + ' ' + initials(ps[i])).trim() : x), c: Record<string, number> = {};
  const full: Map<unknown, string> | null = all ? new Map(all.map((p, i) => [p?.id ?? p, labels(all)[i]] as [unknown, string])) : null;
  return l.map((x, i) => { if (!dup[i] || l.filter(y => key(y) === key(x)).length < 2) return x; if (full) { const hit = full.get(ps[i]?.id ?? ps[i]); if (hit) return hit } const k = key(b[i]); c[k] = (c[k] || 0) + 1; return b[i] + ' ' + c[k] });
};
export const ids = (x: string | readonly string[] | null | undefined): string[] => x == null ? [] : Array.isArray(x) ? x : [x as string]; // a side is one player id, or two for doubles

// ---------- Shared by the app and the public page, so both always show the same names ----------

export interface Namer {
  /** Names for a list, told apart across the whole tournament. */
  list: (side: readonly string[]) => string[];
  /** Names within one match: [[side 1], [side 2]]. */
  duo: (m: { a: readonly string[]; b: readonly string[] }) => [string[], string[]];
}

/** `roster` must be in a stable order (created first, then id): it decides who is Ana 1 and who is Ana 2. */
export function makeNamer(roster: readonly (Named & { id: string })[], everyone: ReadonlyMap<string, Named>): Namer {
  const l = labels(roster), byId = new Map(roster.map((p, i) => [p.id, l[i]]));
  const gone = (id: string) => { const p = everyone.get(id); return p ? (base(p) + ' ' + initials(p)).trim() : 'Removed' };
  return {
    list: side => side.map(i => byId.get(i) ?? gone(i)),
    duo: m => { const n = labels([...m.a, ...m.b].map(i => everyone.get(i)), roster); return [n.slice(0, m.a.length), n.slice(m.a.length)] },
  };
}
