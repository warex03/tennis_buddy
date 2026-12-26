'use client';
import { useEffect, useState } from 'react';
import { ChevronLeft, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isBeingScored } from '@/data/remote';
import { refreshEdits } from '@/data/snapshot';
import type { EditAction, EditState, MatchEditRow, Role } from '@/data/types';
import { fullName, useEdits, type TournamentView } from '@/data/view';
import { deviceHash } from '@/data/device';
import { isBye, score, type Match } from '@/domain/match';
import { pointText, setsText, type SetScore, type Side } from '@/domain/scoring';
import { setWon } from '@/domain/tournament';
import { LOCKED } from '@/lib/actions';
import { OUTCOMES, statusText } from '@/lib/rows';
import { enter, pick, takeOver } from '@/lib/scoring-session';
import { go, openSheet, toast } from '@/lib/ui';
import { Pill, SetCell } from './bits';

export function MatchPage({ v, m, admin }: { v: TournamentView; m: Match; admin: boolean }) {
  const names = v.names.duo(m), live = m.status === 'ongoing', s = live ? score(m, v.t.format) : null, sides: Side[] = isBye(m) ? [0] : [0, 1];
  const columns: (SetScore & { now?: boolean })[] = s ? [...s.sets, ...(s.over ? [] : [{ g: s.kind === 'mtb' ? s.p : s.g, now: true }])] : m.sets, points = !!s && !s.over && s.kind !== 'mtb';
  const edits = useEdits(m.id) ?? [], online = !v.offline, mine = m.holder === deviceHash();
  // The history isn't broadcast, so ask for it whenever the match itself moved on
  useEffect(() => { if (online) void refreshEdits(m.id).catch(() => undefined) }, [m.id, m.rev, m.status, online]);
  const edited = m.status === 'done' && (m.type === 'played' ? m.edited || edits.length > 0 : edits.some(e => e.action === 'edit_result'));
  const busy = m.status === 'ready' ? v.busy(m) : null;

  return (
    <main className="wrap">
      <header className="flex min-h-12 items-center gap-1.5">
        <Button variant="ghost" size="icon" className="-ml-2.5" aria-label="Back to matches" onClick={() => go({ view: 'list', tid: v.t.id })}><ChevronLeft /></Button>
        <h1 className="min-w-0 flex-1 text-xl leading-tight">
          {m.round ? `Match · Round ${m.round}` : 'Match'}
          <small className="block truncate text-sm font-normal text-muted-foreground">{v.t.name}</small>
        </h1>
        {admin && (
          <Button variant="ghost" size="icon" className="[&_svg]:size-5" aria-label="Edit result" onClick={() => openSheet({ type: 'result', mid: m.id })}>
            <Pencil className="size-5" />
          </Button>
        )}
      </header>

      <div className="board" style={{ gridTemplateColumns: `minmax(0, 1fr) repeat(${columns.length + (points ? 1 : 0)}, auto)` }}>
        {sides.map(w => (
          <div key={w} className={`p${w}${m.status === 'done' && m.winner != null ? (m.winner === w ? ' won' : ' lost') : ''}`}>
            <span className="n">{names[w].map((n, i) => <span key={i}>{n}</span>)}</span>
            {columns.map((x, i) => <b key={i} className={x.now || setWon(x) === w ? 'hi' : ''}>{x.now ? x.g[w] : <SetCell set={x} side={w} />}</b>)}
            {points && <b className="pt">{pointText(s, w)}</b>}
          </div>
        ))}
      </div>

      {(m.status === 'done' && (m.type !== 'played' || edited)) && <p className="mt-3.5 flex items-center gap-2.5">{m.type !== 'played' && <Pill status={m.status}>{statusText(m)}</Pill>}{edited && <Pill>Edited</Pill>}</p>}
      {m.status === 'ready' && (
        v.canScore
          ? busy
            ? <p className="hint mt-3.5">{v.names.list([busy])[0]} is still playing in another match.</p>
            : (
              <div className="mt-[18px] flex gap-2.5">
                <Button variant="primary" className="flex-1" onClick={() => pick(v.t.id, m)}>Score match</Button>
                <Button onClick={() => v.lockedElsewhere ? toast(LOCKED) : openSheet({ type: 'walkover', mid: m.id })}>Walkover</Button>
              </div>
            )
          : <p className="hint mt-3.5">Not started yet.</p>
      )}

      {live && mine && <Button variant="primary" className="mt-[18px] w-full" onClick={() => enter(v.t.id, m, v.t.format)}>Keep scoring</Button>}
      {live && !mine && v.canScore && <CarryOn v={v} m={m} admin={admin} />}
      {v.role && edits.length > 0 && <EditHistory v={v} m={m} edits={edits} />}
    </main>
  );
}

/** Is the device that holds this match still scoring? null while we don't know. */
function useBeingScored(m: Match, online: boolean): boolean | null {
  const [seen, setSeen] = useState<{ holder: string | null; now: boolean } | null>(null), { id, holder } = m;
  useEffect(() => {
    if (!online) return; let off = false, timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer); if (off || document.hidden) return;
      isBeingScored(id).then(now => { if (!off) setSeen({ holder, now }) }, () => { if (!off) setSeen(null) }).finally(() => { clearTimeout(timer); if (!off) timer = setTimeout(look, 10_000) });
    };
    look(); document.addEventListener('visibilitychange', look);
    return () => { off = true; clearTimeout(timer); document.removeEventListener('visibilitychange', look) };
  }, [id, holder, online]);
  return seen && seen.holder === holder ? seen.now : null;
}

/** Another device holds this match. Once that device has gone quiet anyone can carry on; an admin doesn't have to wait. */
function CarryOn({ v, m, admin }: { v: TournamentView; m: Match; admin: boolean }) {
  const [busy, setBusy] = useState(false), scored = useBeingScored(m, !v.offline), free = scored === false;
  const run = async () => { setBusy(true); await takeOver(v, m); setBusy(false) };
  return (
    <div className="mt-[18px] grid gap-2.5">
      {(free || admin) && <Button variant="primary" disabled={busy} onClick={() => void run()}>{busy ? 'One moment…' : free ? 'Carry on scoring' : 'Take over scoring'}</Button>}
      <p className="hint">
        {free ? 'Nobody is scoring this match right now. Check the score with the players before you carry on.'
          : admin ? 'Another device is scoring this match. Taking over stops it there and keeps the score.'
          : scored ? 'Someone is scoring this match right now. If they stop, you can carry on from here.'
          : 'Another device has this match.'}
      </p>
    </div>
  );
}

const ACTION: Record<EditAction, string> = { walkover: 'Walkover recorded', early_end: 'Ended early', manual_result: 'Result entered by hand', edit_result: 'Result changed', reopen: 'Reopened', reset: 'Reset to not started' };
const WHO: Record<Role, string> = { super_admin: 'Owner', admin: 'Admin', scorer: 'Scorer' };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "Finished 6–4 · Carlo Tan won". The one place besides Setup where full names are shown. */
function describe(s: EditState | null, side: (w: Side) => string): string {
  if (!s) return ''; if (s.status === 'ready') return 'Not started'; if (s.status === 'ongoing') return 'Ongoing';
  const what = s.outcome && s.outcome !== 'played' && s.outcome !== 'bye' ? OUTCOMES[s.outcome] : 'Finished', sets = setsText(s.sets, 0);
  return `${what}${sets ? ` ${sets}` : ''}${s.winner != null ? ` · ${side(s.winner)} won` : ''}`;
}
function EditHistory({ v, m, edits }: { v: TournamentView; m: Match; edits: MatchEditRow[] }) {
  const side = (w: Side) => (w ? m.b : m.a).map(i => fullName(v.player(i))).join(' and ');
  return (
    <section className="mt-6">
      <h2 className="text-lg">Edit history</h2>
      <ul className="hist mt-1">
        {edits.map(e => {
          const before = describe(e.prev_state, side);
          return <li key={e.id}><span>{ACTION[e.action]}<small>{before && e.action !== 'walkover' ? `${before} → ` : ''}{describe(e.new_state, side)}</small></span><small className="shrink-0 text-right">{e.actor_role ? WHO[e.actor_role] : 'Someone with the link'}<br />{when(e.created_at)}</small></li>;
        })}
      </ul>
    </section>
  );
}
