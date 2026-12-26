'use client';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Pill, ROLE, SignInAgain, Toast, Waiting, plural } from '@/components/app/bits';
import { SignOutButton } from '@/components/app/sign-out';
import { SiteHeader } from '@/components/site-header';
import { auth, authReady, startAuth, type Me } from '@/data/auth';
import { configured } from '@/data/supabase';
import type { TournamentRow } from '@/data/types';
import { newest, useHome, useWaiting, type HomeView } from '@/data/view';
import { tickKey } from '@/data/workouts';
import { exercisesOf } from '@/domain/starters';
import { useHomeSync } from '@/lib/refresh';
import { hashOf, useNow } from '@/lib/ui';
import { choose, useChosen, useToday, useWorkouts, useWorkoutsSync } from '@/lib/workouts';

const H1 = 'mt-5 text-[clamp(30px,5vw,46px)] leading-none font-extrabold tracking-tight [overflow-wrap:anywhere] lg:mt-8';
const CARD = 'rounded-2xl border p-5 sm:p-6';

/** Where people land after signing in. Prerendered and drawn from this device, so it opens in Flight Mode and never asks the server first who is here. */
export function DashboardPage() {
  const ready = authReady.use(), { me } = auth.use();
  useEffect(startAuth, []);
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto max-w-[1080px] px-4 pb-20 sm:px-6">{!ready ? <p className="hint mt-6" role="status">Loading…</p> : me && !me.anonymous ? <Mine me={me} /> : <SignedOut />}</main>
      <Toast />
    </div>
  );
}

const SignedOut = () => (
  <>
    <h1 className={H1}>Your dashboard</h1>
    <p className="mt-4 mb-6 max-w-xl text-[17px] text-muted-foreground">{configured ? 'Sign in to see your tournaments and today’s workout here.' : 'The app isn’t connected to a server yet.'}</p>
    {configured && <a href="/login" className="inline-flex min-h-[48px] items-center rounded-[10px] bg-primary px-5 font-bold text-primary-foreground">Sign in with Google</a>}
  </>
);

/** Only for people with an account: from here on, things are read from and kept on this device. */
function Mine({ me }: { me: Me }) {
  const day = useToday(), home = useHome(), { expired } = auth.use(), waiting = useWaiting(useNow(3000)).count, first = me.name?.split(/\s+/)[0];
  useHomeSync(); useWorkoutsSync(day);
  return (
    <>
      <h1 className={H1}>{first ? `Hi, ${first}` : 'Your dashboard'}</h1>
      <div className="mt-6">
        {expired && <SignInAgain />}{waiting > 0 && <Waiting n={waiting} />}
        <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="grid gap-4"><Tournaments home={home} /><Clubs home={home} /></div>
          <div className="grid gap-4"><Today day={day} /><Profile me={me} /></div>
        </div>
      </div>
    </>
  );
}

const Card = ({ title, link, children }: { title: string; link?: { href: string; label: string }; children: ReactNode }) => (
  <section className={CARD}>
    <div className="mb-1.5 flex min-h-11 items-center justify-between gap-3"><h2 className="text-xl font-extrabold">{title}</h2>{link && <a href={link.href} className="link shrink-0 text-[15px] font-semibold">{link.label}</a>}</div>
    {children}
  </section>
);

const MOST = 5;
function Tournaments({ home }: { home: HomeView | undefined }) {
  const all = home ? [
    ...home.clubs.flatMap(({ club, tournaments }) => tournaments.map(t => ({ t, where: club.name }))),
    ...home.standalone.map(t => ({ t, where: '' })), ...home.shared.map(t => ({ t, where: 'Opened from a link' })),
  ].sort((a, b) => newest(a.t, b.t)) : [];
  return (
    <Card title="Tournaments" link={{ href: '/tournaments', label: all.length > MOST ? `See all ${all.length}` : 'Open Match Point' }}>
      {all.slice(0, MOST).map(({ t, where }) => <Row key={t.id} t={t} where={where} />)}
      {!all.length && <p className="hint" role="status">{home?.loaded ? 'No tournaments yet. Open Match Point to create one, or to start a club.' : 'Loading tournaments…'}</p>}
    </Card>
  );
}
const Row = ({ t, where }: { t: TournamentRow; where: string }) => (
  <a href={`/tournaments${hashOf({ view: 'list', tid: t.id })}`} className="flex min-h-[58px] items-center gap-3 border-t py-1.5">
    <span className={`min-w-0 flex-1 text-[17px] leading-tight [overflow-wrap:anywhere] ${t.finished_at ? 'text-muted-foreground' : 'font-semibold'}`}>{t.name}<small className="block text-sm font-normal text-muted-foreground">{[where, t.kind === 'doubles' ? 'Doubles' : 'Singles'].filter(Boolean).join(' · ')}</small></span>
    <Pill status={t.finished_at ? 'done' : 'ongoing'}>{t.finished_at ? 'Finished' : 'Active'}</Pill><ChevronRight className="size-5 shrink-0 text-muted-foreground" />
  </a>
);

function Clubs({ home }: { home: HomeView | undefined }) {
  if (!home?.clubs.length) return null;
  return (
    <Card title={home.clubs.length === 1 ? 'Club' : 'Clubs'}>
      {home.clubs.map(({ club, role, tournaments }) => (
        <div key={club.id} className="flex min-h-[54px] items-center gap-3 border-t py-1.5">
          <span className="min-w-0 flex-1 text-[17px] leading-tight font-semibold [overflow-wrap:anywhere]">{club.name}<small className="block text-sm font-normal text-muted-foreground">{plural(tournaments.length, 'tournament', 'tournaments')}</small></span>
          {role && <Pill>{ROLE[role]}</Pill>}
        </div>
      ))}
    </Card>
  );
}

/** The workout this person is doing today: one with ticks, or else the one they had open last. */
function Today({ day }: { day: string }) {
  const v = useWorkouts(day), chosen = useChosen(), known = !!v && (v.loaded || !!v.problem);
  const last = v?.shown.find(w => w.id === chosen), started = (v?.shown ?? []).filter(w => exercisesOf(w).some(e => v?.ticks.has(tickKey(w.id, e.id))));
  const w = started.find(x => x === last) ?? started[0] ?? last ?? v?.shown[0];
  const done = w ? exercisesOf(w).map(e => !!v?.ticks.has(tickKey(w.id, e.id))) : [], n = done.filter(Boolean).length;
  return (
    <section className="rounded-2xl bg-[#0b3d91] p-5 text-white sm:p-6 [&_:focus-visible]:outline-[#e4ff3a]">
      <h2 className="text-[15px] font-semibold text-white/85">Today’s workout</h2>
      {!known ? <p className="mt-2 min-h-[118px]" role="status">Loading your workouts…</p> : <>
        <p className="mt-1 text-2xl leading-tight font-extrabold [overflow-wrap:anywhere]">{w ? w.name : 'You removed all the workouts'}</p>
        {w && <>
          <p className="mt-1">{n === done.length && n ? 'Workout done' : n ? `${n} of ${done.length} exercises done` : plural(done.length, 'exercise', 'exercises')}</p>
          <div aria-hidden className="mt-3 flex gap-1">{done.map((x, i) => <i key={i} className={`h-2 flex-1 rounded-full ${x ? 'bg-[#e4ff3a]' : 'bg-white/25'}`} />)}</div>
        </>}
        <a href="/workouts" onClick={() => { if (w) choose(w.id) }} className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-[9px] bg-white px-4 font-bold text-[#0b3d91]">{!w ? 'Go to workouts' : !n ? 'Start' : n < done.length ? 'Carry on' : 'Open it again'}<ArrowRight className="size-4" /></a>
      </>}
    </section>
  );
}

const Profile = ({ me }: { me: Me }) => (
  <Card title="My profile">
    <dl className="grid gap-2.5 [overflow-wrap:anywhere]">
      {me.name && <div><dt className="hint">Name</dt><dd className="font-semibold">{me.name}</dd></div>}
      <div><dt className="hint">Google account</dt><dd className="font-semibold">{me.email ?? 'No email'}</dd></div>
    </dl>
    <div className="mt-4 grid"><SignOutButton /></div>
  </Card>
);
