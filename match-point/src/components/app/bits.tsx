import { Fragment, type ReactNode } from 'react';
import type { RowView } from '@/lib/rows';
import type { SetScore, Side } from '@/domain/scoring';
import type { MatchStatus } from '@/domain/tournament';
import { useToast } from '@/lib/ui';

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

/** The short message at the bottom, or at the top while a sheet covers the bottom. Shared with the public page. */
export function Toast({ top = false }: { top?: boolean }) {
  const text = useToast(); if (!text) return null;
  return (
    <div
      role="status"
      className={`pointer-events-none fixed left-1/2 z-[70] w-max max-w-[calc(100%-32px)] -translate-x-1/2 rounded-[10px] bg-[#0b0f14] px-[18px] py-3 font-semibold text-white shadow-[0_4px_20px_rgb(0_0_0/.3)] ${
        top ? 'top-[max(16px,env(safe-area-inset-top))]' : 'bottom-[max(24px,calc(env(safe-area-inset-bottom)+12px))]'
      }`}>
      {text}
    </div>
  );
}
