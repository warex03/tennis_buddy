// One line of the match list, as plain text. The public page sends this to visitors without leaking private fields.
import { busyPlayer, isBye, listOrder, score, type Match } from '@/domain/match';
import type { Namer } from '@/domain/names';
import { pointText, setsText, type Format, type SetScore, type Side } from '@/domain/scoring';
import type { MatchStatus, Outcome } from '@/domain/tournament';

export const OUTCOMES: Record<Exclude<Outcome, 'bye'>, string> = { played: 'Played', walkover: 'Walkover', retired: 'Retired', default: 'Default', cancelled: 'Cancelled' };

export interface RowView {
  id: string;
  round: number | null;
  a: string[];
  b: string[];
  status: MatchStatus;
  label: string;
  winner: Side | null;
  /** "6–4 3–6", or '' before the first point. */
  sets: string;
  /** "40–15" while a game is running. */
  points: string | null;
  bye: boolean;
  /** Ready match whose player is still on court in another match. */
  waiting?: boolean;
  /** Ongoing match held by this device (never set on public views). */
  mine?: boolean;
  /** Someone is scoring it right now, so a visitor can only watch (only set on public views). */
  taken?: boolean;
}

export interface RoundGroup {
  key: string;
  round: number | null;
  title: string | null;
  rows: RowView[];
}

export const statusText = (m: Pick<Match, 'status' | 'type'>): string =>
  m.status === 'ready' ? 'To play' : m.status === 'ongoing' ? 'Ongoing' : m.type === 'bye' ? 'Bye' : !m.type || m.type === 'played' ? 'Finished' : OUTCOMES[m.type];

export function rowView(m: Match, names: Namer, fallback: Format, opts?: { waiting?: boolean; mine?: boolean; focusPlayer?: string | null }): RowView {
  const focus = opts?.focusPlayer ?? null;
  const onRight = !!focus && m.b.includes(focus);
  const w: Side = onRight ? 1 : 0, other: Side = onRight ? 0 : 1;
  const rawLeft = onRight ? m.b : m.a, rawRight = onRight ? m.a : m.b;
  const left = focus && rawLeft.includes(focus) ? [focus, ...rawLeft.filter(id => id !== focus)] : rawLeft;
  const live = m.status === 'ongoing', s = live ? score(m, fallback) : null;
  const running: SetScore[] = s && !s.over && s.kind !== 'mtb' ? [{ g: s.g }] : [];
  const waiting = !!opts?.waiting && m.status === 'ready', mine = !!opts?.mine && live;
  return {
    id: m.id, round: m.round, a: names.list(left), b: names.list(rawRight), status: m.status,
    label: mine ? 'Scoring' : waiting ? 'Waiting' : statusText(m),
    winner: m.status === 'done' && m.winner != null ? (m.winner === w ? 0 : 1) : null,
    bye: isBye(m),
    sets: s ? setsText([...s.sets, ...running], w) : m.status === 'done' ? setsText(m.sets, w) : '',
    points: s && !s.over ? `${pointText(s, w)}–${pointText(s, other)}` : null,
    ...(waiting ? { waiting: true } : {}),
    ...(mine ? { mine: true } : {}),
  };
}

export const rowViews = (ms: readonly Match[], names: Namer, fallback: Format, holderHash?: string, focusPlayer?: string | null): RowView[] =>
  listOrder(ms)
    .filter(m => !focusPlayer || m.a.includes(focusPlayer) || m.b.includes(focusPlayer))
    .map(m => rowView(m, names, fallback, {
      waiting: m.status === 'ready' && !!busyPlayer(ms, m),
      mine: !!holderHash && m.status === 'ongoing' && m.holder === holderHash,
      focusPlayer,
    }));

const flipPair = (pair: string): string => {
  const i = pair.indexOf('–');
  return i < 0 ? pair : `${pair.slice(i + 1)}–${pair.slice(0, i)}`;
};

/** Flips a public RowView so `playerName` is always shown on the left side with scores and winner aligned. */
export function focusRowOnName(r: RowView, playerName: string): RowView {
  if (r.a.includes(playerName)) {
    return r.a[0] === playerName ? r : { ...r, a: [playerName, ...r.a.filter(n => n !== playerName)] };
  }
  if (!r.b.includes(playerName)) return r;
  return {
    ...r,
    a: [playerName, ...r.b.filter(n => n !== playerName)],
    b: r.a,
    winner: r.winner == null ? null : (r.winner === 1 ? 0 : 1),
    sets: r.sets ? r.sets.split(' ').map(flipPair).join(' ') : '',
    points: r.points ? flipPair(r.points) : null,
  };
}

export const rowTitle = (r: RowView): string => r.a.join(' and ') + (r.bye ? '' : ' vs ' + r.b.join(' and '));

/** Divides rows into Round 1, Round 2, … sections while preserving finished-first ordering inside each round. */
export function groupByRound(rows: readonly RowView[]): RoundGroup[] {
  if (!rows.length) return [];
  const hasRounds = rows.some(r => r.round != null);
  if (!hasRounds) return [{ key: 'all', round: null, title: null, rows: [...rows] }];
  const rounds = [...new Set(rows.map(r => r.round).filter((x): x is number => x != null))].sort((a, b) => a - b);
  const groups: RoundGroup[] = rounds.map(round => ({
    key: `r-${round}`,
    round,
    title: `Round ${round}`,
    rows: rows.filter(r => r.round === round),
  }));
  const other = rows.filter(r => r.round == null);
  if (other.length) groups.push({ key: 'other', round: null, title: 'Other matches', rows: other });
  return groups;
}
