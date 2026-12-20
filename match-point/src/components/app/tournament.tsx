'use client';
import { ChevronLeft, Lock, Pencil, QrCode, SlidersHorizontal, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { syncOffline } from '@/data/offline';
import { explain } from '@/data/errors';
import type { TournamentView } from '@/data/view';
import { nextRound, playersOf, type Match } from '@/domain/match';
import { formatLine } from '@/domain/scoring';
import { groupByRound, rowTitle, rowViews } from '@/lib/rows';
import { enter, pick } from '@/lib/scoring-session';
import { deviceHash } from '@/data/device';
import { finishTournament, LOCKED } from '@/lib/actions';
import { go, openSheet, toast, useSure } from '@/lib/ui';
import { RowCells } from './bits';

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Sync from the tournament page or from Setup; a clash opens the picker. */
export async function runSync(tid: string, choice: Parameters<typeof syncOffline>[1] = {}, leave = false): Promise<void> {
  try {
    const r = await syncOffline(tid, choice, leave);
    if (r.status === 'clash') { openSheet({ type: 'clash', list: r.list, leave }); return }
    toast(leave ? 'Synced. Offline mode is off.' : r.sent ? `Synced. ${plural(r.sent, 'change', 'changes')} sent.` : 'Synced. Everything is up to date.');
  } catch (e) { toast(`${explain(e)} Everything is still saved on this device.`) }
}

export function TournamentPage({ v, admin, waiting }: { v: TournamentView; admin: boolean; waiting: number }) {
  const { t, matches } = v, round = nextRound(matches), finished = !!t.finished_at, byId = new Map(matches.map(m => [m.id, m]));
  const [syncing, setSyncing] = useState(false);
  const [armed, sure] = useSure();
  const [playerFilter, setPlayerFilter] = useState<string | null>(null);

  const uniquePlayerIds = matches.length > 1 ? [...new Set(matches.flatMap(playersOf))] : [];
  const filterPlayers = uniquePlayerIds.length > 1
    ? uniquePlayerIds
      .map(id => ({ id, name: v.names.list([id])[0] }))
      .sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const activeFilter = playerFilter && filterPlayers.some(p => p.id === playerFilter) ? playerFilter : null;

  const visibleRows = rowViews(matches, v.names, t.format, deviceHash(), activeFilter);
  const groups = groupByRound(visibleRows);

  const open = (m: Match) => {
    if (m.status === 'ongoing' && m.holder === deviceHash()) return enter(t.id, m, t.format);
    if (m.status === 'ready' && v.role && !finished) {
      const busy = v.busy(m); if (busy) return toast(`${v.names.list([busy])[0]} is still playing.`);
      return pick(t.id, m);
    }
    go({ view: 'match', tid: t.id, mid: m.id });
  };

  const onFinish = () => {
    if (v.lockedElsewhere) { toast(LOCKED); return }
    if (matches.some(m => m.status === 'ongoing')) { toast('Finish or reset the ongoing matches first.'); return }
    sure('finish', () => { finishTournament(v) });
  };

  return (
    <main className="wrap">
      <header className="flex min-h-12 items-center gap-1.5">
        <Button variant="ghost" size="icon" className="-ml-2.5" aria-label="Clubs and tournaments" onClick={() => go({ view: 'home' })}><ChevronLeft /></Button>
        <h1 className="flex-1 text-[clamp(23px,5vw,32px)] leading-[1.1] [overflow-wrap:anywhere]">{t.name}</h1>
        {(t.is_public || v.isAdmin) && <Button variant="ghost" size="icon" aria-label="Share with a QR code" onClick={() => openSheet({ type: 'share' })}><QrCode /></Button>}
        {matches.some(m => m.status === 'done') && <Button variant="ghost" size="icon" aria-label="Wins table" onClick={() => openSheet({ type: 'rank' })}><Trophy /></Button>}
        {v.isAdmin && <Button variant="ghost" size="icon" aria-label="Setup" onClick={() => go({ view: 'setup', tid: t.id })}><SlidersHorizontal /></Button>}
      </header>

      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <p className="text-[15px] leading-[1.3] text-muted-foreground">{finished ? 'Finished. ' : ''}{formatLine(t.format)}</p>
          {v.isAdmin && !admin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              <Lock className="size-3.5" aria-hidden="true" />
              Scoring only on this device
            </span>
          )}
        </div>
        {admin && !finished && (
          <div className="flex flex-wrap items-center gap-2">
            {v.roster.length > 1 && <Button variant="primary" className="shrink-0" onClick={() => v.lockedElsewhere ? toast(LOCKED) : openSheet({ type: 'round' })}>Pair round {round}</Button>}
            <Button variant={armed === 'finish' ? 'destructive' : 'default'} className="shrink-0" disabled={!matches.length} onClick={onFinish}>
              {armed === 'finish' ? 'Tap again to finish' : 'Finish tournament'}
            </Button>
          </div>
        )}
      </div>

      {v.offline && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-[10px] bg-muted py-2 pr-2 pl-3.5 text-[15px] leading-tight">
          <span><b className="block">Offline mode</b>{v.offline.unsynced ? `${plural(v.offline.unsynced, 'change', 'changes')} to sync` : 'Nothing to sync'}</span>
          <Button variant="primary" disabled={syncing} onClick={async () => { setSyncing(true); await runSync(t.id); setSyncing(false) }}>{syncing ? 'Syncing…' : 'Sync'}</Button>
        </div>
      )}
      {v.lockedElsewhere && <p className="hint mb-2.5">Another device has this tournament in Offline mode. You can score matches, but rounds and players are locked until it syncs.</p>}
      {waiting > 0 && !v.offline && <Waiting n={waiting} />}

      {filterPlayers.length > 0 && (
        <div
          className="-mx-4 mb-2.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="View matches by player"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === null}
            onClick={() => setPlayerFilter(null)}
            className={`min-h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${activeFilter === null ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}
          >
            All
          </button>
          {filterPlayers.map(p => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === p.id}
              onClick={() => setPlayerFilter(activeFilter === p.id ? null : p.id)}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${activeFilter === p.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}

      {!matches.length && <p className="hint mt-4" role="status">{!v.loaded ? 'Loading matches…' : admin && !finished ? `No matches yet. ${v.roster.length < 2 ? 'Open Setup at the top right to add players.' : `Tap Pair round ${round} to make the first matches.`}` : 'No matches yet.'}</p>}
      {groups.map(g => {
        const real = g.rows.filter(r => !r.bye);
        const doneCount = real.filter(r => r.status === 'done').length;
        return (
          <div key={g.key}>
            {g.title && (
              <div className="mt-4 mb-1 flex items-baseline justify-between">
                <h2 className="text-base font-bold">{g.title}</h2>
                {real.length > 0 && <span className="text-xs font-semibold text-muted-foreground">{doneCount}/{real.length} finished</span>}
              </div>
            )}
            <section className="list">
              {g.rows.map(r => {
                const m = byId.get(r.id)!, title = rowTitle(r);
                return (
                  <div key={r.id} className={`m${r.waiting ? ' wait' : ''}${admin ? ' has-ed' : ''}`}>
                    <button type="button" className="hit" aria-label={`${title}, ${r.label}`} onClick={() => open(m)} />
                    <RowCells row={r} />
                    {admin ? (
                      <button type="button" className="ed grid place-items-center" aria-label={`Edit ${title}`} onClick={() => openSheet({ type: 'result', mid: m.id })}>
                        <Pencil className="size-[18px]" />
                      </button>
                    ) : <span />}
                  </div>
                );
              })}
            </section>
          </div>
        );
      })}
    </main>
  );
}

export const Waiting = ({ n }: { n: number }) => <p className="hint mb-2.5" role="status">Waiting for a connection. {plural(n, 'change is', 'changes are')} saved on this device.</p>;
