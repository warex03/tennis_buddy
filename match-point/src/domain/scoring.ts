// Ported from /*ENGINE*/ in prototype/index.html. Keep the logic identical: the prototype is the reference.

export type Side = 0 | 1;
export type Pair = [number, number];

export interface Format {
  /** Best of. */
  sets: number;
  /** Games to win a set. */
  games: number;
  /** Sudden death: 0 never, 1 on the 1st deuce, 2 on the 2nd. */
  deuce: number;
  /** Tie-break at g–g, at (g-1)–(g-1), win by 2 games, or next game wins. */
  tb: 'all' | 'last' | 'adv' | 'sudden';
  tbTo: number;
  win2: boolean;
  /** Full deciding set, or a match tie-break. */
  final: 'full' | 'mtb';
  mtbTo: number;
}

export interface SetScore {
  g: Pair;
  tb?: Pair | null;
  mtb?: boolean;
  /** The set was not finished (early end), so it never counts as a set won. */
  part?: boolean;
}

export interface PlayState {
  sets: (SetScore & { tb: Pair | null; mtb: boolean; w: Side })[];
  g: Pair;
  p: Pair;
  won: Pair;
  /** Games finished so far. */
  n: number;
  over: boolean;
  winner: Side | null;
  last: { type: 'point' | 'game' | 'set'; w: Side } | null;
  kind: 'game' | 'tb' | 'mtb' | 'over';
  /** Service turns so far. */
  turn: number;
  server: Side;
}

// The score is never stored: it is replayed from the list of points (0 = first player, 1 = second player).
export const play = (c: Format, first: number, ev: readonly number[]): PlayState => {
  const s = { sets: [], g: [0, 0], p: [0, 0], won: [0, 0], n: 0, over: false, winner: null, last: null } as unknown as PlayState, need = Math.ceil(c.sets / 2);
  const at = c.tb === 'all' ? c.games : c.tb === 'last' ? c.games - 1 : -1;
  const kind = () => c.sets > 1 && c.final === 'mtb' && s.sets.length === c.sets - 1 ? 'mtb' : s.g[0] === at && s.g[1] === at ? 'tb' : 'game';
  for (const w of ev as readonly Side[]) {
    if (s.over) break;
    const l = 1 - w, k = kind(); s.p[w]++; s.last = { type: 'point', w };
    const a = s.p[w], b = s.p[l], t = k === 'mtb' ? c.mtbTo : c.tbTo;
    const won = k === 'game' ? (a >= 4 && a - b >= 2) || (c.deuce > 0 && a >= 3 + c.deuce && a > b) : a >= t && a - b >= (c.win2 ? 2 : 1);
    if (!won) continue;
    const p = s.p; s.g[w]++; s.n++; s.p = [0, 0]; s.last = { type: 'game', w };
    const x = s.g[w], y = s.g[l];
    if (k !== 'game' || (x >= c.games && (x - y >= 2 || c.tb === 'sudden'))) {
      s.sets.push({ g: s.g, tb: k === 'game' ? null : p, mtb: k === 'mtb', w }); s.g = [0, 0]; s.won[w]++; s.last = { type: 'set', w };
      if (s.won[w] === need) { s.over = true; s.winner = w }
    }
  }
  s.kind = s.over ? 'over' : kind();
  s.turn = s.n + (s.kind === 'tb' || s.kind === 'mtb' ? Math.floor((s.p[0] + s.p[1] + 1) / 2) : 0); // service turns so far
  s.server = (first + s.turn) % 2 as Side;
  return s;
};

/** Who would win the match, or a set, with the next point. */
export const stake = (c: Format, first: number, ev: readonly number[]): { match: Side[]; set: Side[] } => {
  const now = play(c, first, ev), r: { match: Side[]; set: Side[] } = { match: [], set: [] };
  if (!now.over) for (const w of [0, 1] as Side[]) { const t = play(c, first, [...ev, w]); if (t.over) r.match.push(w); else if (t.sets.length > now.sets.length) r.set.push(w) }
  return r;
};

/** "0110" → [0, 1, 1, 0] */
export const pointList = (points: string): number[] => [...points].map(Number);

export const PRESETS: Record<string, Format> = {
  Standard: { sets: 3, games: 6, tb: 'all', tbTo: 7, win2: true, deuce: 0, final: 'full', mtbTo: 10 },
  'First to 5': { sets: 1, games: 5, tb: 'last', tbTo: 7, win2: true, deuce: 2, final: 'full', mtbTo: 10 },
  Fast4: { sets: 3, games: 4, tb: 'last', tbTo: 5, win2: false, deuce: 1, final: 'full', mtbTo: 10 },
  'Pro set': { sets: 1, games: 8, tb: 'all', tbTo: 7, win2: true, deuce: 0, final: 'full', mtbTo: 10 },
};
export const DEFAULT_FORMAT: Format = PRESETS['First to 5'];

/** The points shown for side w: 0/15/30/40/Ad in a game, plain numbers in a tie-break. */
export const pointText = (s: PlayState, w: Side): string => {
  const a = s.p[w], b = s.p[1 - w];
  return s.kind !== 'game' ? String(a) : a >= 3 && b >= 3 ? (a > b ? 'Ad' : '40') : ['0', '15', '30', '40'][a];
};

/** Set scores as seen from side w, e.g. "6–4 3–6". */
export const setsText = (sets: readonly SetScore[] | null | undefined, w: Side): string =>
  (sets || []).map(x => (x.mtb && x.tb ? `${x.tb[w]}–${x.tb[1 - w]}` : `${x.g[w]}–${x.g[1 - w]}`)).join(' ');

export const formatLine = (c: Format): string =>
  `${c.sets > 1 ? `Best of ${c.sets} sets` : 'One set'}, first to ${c.games} games${c.deuce ? `, sudden death on ${c.deuce === 1 ? '1st' : '2nd'} deuce` : ''}`;
