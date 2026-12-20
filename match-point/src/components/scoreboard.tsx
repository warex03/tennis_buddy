'use client';
import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { RowCells } from '@/components/app/bits';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import type { PublicView } from '@/lib/public';
import { focusRowOnName, groupByRound } from '@/lib/rows';

const EVERY = 5000;
const signed = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';

export function Scoreboard({ slug, initial }: { slug: string; initial: PublicView | null }) {
  const [view, setView] = useState(initial), [state, setState] = useState<'ok' | 'down' | 'closed'>(initial ? 'ok' : 'down');
  const [showWins, setShowWins] = useState(false);
  const [playerFilter, setPlayerFilter] = useState<string | null>(null);

  useEffect(() => {
    let off = false, timer: ReturnType<typeof setTimeout> | undefined, busy = false;
    const load = async () => {
      clearTimeout(timer); if (off || busy || document.hidden) return; busy = true;
      try {
        const r = await fetch(`/api/public/t/${slug}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (off) return;
        if (r.status === 404) { setView(null); setState('closed') } else if (r.ok) { setView(await r.json() as PublicView); setState('ok') } else setState('down');
      } catch { if (!off) setState('down') } finally { busy = false; if (!off) timer = setTimeout(load, EVERY) }
    };
    timer = setTimeout(load, EVERY); document.addEventListener('visibilitychange', load);
    return () => { off = true; clearTimeout(timer); document.removeEventListener('visibilitychange', load) };
  }, [slug]);

  if (state === 'closed') return <main className="wrap"><h1 className="mt-3 text-2xl">No scores here</h1><p className="hint mt-2">The organizer has turned the public link off.</p></main>;
  const canShowWins = !!(view && view.rows.some(r => r.status === 'done') && view.standings?.length > 0);
  const allNames = view && view.rows.length > 1 ? [...new Set(view.rows.flatMap(r => [...r.a, ...r.b]))].sort((a, b) => a.localeCompare(b)) : [];
  const filterPlayers = allNames.length > 1 ? allNames : [];
  const activeFilter = playerFilter && filterPlayers.includes(playerFilter) ? playerFilter : null;
  const visibleRows = view
    ? (activeFilter ? view.rows.filter(r => r.a.includes(activeFilter) || r.b.includes(activeFilter)).map(r => focusRowOnName(r, activeFilter)) : view.rows)
    : [];
  const groups = groupByRound(visibleRows);

  return (
    <main className="wrap">
      <header className="flex min-h-12 items-center gap-1.5">
        <h1 className="flex-1 text-[clamp(23px,5vw,32px)] leading-[1.1] [overflow-wrap:anywhere]">{view?.name ?? 'Live scores'}</h1>
        {canShowWins && <Button variant="ghost" size="icon" aria-label="Wins table" onClick={() => setShowWins(true)}><Trophy /></Button>}
      </header>
      {view && (
        <p className="mb-2.5 text-[15px] leading-[1.3] text-muted-foreground">
          {view.finished ? 'Finished. ' : ''}
          {view.line}
          {!view.finished && state === 'ok' ? ' · Live, updates every 5s' : ''}
        </p>
      )}
      {state === 'down' && <p className="hint mb-2.5" role="status">{view ? 'No connection. These scores may be a little old.' : 'Can’t load the scores right now. Still trying…'}</p>}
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
          {filterPlayers.map(name => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={activeFilter === name}
              onClick={() => setPlayerFilter(activeFilter === name ? null : name)}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${activeFilter === name ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {view && !view.rows.length && <p className="hint mt-4">No matches yet.</p>}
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
              {g.rows.map(r => (
                <div key={r.id} className={`m${r.waiting ? ' wait' : ''}`}>
                  <RowCells row={r} />
                </div>
              ))}
            </section>
          </div>
        );
      })}
      {showWins && canShowWins && view && (
        <SheetDialog title="Wins" onClose={() => setShowWins(false)}>
          <table className="wins">
            <thead>
              <tr>
                <th />
                <th>{(view.standings[0]?.names.length ?? 1) > 1 ? 'Team' : 'Player'}</th>
                <th>Won</th>
                <th>Lost</th>
                <th>Sets</th>
                <th>Games</th>
              </tr>
            </thead>
            <tbody>
              {view.standings.map((r, i) => (
                <tr key={`${i}-${r.names.join('+')}`}>
                  <td>{i + 1}</td>
                  <td>{r.names.join(' / ')}</td>
                  <td>{r.w}</td>
                  <td>{r.l}</td>
                  <td>{signed(r.s)}</td>
                  <td>{signed(r.g)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SheetDialog>
      )}
    </main>
  );
}
