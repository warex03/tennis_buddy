'use client';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowLeftRight, ChevronLeft, Ellipsis, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Ball, SetCell } from './bits';
import { deviceHash } from '@/data/device';
import type { TournamentView } from '@/data/view';
import { upNext } from '@/domain/match';
import { pointList, pointText, setsText, stake, type SetScore, type Side } from '@/domain/scoring';
import { checkIn, chooseServer, kicked, leave, picking, scoreOf, switchSides, tap, uncommitted, undo, type Picking, type Session } from '@/lib/scoring-session';
import { openSheet } from '@/lib/ui';

const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* not allowed here */ } };

/** Keeps the screen on while a match is open. The browser drops the lock when the app is hidden, so it is asked for again. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, off = false;
    const ask = async () => { try { if (!document.hidden && (!lock || lock.released)) { const l = await navigator.wakeLock?.request('screen'); if (off) void l?.release(); else lock = l ?? null } } catch { /* low battery, or not supported */ } };
    void ask(); document.addEventListener('visibilitychange', ask); document.addEventListener('pointerdown', ask);
    return () => { off = true; document.removeEventListener('visibilitychange', ask); document.removeEventListener('pointerdown', ask); void lock?.release().catch(() => undefined) };
  }, []);
}

/** Keeps the match ours for as long as this screen is open and online. In Offline mode the server isn't asked anything. */
function useCheckIn(s: Session, online: boolean) {
  const { tid, id } = s;
  useEffect(() => {
    if (!online) return; const now = () => void checkIn(tid, id).catch(() => undefined), t = setInterval(now, 15_000);
    now(); document.addEventListener('visibilitychange', now); addEventListener('online', now);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', now); removeEventListener('online', now) };
  }, [tid, id, online]);
}

export function Scorer({ s, v, unsent }: { s: Session; v: TournamentView; unsent: boolean }) {
  useAwake(); useCheckIn(s, !v.offline);
  const r = scoreOf(s), names = v.names.duo(s), order: Side[] = s.swap ? [1, 0] : [0, 1], two = s.a.length > 1;
  // Doubles: partners alternate their team's service games
  const partner = two ? (s.so[r.server] + Math.floor(r.turn / 2)) % 2 : 0;

  // Someone else has the match now, and nothing of ours is still on its way
  const row = v.match(s.id), pending = v.pending.has(s.id);
  useEffect(() => {
    if (pending || uncommitted()) return;
    if (!row) kicked('This match was deleted.');
    else if (row.rev >= s.since && row.holder !== deviceHash()) kicked(row.status === 'ongoing' ? 'Another device took over this match.' : 'The admin changed this match.');
  }, [row, pending, s.since]);

  const matchPoint = !r.over && stake(s.fmt, s.first, pointList(s.ev)).match.length > 0, next = matchPoint ? upNext(v.matches, s.id) : null;
  useEffect(() => { if (matchPoint) buzz([60, 60, 60]) }, [matchPoint]);

  const point = (w: Side) => (e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.blur(); if (e.isPrimary && !e.button && tap(w)) buzz(15) }; // when the finger lands, not when it lifts
  const deuce = r.kind === 'game' && r.p[0] >= 3 && r.p[0] === r.p[1], nth = r.p[0] - 2, sudden = s.fmt.deuce;
  const phase = !r.over && r.kind === 'mtb' ? 'Match tie-break'
    : !r.over && r.kind === 'tb' ? 'Tie-break'
    : deuce ? (!sudden ? 'Deuce' : nth >= sudden ? 'Sudden death' : '1st deuce')
    : null;
  const columns: (SetScore & { now?: boolean })[] = [...r.sets, ...(r.over ? [] : [{ g: r.kind === 'mtb' ? r.p : r.g, now: true }])];

  return (
    <div className="scorer">
      {order.map(w => (
        <button key={w} type="button" className={`half p${w}${two ? ' two' : ''}`} aria-label={`Point to ${names[w].join(' and ')}`} onPointerDown={point(w)} onClick={e => { if (e.detail === 0) { if (tap(w)) buzz(15) } else e.currentTarget.blur() }} onContextMenu={e => e.preventDefault()}>
          <span className="in">
            {names[w].map((n, i) => <span key={i} className="name">{!r.over && r.server === w && i === partner && <Ball />}<span>{n}</span></span>)}
            <span className="pts">{r.over ? r.won[w] : pointText(r, w)}</span>
          </span>
        </button>
      ))}

      <div className="chip bug" style={{ gridTemplateColumns: `auto repeat(${columns.length}, auto)` }}>
        {([0, 1] as Side[]).map(w => [
          <span key={`n${w}`} className="bn"><i className={`dot d${w}`} aria-hidden="true" />{names[w].join('/')}</span>,
          ...columns.map((x, i) => <b key={`${w}-${i}`} className={x.now ? 'now' : ''}>{x.now ? x.g[w] : <SetCell set={x} side={w} />}</b>),
        ])}
      </div>
      {matchPoint && <div className="chip up" role="status">{next ? `Up next: ${v.names.list(next.a).join('/')} vs ${v.names.list(next.b).join('/')}` : 'Match point'}</div>}
      {phase && <div className="chip deuce" role="status">{phase}</div>}
      {unsent && <div className="chip unsent">Not synced yet</div>}

      {!r.over && <>
        <button type="button" className="chip menu" aria-label="Match menu" onPointerDown={e => e.stopPropagation()} onClick={() => openSheet({ type: 'menu' })}><Ellipsis strokeWidth={3} /></button>
        <div className="tools-wrap" onPointerDown={e => e.stopPropagation()}>
          <div className="chip tools">
            <button type="button" aria-label="Undo last point" onClick={undo}><Undo2 /></button>
            <button type="button" aria-label="Switch sides" onClick={switchSides}><ArrowLeftRight /></button>
          </div>
        </div>
      </>}
      {r.over && <EndCard winner={names[r.winner!].join(' & ') + (two ? ' win' : ' wins')} score={setsText(r.sets, r.winner!)} />}
    </div>
  );
}

/** The buttons wake up after 700 ms: a stray extra tap must not leave the result. */
function EndCard({ winner, score }: { winner: string; score: string }) {
  const [live, setLive] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLive(true), 700); return () => clearTimeout(t) }, []);
  return (
    <section className="end">
      <strong>{winner}</strong><p>{score}</p>
      <div className="flex gap-2.5">
        <Button className="min-h-[52px] basis-[92px]" disabled={!live} onClick={undo}>Undo</Button>
        <Button variant="primary" className="min-h-[52px] flex-1" disabled={!live} onClick={leave}>Back to matches</Button>
      </div>
    </section>
  );
}

export function ServerPicker({ p, v }: { p: Picking; v: TournamentView }) {
  const m = v.match(p.id), taken = !m || (m.status !== 'ready' && m.rev >= p.rev);
  const told = useRef(false);
  useEffect(() => { if (taken && !told.current) { told.current = true; kicked('This match was started or changed on another device.') } }, [taken]);
  if (!m || taken) return null;
  const names = v.names.duo(m), order: Side[] = p.swap ? [1, 0] : [0, 1], two = names[0].length > 1;
  return (
    <div className="scorer">
      <div className="picker">
        {order.map(w => (
          <div key={w} className={`p${w}`}>
            {names[w].map((n, i) => { const on = p.first === w && p.so[w] === i; return <button key={i} type="button" className={`t${on ? ' on' : ''}`} disabled={p.first === w} onClick={() => chooseServer(v, w, i)}>{on && <Ball />}{n}</button> })}
          </div>
        ))}
      </div>
      <div className={`chip ask${two ? ' two' : ''}`} role="status">{p.first == null ? 'Who serves first?' : `Who serves first for ${names[1 - p.first].join('/')}?`}</div>
      <button type="button" className="chip pback" aria-label="Back to matches" onPointerDown={e => e.stopPropagation()} onClick={() => picking.set(null)}><ChevronLeft /></button>
      <button type="button" className="chip pwo" onPointerDown={e => e.stopPropagation()} onClick={() => openSheet({ type: 'walkover', mid: p.id })}>Walkover</button>
      <div className="tools-wrap" onPointerDown={e => e.stopPropagation()}>
        <div className="chip tools">
          <button type="button" aria-label="Undo server choice" disabled={p.first == null} onClick={() => picking.set({ ...p, first: null })}><Undo2 /></button>
          <button type="button" aria-label="Switch sides" onClick={() => picking.set({ ...p, swap: !p.swap })}><ArrowLeftRight /></button>
        </div>
      </div>
    </div>
  );
}
