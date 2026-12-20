'use client';
import { ArrowLeftRight, ArrowRight, CheckCircle2, Lock, QrCode, RotateCcw, ShieldCheck, Sun, Undo2, WifiOff, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Ball, SetCell } from '@/components/app/bits';
import { JoinForm } from '@/components/app/home';
import { auth, startAuth } from '@/data/auth';
import { PRESETS, play, pointList, pointText, setsText, stake, type SetScore, type Side } from '@/domain/scoring';

// Starts at 4–3, 40–30 in a First-to-5 set (match point for Carlo; one tap for Diego reaches 1st deuce, then 4–4 tie-break).
const DEMO_INITIAL = '000011110000111100001111000001010';
const DEMO_FMT = PRESETS['First to 5'];
const DEMO_NAMES: [string[], string[]] = [['Carlo'], ['Diego']];

function DemoScorer() {
  const [ev, setEv] = useState(DEMO_INITIAL);
  const [swap, setSwap] = useState(false);
  const r = play(DEMO_FMT, 0, pointList(ev));
  const order: Side[] = swap ? [1, 0] : [0, 1];
  const mp = !r.over && stake(DEMO_FMT, 0, pointList(ev)).match.length > 0;
  const deuce = r.kind === 'game' && r.p[0] >= 3 && r.p[0] === r.p[1];
  const nth = r.p[0] - 2;
  const phase = !r.over && r.kind === 'tb'
    ? 'Tie-break'
    : deuce
      ? (nth >= DEMO_FMT.deuce ? 'Sudden death' : '1st deuce')
      : null;
  const columns: (SetScore & { now?: boolean })[] = [...r.sets, ...(r.over ? [] : [{ g: r.g, now: true }])];

  const award = (w: Side) => {
    if (!r.over) setEv(cur => cur + w);
  };

  return (
    <div className="grid gap-2.5">
      <div className="relative aspect-[16/11] min-h-[300px] w-full overflow-hidden rounded-2xl border-2 border-[#0b0f14]/15 shadow-[0_20px_50px_-15px_rgb(11_61_145/0.35)] dark:border-white/15 dark:shadow-[0_20px_50px_-15px_rgb(0_0_0/0.7)]">
        <div className="grid h-full w-full grid-cols-2">
          {order.map(w => (
            <button
              key={w}
              type="button"
              aria-label={`Demo: point to ${DEMO_NAMES[w][0]}`}
              onPointerDown={e => {
                e.currentTarget.blur();
                if (e.isPrimary && !e.button) award(w);
              }}
              onClick={e => {
                if (e.detail === 0) award(w);
              }}
              className={`half p${w} select-none`}
            >
              <span className="in">
                <span className="name !text-[clamp(20px,3.2vw,30px)]">
                  {!r.over && r.server === w && <Ball />}
                  <span>{DEMO_NAMES[w][0]}</span>
                </span>
                <span className="pts !text-[clamp(76px,13vw,124px)]">{r.over ? r.won[w] : pointText(r, w)}</span>
              </span>
            </button>
          ))}
        </div>

        {/* TV set/game score bug */}
        <div
          className="chip bug !top-3 !left-3 !text-[14px]"
          style={{ gridTemplateColumns: `auto repeat(${columns.length}, auto)` }}
        >
          {([0, 1] as Side[]).map(w => [
            <span key={`n${w}`} className="bn">
              <i className={`dot d${w}`} aria-hidden="true" />
              {DEMO_NAMES[w][0]}
            </span>,
            ...columns.map((x, i) => (
              <b key={`${w}-${i}`} className={x.now ? 'now' : ''}>
                {x.now ? x.g[w] : <SetCell set={x} side={w} />}
              </b>
            )),
          ])}
        </div>

        {/* Reset button top-right */}
        <button
          type="button"
          onClick={() => { setEv(DEMO_INITIAL); setSwap(false) }}
          aria-label="Reset demo score"
          className="chip !top-3 !right-3 inline-flex h-9 items-center gap-1.5 px-2.5 text-xs font-bold hover:bg-[#222930] active:bg-[#2a3138]"
        >
          <RotateCcw className=" !size-3.5" />
          Reset
        </button>

        {mp && (
          <div className="chip !top-14 left-1/2 -translate-x-1/2 border-2 border-[#0b0f14] !bg-white px-3 py-1 text-xs font-bold whitespace-nowrap !text-[#0b0f14] shadow-sm sm:!top-3">
            Up next: Ana / Bea vs Eva / Leo
          </div>
        )}

        {phase && (
          <div className="chip left-1/2 !bottom-16 -translate-x-1/2 px-3 py-1 text-xs font-bold whitespace-nowrap">
            {phase}
          </div>
        )}

        {!r.over ? (
          <div className="chip !bottom-3 left-1/2 flex -translate-x-1/2 overflow-hidden !rounded-full shadow-md">
            <button
              type="button"
              aria-label="Undo demo point"
              disabled={!ev.length}
              onClick={() => setEv(cur => cur.slice(0, -1))}
              className="grid h-10 w-12 place-items-center text-white hover:bg-white/10 active:bg-white/20 disabled:opacity-40"
            >
              <Undo2 className="!size-5" />
            </button>
            <button
              type="button"
              aria-label="Switch demo court sides"
              onClick={() => setSwap(s => !s)}
              className="grid h-10 w-12 place-items-center border-l border-white/20 text-white hover:bg-white/10 active:bg-white/20"
            >
              <ArrowLeftRight className="!size-5" />
            </button>
          </div>
        ) : (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/45 p-4">
            <div className="w-full max-w-[260px] rounded-xl bg-background p-4 text-center text-foreground shadow-2xl">
              <strong className="block text-xl leading-tight">{DEMO_NAMES[r.winner!][0]} wins</strong>
              <p className="num mt-1 mb-3 text-4xl leading-none font-extrabold">{setsText(r.sets, r.winner!)}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEv(cur => cur.slice(0, -1))}
                  className="min-h-10 rounded-lg bg-muted px-3 text-sm font-bold"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => setEv(DEMO_INITIAL)}
                  className="min-h-10 flex-1 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground"
                >
                  Play again
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="text-center text-xs font-medium text-muted-foreground">
        Interactive court preview — tap the <b className="text-foreground">blue</b> or <b className="text-foreground">yellow</b> half to score a live point.
      </p>
    </div>
  );
}

export function Landing() {
  const { me } = auth.use();
  const organizer = !!me && !me.anonymous;

  useEffect(() => {
    // Forward legacy /#/t/<id> deep links straight into /tournaments
    if (location.hash.startsWith('#/t/')) {
      location.replace(`/tournaments${location.hash}`);
      return;
    }
    startAuth();
  }, []);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Top navigation */}
      <header className="mx-auto flex max-w-[1080px] items-center justify-between gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))] pb-3 sm:px-6">
        <span className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
          <span className="size-7 shrink-0 [--ball:#e4ff3a]">
            <Ball />
          </span>
          Match Point
        </span>
        <nav className="flex items-center gap-2 sm:gap-3" aria-label="Primary">
          {/* Plain links so precached pages open instantly even in Flight Mode */}
          {!organizer && <a href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">Sign in</a>}
          <a
            href="/tournaments"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 py-2 text-sm font-bold text-primary-foreground"
          >
            {me ? 'Your tournaments' : 'Open app'}
            <ArrowRight className="size-4" />
          </a>
        </nav>
      </header>

      <main className="mx-auto max-w-[1080px] px-4 pb-20 sm:px-6">
        {/* Hero */}
        <section className="mt-6 grid items-center gap-8 lg:mt-12 lg:grid-cols-[1.02fr_1fr] lg:gap-12">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border bg-muted/60 px-3 py-1 text-xs font-bold tracking-wide uppercase">
              <span className="size-2 rounded-full bg-[#0b3d91] dark:bg-[#ffe05a]" />
              Court-side tournament &amp; live scoring PWA
            </div>
            <h1 className="mt-4 text-[clamp(34px,6vw,56px)] leading-[1.02] font-extrabold tracking-tight">
              Run the draw.
              <span className="block text-primary">Turn every phone into a court scoreboard.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
              Pair balanced singles or rotating-partner doubles rounds in seconds, hand players a 6-digit PIN to score their own court, and keep every point safe—even when club Wi-Fi drops.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="/tournaments"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] bg-primary px-5 py-2.5 text-base font-bold text-primary-foreground"
              >
                {organizer ? 'Go to your tournaments' : 'Open tournaments'}
                <ArrowRight className="size-4" />
              </a>
              <a
                href="#join"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] bg-muted px-5 py-2.5 text-base font-bold text-foreground"
              >
                <QrCode className="size-[18px]" />
                Score with a PIN
              </a>
            </div>

            <dl className="mt-8 grid max-w-md grid-cols-3 gap-4 border-t pt-5">
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Sunlight contrast</dt>
                <dd className="num mt-0.5 text-3xl leading-none font-extrabold">15:1</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Tap response</dt>
                <dd className="num mt-0.5 text-3xl leading-none font-extrabold">0 ms</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Volunteer join</dt>
                <dd className="num mt-0.5 text-3xl leading-none font-extrabold">3 sec</dd>
              </div>
            </dl>
          </div>

          <DemoScorer />
        </section>

        {/* Feature bento grid */}
        <section className="mt-16 lg:mt-24" aria-labelledby="features-heading">
          <div className="max-w-2xl">
            <h2 id="features-heading" className="text-[clamp(24px,4vw,34px)] leading-[1.1] font-extrabold">
              Built for Saturday club sessions, not spreadsheets.
            </h2>
            <p className="mt-2 text-[16px] text-muted-foreground">
              Every screen is tuned for bright glare, sweaty thumbs, late arrivals, and multi-court chaos.
            </p>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-2 lg:grid-cols-12">
            {/* Card 1: Smart Pairing & Glicko Ratings */}
            <article className="flex flex-col justify-between rounded-2xl border bg-muted/35 p-5 sm:p-6 lg:col-span-7">
              <div>
                <div className="inline-flex items-center gap-2 text-sm font-bold text-primary">
                  <Zap className="size-4" />
                  Glicko ratings &amp; round-by-round pairing
                </div>
                <h3 className="mt-1.5 text-xl leading-snug font-bold">
                  Balanced courts without repeat partners or unfair byes
                </h3>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Players can arrive late or step out between rounds. Match Point pairs evenly matched courts from historical singles/doubles ratings, avoids repeat matchups, and lets you swap any two players in two taps.
                </p>
              </div>

              <div className="mt-5 rounded-xl border bg-background p-3.5 text-sm shadow-xs">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
                  <span>ROUND 3 SUGGESTION · DOUBLES</span>
                  <span>GAP: 15 PTS</span>
                </div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t py-2">
                  <div className="flex flex-wrap justify-end gap-1">
                    <span className="rounded-md bg-muted px-2 py-1 font-semibold">Carlo <span className="num text-muted-foreground">1540</span></span>
                    <span className="rounded-md bg-muted px-2 py-1 font-semibold">Bea <span className="num text-muted-foreground">1310</span></span>
                  </div>
                  <span className="text-xs text-muted-foreground">vs</span>
                  <div className="flex flex-wrap gap-1">
                    <span className="rounded-md bg-muted px-2 py-1 font-semibold">Diego <span className="num text-muted-foreground">1435</span></span>
                    <span className="rounded-md bg-muted px-2 py-1 font-semibold">Ana <span className="num text-muted-foreground">1400</span></span>
                  </div>
                </div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t pt-2">
                  <div className="flex justify-end">
                    <span className="rounded-md bg-primary px-2 py-1 font-semibold text-primary-foreground">Leo <span className="num opacity-80">1490</span></span>
                  </div>
                  <span />
                  <div>
                    <span className="pill">Bye</span>
                  </div>
                </div>
              </div>
            </article>

            {/* Card 2: PIN + QR + Public Scoreboard */}
            <article className="flex flex-col justify-between rounded-2xl border bg-muted/35 p-5 sm:p-6 lg:col-span-5">
              <div>
                <div className="inline-flex items-center gap-2 text-sm font-bold text-primary">
                  <QrCode className="size-4" />
                  Zero-account court onboarding
                </div>
                <h3 className="mt-1.5 text-xl leading-snug font-bold">
                  Scan a QR, type a PIN, start scoring
                </h3>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Court volunteers never sign up or verify emails. Share a separate live public scoreboard link that updates every 5 seconds without leaking last names or player ratings.
                </p>
              </div>

              <div className="mt-5 grid gap-2 rounded-xl border bg-background p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground">COURT SCORER PIN</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    <Lock className="size-3" />
                    Tablet child-lock ready
                  </span>
                </div>
                <p className="num text-4xl leading-none font-extrabold tracking-widest">482910</p>
                <p className="text-xs text-muted-foreground">One device holds a match lock at a time; admins can take over or audit every edit.</p>
              </div>
            </article>

            {/* Card 3: Offline-first */}
            <article className="rounded-2xl border bg-muted/35 p-5 sm:p-6 lg:col-span-5">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-primary">
                <WifiOff className="size-4" />
                True offline-first engine
              </div>
              <h3 className="mt-1.5 text-xl leading-snug font-bold">
                Dead-zone &amp; Flight Mode proof
              </h3>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                Every point writes locally to IndexedDB first and drains through a causal outbox when reception returns—plus a dedicated Offline Mode checkout for remote courts with zero signal.
              </p>
            </article>

            {/* Card 4: Sunlight + Custom Formats */}
            <article className="rounded-2xl border bg-muted/35 p-5 sm:p-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-sm font-bold text-primary">
                <Sun className="size-4" />
                Every club format &amp; full edit history
              </div>
              <h3 className="mt-1.5 text-xl leading-snug font-bold">
                Fast4, First to 5, Pro Set, or 3-setters with match tie-breaks
              </h3>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                Configure sudden-death deuce (1st or 2nd), tie-break triggers, and deciding match tie-breaks. Walkovers, retirements, and manual score adjustments are automatically recorded in an immutable match audit trail.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {['Standard', 'First to 5', 'Fast4', 'Pro set', 'Sudden death', 'Match tie-break', 'Per-player tabs'].map(tag => (
                  <span key={tag} className="rounded-full border bg-background px-3 py-1 text-xs font-semibold">
                    {tag}
                  </span>
                ))}
              </div>
            </article>
          </div>
        </section>

        {/* How a session runs */}
        <section className="mt-16 rounded-2xl bg-[#0b3d91] p-6 text-white sm:p-8 lg:mt-20">
          <h2 className="text-2xl leading-tight font-extrabold sm:text-3xl">From warm-up to standings in three steps</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            <div>
              <span className="num inline-grid size-8 place-items-center rounded-full bg-[#ffe05a] text-lg font-extrabold text-[#0b0f14]">1</span>
              <h3 className="mt-3 text-lg font-bold">Create a club or one-off draw</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/85">
                Keep a shared club roster whose ratings carry from week to week, or spin up a standalone tournament in 15 seconds.
              </p>
            </div>
            <div>
              <span className="num inline-grid size-8 place-items-center rounded-full bg-[#ffe05a] text-lg font-extrabold text-[#0b0f14]">2</span>
              <h3 className="mt-3 text-lg font-bold">Pair rounds as players check in</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/85">
                Generate a full singles round robin or pair rounds dynamically as courts finish—toggle late players Away anytime.
              </p>
            </div>
            <div>
              <span className="num inline-grid size-8 place-items-center rounded-full bg-[#ffe05a] text-lg font-extrabold text-[#0b0f14]">3</span>
              <h3 className="mt-3 text-lg font-bold">Post the QR by the net</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/85">
                Courts tap big blue and yellow halves to score; spectators track live rounds, per-player views, and the Wins table.
              </p>
            </div>
          </div>
        </section>

        {/* Direct Join + Organizer Launchpad */}
        <section id="join" className="mt-16 grid scroll-mt-6 gap-6 md:grid-cols-2 lg:mt-20">
          <div className="rounded-2xl border p-5 sm:p-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-primary uppercase">
              <CheckCircle2 className="size-4" />
              Court scorer
            </div>
            <h2 className="mt-1 text-2xl font-extrabold">Score at a court</h2>
            <p className="hint mt-1 mb-4">
              Type the join code and PIN from the organizer—no account required.
            </p>
            <JoinForm onJoined={tid => location.replace(`/tournaments#/t/${tid}`)} />
          </div>

          <div className="flex flex-col justify-between rounded-2xl border bg-muted/35 p-5 sm:p-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-primary uppercase">
                <ShieldCheck className="size-4" />
                Organizer workspace
              </div>
              <h2 className="mt-1 text-2xl font-extrabold">Organize a tournament</h2>
              <p className="hint mt-1">
                Manage clubs, rosters, court PINs, live round pairings, and offline checkouts from one fast dashboard.
              </p>
              <ul className="mt-4 grid gap-2 text-[15px]">
                <li className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary" />Multiple clubs &amp; concurrent active draws</li>
                <li className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary" />Printable QR posters for scorers &amp; spectators</li>
                <li className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary" />Works installed on phones &amp; court tablets</li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href="/tournaments"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-[9px] bg-primary px-4 font-bold text-primary-foreground"
              >
                Open tournaments
                <ArrowRight className="size-4" />
              </a>
              {!organizer && <a href="/login" className="inline-flex min-h-[46px] items-center justify-center rounded-[9px] border bg-background px-4 font-bold">Sign in with Google</a>}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t py-6">
        <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-3 px-4 text-sm text-muted-foreground sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold text-foreground">
            <span className="size-4 [--ball:#e4ff3a]"><Ball /></span>
            Match Point
          </span>
          <div className="flex items-center gap-5">
            <a className="link" href="/tournaments">Tournaments</a>
            <a className="link" href="/login">Organizer sign in</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
