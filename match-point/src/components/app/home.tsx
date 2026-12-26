'use client';
import { CircleUserRound, ChevronRight, Settings2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { auth } from '@/data/auth';
import { codeFrom, openShared } from '@/data/account';
import { explain } from '@/data/errors';
import { configured } from '@/data/supabase';
import type { TournamentRow } from '@/data/types';
import type { HomeView } from '@/data/view';
import { go, openSheet } from '@/lib/ui';
import { Ball, Pill } from './bits';
import { Waiting } from './tournament';

export function HomePage({ home, waiting }: { home: HomeView | undefined; waiting: number }) {
  const { me, expired } = auth.use(), organizer = !!me && !me.anonymous;
  const empty = !!home && !home.clubs.length && !home.standalone.length && !home.shared.length;
  return (
    <main className="wrap">
      <div className="mb-1">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground">
          <span className="size-4 [--ball:#e4ff3a]"><Ball /></span>
          Tennis Buddy
        </a>
      </div>
      <header className="flex min-h-12 items-center gap-1.5">
        <h1 className="flex-1 text-[clamp(23px,5vw,32px)] leading-[1.1]">Tournaments</h1>
        {me && <Button variant="ghost" size="icon" aria-label="Your account" onClick={() => openSheet({ type: 'account' })}><CircleUserRound /></Button>}
      </header>

      {!configured && <p className="hint mt-3">The app isn’t connected to a server yet. Set the two Supabase values described in match-point/README.md, then build it again.</p>}
      {configured && expired && <div className="mt-2 mb-2.5 flex items-center justify-between gap-3 rounded-[10px] bg-muted py-2 pr-2 pl-3.5 text-[15px] leading-tight"><span>Sign in again to send and receive changes.</span><a href="/login" className="rounded-[9px] bg-primary px-4 py-3 font-bold text-primary-foreground">Sign in</a></div>}
      {waiting > 0 && <Waiting n={waiting} />}

      {configured && !me && (
        <>
          <section className="mt-3"><h2 className="text-lg">Score at a court</h2><p className="hint mb-3">Scan the tournament’s QR code, or type its link here. You don’t need an account.</p><LinkForm onOpen={openHere} /></section>
          <section className="mt-8"><h2 className="text-lg">Run a tournament</h2><p className="hint mb-3">Organizers sign in with Google.</p><a href="/login" className="inline-flex min-h-[46px] items-center rounded-[9px] bg-muted px-4 font-bold">Sign in</a></section>
        </>
      )}

      {me && !home?.loaded && empty && <p className="hint mt-4" role="status">Loading tournaments…</p>}
      {me && home?.loaded && empty && <p className="hint mt-4">{organizer ? 'Nothing here yet. Create a club to share players between tournaments, or start a tournament on its own.' : 'No tournaments on this device yet. Scan a tournament’s QR code, or open its link.'}</p>}

      {home?.clubs.map(({ club, role, tournaments }) => {
        const admin = organizer && (role === 'admin' || role === 'super_admin');
        return (
          <Group key={club.id} title={club.name} tools={admin && <>
            <Button variant="ghost" size="icon" aria-label={`${club.name}: settings`} onClick={() => openSheet({ type: 'club', id: club.id })}><Settings2 /></Button>
            <Button className="min-h-10 py-1 text-[15px]" onClick={() => openSheet({ type: 'newTournament', club: club.id })}>New tournament</Button>
          </>}>
            {tournaments.map(t => <Row key={t.id} t={t} />)}{!tournaments.length && <p className="hint border-t py-3">No tournaments yet.</p>}
          </Group>
        );
      })}
      {!!home?.shared.length && <Group title="Opened from a link">{home.shared.map(t => <Row key={t.id} t={t} />)}</Group>}
      {!!home?.standalone.length && <Group title={home.clubs.length ? 'Without a club' : 'Your tournaments'}>{home.standalone.map(t => <Row key={t.id} t={t} />)}</Group>}

      {me && (
        <div className="mt-7 flex flex-wrap gap-2.5">
          {organizer && <><Button variant="primary" onClick={() => openSheet({ type: 'newTournament', club: null })}>New tournament</Button><Button onClick={() => openSheet({ type: 'newClub' })}>New club</Button></>}
          <Button onClick={() => openSheet({ type: 'link' })}>Open a tournament link</Button>
        </div>
      )}
      {me?.anonymous && <p className="hint mt-6">Organizing a tournament yourself? <a className="link" href="/login">Sign in with Google</a></p>}
    </main>
  );
}

const Group = ({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) => (
  <section className="mt-5"><div className="mb-1 flex min-h-11 items-center gap-1.5"><h2 className="flex-1 text-lg [overflow-wrap:anywhere]">{title}</h2>{tools}</div>{children}</section>
);
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const Row = ({ t }: { t: TournamentRow }) => (
  <button type="button" className="flex min-h-[58px] w-full items-center gap-3 border-t py-1.5 text-left" onClick={() => go({ view: 'list', tid: t.id })}>
    <span className={`min-w-0 flex-1 text-[17px] leading-tight [overflow-wrap:anywhere] ${t.finished_at ? 'text-muted-foreground' : 'font-semibold'}`}>{t.name}<small className="block text-sm font-normal text-muted-foreground">{t.kind === 'doubles' ? 'Doubles' : 'Singles'} · {day(t.finished_at ?? t.created_at)}</small></span>
    <Pill status={t.finished_at ? 'done' : 'ongoing'}>{t.finished_at ? 'Finished' : 'Active'}</Pill><ChevronRight className="size-5 shrink-0 text-muted-foreground" />
  </button>
);

const openHere = async (slug: string) => go({ view: 'list', tid: await openShared(slug) });

/** For when the QR code can't be scanned: the link, or just the last part of it. */
export function LinkForm({ onOpen }: { onOpen: (slug: string) => void | Promise<void> }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); const slug = codeFrom(text); if (!slug) { setError('That link doesn’t look right.'); return }
    setBusy(true); setError('');
    try { await onOpen(slug) } catch (x) { setError(explain(x)) }
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="grid max-w-sm gap-3.5">
      <Field label="Tournament link or code"><Input value={text} onChange={e => setText(e.target.value)} placeholder="saturday-open-k3f9" autoCapitalize="none" autoCorrect="off" spellCheck={false} required /></Field>
      {error && <p role="alert" className="text-[15px] text-destructive">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy || !configured}>{busy ? 'Opening…' : 'Open tournament'}</Button>
    </form>
  );
}
