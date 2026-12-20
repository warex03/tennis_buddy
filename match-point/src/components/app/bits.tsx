import { Fragment, type ReactNode } from 'react';
import type { RowView } from '@/lib/rows';
import type { SetScore, Side } from '@/domain/scoring';
import type { MatchStatus } from '@/domain/tournament';

export const Pill = ({ status, children }: { status?: MatchStatus | 'waiting' | 'mine'; children: ReactNode }) => <span className={`pill ${status ?? ''}`}>{children}</span>;

const Names = ({ names, side, won }: { names: string[]; side: 'a' | 'b'; won: boolean }) => (
  <span className={`${side}${won ? ' win' : ''}`}>{names.map((n, i) => <Fragment key={i}>{i > 0 && <span className="sep"> / </span>}<span className="name-part">{n}</span></Fragment>)}</span>
);

/** The cells of one match in the list: names, score, names, status. Shared with the public page. */
export function RowCells({ row: r }: { row: RowView }) {
  return (
    <>
      <Names names={r.a} side="a" won={r.winner === 0} />
      {r.bye ? <span className="x" /> : r.sets || r.status === 'ongoing' ? <span className="x">{r.sets}{r.points && <em>{r.points}</em>}</span> : <span className="x vs">vs</span>}
      <Names names={r.b} side="b" won={r.winner === 1} />
      <Pill status={r.mine ? 'mine' : r.waiting ? 'waiting' : r.status}>{r.label}</Pill>
    </>
  );
}

/** Games of one side in a set, with the loser's tie-break points raised, like TV tennis. */
export function SetCell({ set: x, side: w }: { set: SetScore; side: Side }) {
  if (x.mtb && x.tb) return <>{x.tb[w]}</>;
  return <>{x.g[w]}{x.tb && x.g[w] < x.g[1 - w] && <sup>{x.tb[w]}</sup>}</>;
}

export const Ball = () => (
  <svg viewBox="0 0 24 24" role="img" aria-label="Serving"><circle cx="12" cy="12" r="10.6" fill="var(--ball)" stroke="#0b0f14" strokeWidth="2" /><path d="M5 4.4c4.2 4.2 4.2 11 0 15.2M19 4.4c-4.2 4.2-4.2 11 0 15.2" fill="none" stroke="#0b0f14" strokeWidth="1.6" /></svg>
);
