'use client';
// The whole app behind one address. Nothing here waits for the server: it draws what is on this device
// and lets the outbox, the live channel and the snapshots catch up behind it.
import { useEffect, useState } from 'react';
import { auth, onSession, startAuth } from '@/data/auth';
import { releaseOrphan } from '@/data/offline';
import { onRefused, startOutbox } from '@/data/outbox';
import { follow } from '@/data/realtime';
import { refreshHistory, refreshHome } from '@/data/snapshot';
import { useHome, useTournament, useWaiting, type TournamentView } from '@/data/view';
import { onRefusal, picking, resume, session } from '@/lib/scoring-session';
import { closeSheet, go, nav, sheet, startAdminSwitch, startNav, useAdminOn, useNow, useToast } from '@/lib/ui';
import { HomePage } from './home';
import { MatchPage } from './match-page';
import { Scorer, ServerPicker } from './scorer';
import { SetupPage } from './setup';
import { SheetHost } from './sheets';
import { TournamentPage } from './tournament';

export function Shell() {
  const here = nav.use(), s = session.use(), p = picking.use(), me = auth.use().me, toastText = useToast(), sheetOpen = !!sheet.use();
  // A running match stays on screen whatever the address says, so a stray "back" gesture never leaves it
  const tid = s?.tid ?? p?.tid ?? (here.view === 'home' ? null : here.tid);
  const home = useHome(), v = useTournament(tid);
  const now = useNow(2000), waiting = useWaiting(now);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    startAdminSwitch(); startAuth(); startOutbox(); const stopNav = startNav(), stopRefused = onRefused(onRefusal);
    void resume().catch(() => undefined).finally(() => setReady(true));
    void navigator.storage?.persist?.().catch(() => undefined); // ask the browser not to clear a tournament to make room
    return () => { stopNav(); stopRefused() };
  }, []);

  // The home list: at the start, after signing in, and whenever the app comes back to the front
  useEffect(() => {
    const refresh = () => { const id = auth.get().me?.id; if (id && document.visibilityState === 'visible') void refreshHome(id).catch(() => undefined) };
    refresh(); const off = onSession(refresh);
    addEventListener('online', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { off(); removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh) };
  }, []);

  // The open tournament: live, unless this device has it in Offline mode
  const offline = !!v?.offline, signedIn = !!me, club = v?.t.club_id ?? null, inClub = !!home?.clubs.some(c => c.club.id === club);
  useEffect(() => { if (!tid || offline || !signedIn) return; return follow(tid, inClub ? club : null) }, [tid, offline, signedIn, club, inClub]);
  const isAdmin = !!v?.isAdmin, isOwner = !!v?.isOwner;
  useEffect(() => { if (!tid || !isAdmin) return; void refreshHistory(tid).catch(() => undefined); if (isOwner) void releaseOrphan(tid) }, [tid, isAdmin, isOwner]);

  // Deleted, or this person was removed from it: back to the list instead of an empty page
  const gone = ready && v === null && !!tid && !!home?.loaded;
  useEffect(() => { if (gone) { const t = setTimeout(() => { session.set(null); picking.set(null); closeSheet(); go({ view: 'home' }) }, 2500); return () => clearTimeout(t) } }, [gone]);

  return (
    <>
      {s && v ? <Scorer key={s.id} s={s} v={v} unsent={waiting.matches.has(s.id) && !v.offline} />
        : p && v ? <ServerPicker key={p.id} p={p} v={v} />
        : s || p ? <div className="scorer p0" />
        : here.view === 'home' || (!me && v === null) ? <HomePage home={home} waiting={waiting.count} />
        : <InTournament v={v} gone={gone} waiting={waiting.count} />}
      <SheetHost v={v ?? null} home={home} />
      {toastText && (
        <div
          role="status"
          className={`pointer-events-none fixed left-1/2 z-[70] w-max max-w-[calc(100%-32px)] -translate-x-1/2 rounded-[10px] bg-[#0b0f14] px-[18px] py-3 font-semibold text-white shadow-[0_4px_20px_rgb(0_0_0/.3)] ${
            sheetOpen ? 'top-[max(16px,env(safe-area-inset-top))]' : 'bottom-[max(24px,calc(env(safe-area-inset-bottom)+12px))]'
          }`}>
          {toastText}
        </div>
      )}
    </>
  );
}

function InTournament({ v, gone, waiting }: { v: TournamentView | null | undefined; gone: boolean; waiting: number }) {
  const here = nav.use(), adminOn = useAdminOn();
  if (!v) return <main className="wrap"><p className="hint mt-4" role="status">{gone ? 'You don’t have this tournament on this device any more.' : 'Loading matches…'}</p></main>;
  const admin = v.isAdmin && adminOn, m = here.view === 'match' ? v.match(here.mid) : undefined;
  if (here.view === 'setup' && v.isAdmin) return <SetupPage v={v} adminOn={adminOn} />;
  if (m) return <MatchPage v={v} m={m} admin={admin} />;
  return <TournamentPage v={v} admin={admin} waiting={waiting} />;
}
