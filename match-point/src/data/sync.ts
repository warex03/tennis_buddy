// Ported from /*SYNC*/ in prototype/index.html. Keep the logic identical: the prototype is the reference.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- documents of every table go through here as plain JSON
export type Doc = Record<string, any>;
export type DocMap = Record<string, Doc>;
export interface SyncPlan { push: string[]; take: string[]; clash: string[] }
export type Choice = Record<string, 'here' | 'server'>;

const META = new Set(['updated_at', 'created_at']);
export const canon = (x: unknown): string => JSON.stringify(x, (k, v) => META.has(k) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
export const merge = (a: Doc, b: Doc): Doc => { const o = { ...a }; for (const k in b) { const v = b[k], w = o[k]; o[k] = v && typeof v === 'object' && !Array.isArray(v) && w && typeof w === 'object' && !Array.isArray(w) ? merge(w, v) : v } return o };
// Compares this device (L), the copy it started from (B) and the server (S), one item at a time.
export const plan = (L: DocMap, B: DocMap, S: DocMap, dev: string, choice: Choice = {}): SyncPlan => {
  const out: SyncPlan = { push: [], take: [], clash: [] }, eq = (a: unknown, b: unknown) => canon(a ?? null) === canon(b ?? null), holder = (s?: Doc) => s?.device_id ?? s?.by?.dev;
  for (const p of new Set([...Object.keys(L), ...Object.keys(B), ...Object.keys(S)])) {
    const l = L[p], b = B[p], s = S[p];
    if (eq(l, s) || eq(l, b)) out.take.push(p);
    else if (eq(s, b) || holder(s) === dev && l && (s.rev || 0) <= (l.rev || 0) || choice[p] === 'here') out.push.push(p);
    else if (choice[p] === 'server') out.take.push(p);
    else out.clash.push(p);
  }
  return out;
};
