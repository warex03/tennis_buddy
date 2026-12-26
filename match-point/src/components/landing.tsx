'use client';
import { ArrowLeftRight, ArrowRight, Clapperboard, Dumbbell, QrCode, RotateCcw, Scissors, SlidersHorizontal, Trophy, Undo2, WifiOff, Zap, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Ball, SetCell } from '@/components/app/bits';
import { LinkForm } from '@/components/app/home';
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

// ---------- What Tennis Buddy can do ----------

interface Tool { name: string; icon: LucideIcon; status: string; ready?: boolean; title: string; text: string; link?: { href: string; label: string } }

// One entry per service of the repo. Be honest about which ones can be used on this site.
const TOOLS: Tool[] = [
  {
    name: 'Match Point', icon: Trophy, status: 'Ready to use', ready: true, title: 'Tournaments and live scores',
    text: 'Pair fair rounds, score every court from a phone, and let everyone follow along from one link.',
    link: { href: '#match-point', label: 'See how it works' },
  },
  {
    name: 'Workouts', icon: Dumbbell, status: 'Ready to use', ready: true, title: 'Get strong and quick for tennis',
    text: 'Follow ready-made workouts, see every exercise in 3D, and train to a timer at match pace. Sign in to tick them off and make your own.',
    link: { href: '/workouts', label: 'Open Workouts' },
  },
  {
    name: 'Short Balls', icon: Clapperboard, status: 'Runs on your computer', title: 'Highlight reels from court videos',
    text: 'Put in a long video of your session. It finds the rallies, cuts the waiting, and gives you short reels to post.',
    link: { href: '#short-balls', label: 'See how it works' },
  },
  {
    name: 'Video Slice', icon: Scissors, status: 'Planned', title: 'Cut videos by hand',
    text: 'For when you want to pick the moments yourself: mark the parts to keep on a timeline, then export one video.',
  },
];

const Brand = ({ className }: { className: string }) => <span className={`shrink-0 [--ball:#e4ff3a] ${className}`}><Ball /></span>;

/** One thing Match Point does, with an optional picture of it below. */
function Feature({ icon: Icon, label, title, className, children, picture }: { icon: LucideIcon; label: string; title: string; className: string; children: ReactNode; picture?: ReactNode }) {
  return (
    <article className={`flex flex-col justify-between rounded-2xl border bg-muted/35 p-5 sm:p-6 ${className}`}>
      <div>
        <p className="inline-flex items-center gap-2 text-sm font-bold text-primary"><Icon className="size-4" />{label}</p>
        <h3 className="mt-1.5 text-xl leading-snug font-bold">{title}</h3>
        <p className="mt-1.5 text-[15px] text-muted-foreground">{children}</p>
      </div>
      {picture && <div className="mt-5">{picture}</div>}
    </article>
  );
}

const Chip = ({ name, rating }: { name: string; rating: number }) => <span className="rounded-md bg-muted px-2 py-1 font-semibold">{name} <span className="num text-muted-foreground">{rating}</span></span>;
const PairingExample = () => (
  <div className="rounded-xl border bg-background p-3.5 text-sm">
    <p className="mb-2 text-xs font-semibold text-muted-foreground">Round 3, doubles</p>
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t py-2">
      <div className="flex flex-wrap justify-end gap-1"><Chip name="Carlo" rating={1540} /><Chip name="Bea" rating={1310} /></div>
      <span className="text-xs text-muted-foreground">vs</span>
      <div className="flex flex-wrap gap-1"><Chip name="Diego" rating={1435} /><Chip name="Ana" rating={1400} /></div>
    </div>
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-t pt-2">
      <div className="flex justify-end"><Chip name="Leo" rating={1490} /></div><span /><div><span className="pill">Bye</span></div>
    </div>
  </div>
);
/** The public page in small: one match to pick up, one that somebody is already scoring. */
const LinkExample = () => (
  <div className="rounded-xl border bg-background p-3.5 text-[15px]">
    <div className="flex items-center justify-between gap-3 pb-2.5"><span>Ana <span className="text-muted-foreground">vs</span> Bea</span><span className="pill ready">To play</span></div>
    <div className="flex items-center justify-between gap-3 border-t pt-2.5"><span>Carlo <b className="num text-lg">4–3</b> Diego</span><span className="pill ongoing">Ongoing</span></div>
  </div>
);

const STEPS = [
  ['Create a club or a one-off tournament', 'Keep one player list for your club, with ratings that carry over from week to week. Or start a tournament on its own.'],
  ['Pair rounds as players arrive', 'Create a full singles round robin, or pair one round at a time as courts finish. Mark late players as away.'],
  ['Put the QR code by the net', 'Anyone who scans it can follow the scores, or tap a match and score it.'],
];

const REELS = [
  ['Finds the rallies by sound', 'It listens for the ball being hit, so nobody has to scrub through an hour of video.'],
  ['Cuts the waiting', 'Picking up balls, walking and chatting drop out by themselves.'],
  ['Fits a phone screen', 'Upright for Reels, TikTok and Shorts with every player in view, or the full original picture.'],
  ['Splits long sessions', 'You get several reels that stay under the length and file size you choose.'],
];

/** A long video: widths are parts of it, true where there is a rally. */
const TIMELINE: [number, boolean][] = [[9, false], [12, true], [6, false], [16, true], [11, false], [8, true], [5, false], [14, true], [9, false], [10, true]];
const ReelsPicture = () => (
  <div className="rounded-2xl border bg-muted/35 p-5 sm:p-6" role="img" aria-label="A long video with the rallies marked, and below it a short reel made of only those rallies">
    <p className="text-sm font-semibold">Your video</p>
    <div className="mt-2 flex h-14 gap-0.5 overflow-hidden rounded-lg">
      {TIMELINE.map(([w, rally], i) => <span key={i} style={{ flexGrow: w }} className={rally ? 'bg-[#0b3d91] dark:bg-[#4d8dff]' : 'bg-border/60'} />)}
    </div>
    <p className="mt-6 text-sm font-semibold">Your reel</p>
    <div className="mt-2 flex h-14 w-3/5 gap-0.5 overflow-hidden rounded-lg">
      {TIMELINE.filter(([, rally]) => rally).map(([w], i) => <span key={i} style={{ flexGrow: w }} className="bg-[#0b3d91] dark:bg-[#4d8dff]" />)}
    </div>
    <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-2"><i className="size-3 rounded-sm bg-[#0b3d91] dark:bg-[#4d8dff]" />Rally</span>
      <span className="inline-flex items-center gap-2"><i className="size-3 rounded-sm bg-border/60" />Waiting, cut out</span>
    </p>
  </div>
);

const H2 = 'text-[clamp(26px,4.4vw,38px)] leading-[1.08] font-extrabold tracking-tight';
const MAIN_LINK = 'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] bg-primary px-5 py-2.5 font-bold text-primary-foreground';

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
      <header className="mx-auto flex max-w-[1080px] items-center justify-between gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))] pb-3 sm:px-6">
        <span className="inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight whitespace-nowrap"><Brand className="size-7" />Tennis Buddy</span>
        <nav className="flex items-center gap-1 sm:gap-3" aria-label="Primary">
          <a href="#tools" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground sm:block">Tools</a>
          {/* Plain links so precached pages open instantly even in Flight Mode */}
          <a href={organizer ? '/dashboard' : '/login'} className="rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground">{organizer ? 'Dashboard' : 'Sign in'}</a>
          <a href="/tournaments" className="hidden min-h-10 items-center gap-1.5 rounded-[9px] bg-primary px-3.5 py-2 text-sm font-bold text-primary-foreground min-[420px]:inline-flex">
            {me ? 'Your tournaments' : 'Open Match Point'}
          </a>
        </nav>
      </header>

      <main className="mx-auto max-w-[1080px] px-4 pb-20 sm:px-6">
        <section className="mt-8 max-w-3xl lg:mt-16">
          <h1 className="text-[clamp(38px,7vw,68px)] leading-none font-extrabold tracking-tight text-balance">Your all-in-one tennis assistant</h1>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-muted-foreground sm:text-lg">
            Run your club’s tournaments and score them live from any phone. Follow workouts made for tennis. Turn long court videos into short reels. Tennis Buddy takes care of the work around your tennis, so you can play more of it.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="/tournaments" className={MAIN_LINK}>{me ? 'Go to your tournaments' : 'Open Match Point'}<ArrowRight className="size-4" /></a>
            <a href="#open" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] bg-muted px-5 py-2.5 font-bold"><QrCode className="size-[18px]" />Score a match</a>
          </div>
        </section>

        <section id="tools" className="mt-12 scroll-mt-6 lg:mt-16" aria-label="Tools">
          <div className="grid gap-4 md:grid-cols-2">
            {TOOLS.map(({ name, icon: Icon, status, ready, title, text, link }) => (
              <article key={name} className={`flex flex-col rounded-2xl border p-5 sm:p-6 ${ready ? 'border-2 border-primary' : ''}`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="inline-flex items-center gap-2 text-lg font-extrabold"><Icon className="size-5 text-primary" />{name}</h2>
                  <span className={`pill ${ready ? 'ongoing' : ''}`}>{status}</span>
                </div>
                <p className="mt-4 text-xl leading-snug font-bold">{title}</p>
                <p className="mt-1.5 mb-4 text-[15px] text-muted-foreground">{text}</p>
                {link && <a href={link.href} className="link mt-auto self-start font-semibold">{link.label}<span className="sr-only">: {name}</span></a>}
              </article>
            ))}
          </div>
        </section>

        <section id="match-point" className="mt-20 scroll-mt-6 lg:mt-28">
          <div className="grid items-center gap-8 lg:grid-cols-[0.85fr_1fr] lg:gap-12">
            <div>
              <p className="inline-flex items-center gap-2 font-bold text-primary"><Trophy className="size-5" />Match Point</p>
              <h2 className={`mt-2 ${H2}`}>Run the draw. Score every court from a phone.</h2>
              <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
                Tap the side that won the point. Match Point keeps the games, sets, tie-breaks and who serves next, and shows the score to everyone who has the link. Try it here.
              </p>
            </div>
            <DemoScorer />
          </div>

          <div className="mt-10 grid gap-4 lg:grid-cols-12">
            <Feature icon={Zap} label="Pairing" title="Even matches, few repeats, fair byes" className="lg:col-span-7" picture={<PairingExample />}>
              Players can arrive late or sit out a round. Match Point rates everyone from their results, pairs players of similar strength, and lets you swap any two with two taps.
            </Feature>
            <Feature icon={QrCode} label="One link for everyone" title="Scan it to watch. Tap a match to score it." className="lg:col-span-5" picture={<LinkExample />}>
              No account needed. One phone scores a match at a time, and if it goes offline someone else can carry on. Last names and ratings stay private.
            </Feature>
            <Feature icon={WifiOff} label="Bad signal" title="Keeps scoring without a connection" className="lg:col-span-5">
              Every point is saved on the phone first and sent when the connection is back. For a court with no signal at all, take the whole tournament offline.
            </Feature>
            <Feature icon={SlidersHorizontal} label="Your rules" title="Fast4, First to 5, pro set or full sets" className="lg:col-span-7">
              Choose sudden death, where tie-breaks start and how the deciding set is played. Walkovers, early endings and corrected results are kept in each match’s history.
            </Feature>
          </div>

          <div className="mt-4 rounded-2xl bg-[#0b3d91] p-6 text-white sm:p-8">
            <h3 className="text-2xl leading-tight font-extrabold">How a session runs</h3>
            <ol className="mt-6 grid gap-6 md:grid-cols-3">
              {STEPS.map(([title, text], i) => (
                <li key={title}>
                  <span className="num inline-grid size-8 place-items-center rounded-full bg-[#ffe05a] text-lg font-extrabold text-[#0b0f14]">{i + 1}</span>
                  <h4 className="mt-3 text-lg font-bold">{title}</h4>
                  <p className="mt-1 text-[15px] leading-relaxed text-white/85">{text}</p>
                </li>
              ))}
            </ol>
          </div>

          <div id="open" className="mt-4 grid scroll-mt-6 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border p-5 sm:p-6">
              <h3 className="text-2xl font-extrabold">Watch or score a match</h3>
              <p className="hint mt-1 mb-4">Scan the tournament’s QR code, or type its link here. You don’t need an account.</p>
              {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a plain page load, like the links here */}
              <LinkForm onOpen={slug => location.assign(`/t/${slug}`)} />
            </div>
            <div className="flex flex-col rounded-2xl border bg-muted/35 p-5 sm:p-6">
              <h3 className="text-2xl font-extrabold">Organize a tournament</h3>
              <p className="hint mt-1 mb-4">Sign in with Google to create clubs and tournaments. You can run several at once, and install the app on your phone or a court tablet.</p>
              <div className="mt-auto flex flex-wrap gap-2.5">
                {!organizer && <a href="/login" className={MAIN_LINK}>Sign in with Google</a>}
                {organizer && <a href="/tournaments" className={MAIN_LINK}>Go to your tournaments<ArrowRight className="size-4" /></a>}
              </div>
            </div>
          </div>
        </section>

        <section id="short-balls" className="mt-20 grid scroll-mt-6 items-center gap-8 lg:mt-28 lg:grid-cols-2 lg:gap-12">
          <div>
            <p className="inline-flex items-center gap-2 font-bold text-primary"><Clapperboard className="size-5" />Short Balls</p>
            <h2 className={`mt-2 ${H2}`}>An hour of court video, cut down to the rallies.</h2>
            <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {REELS.map(([title, text]) => <div key={title}><dt className="font-bold">{title}</dt><dd className="mt-0.5 text-[15px] text-muted-foreground">{text}</dd></div>)}
            </dl>
            <p className="hint mt-5">Works best with a camera that stands still behind the baseline. For now it runs on your own computer with Docker and isn’t part of this website yet.</p>
          </div>
          <ReelsPicture />
        </section>
      </main>

      <footer className="border-t py-6">
        <div className="mx-auto flex max-w-[1080px] flex-wrap items-center justify-between gap-3 px-4 text-sm text-muted-foreground sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold text-foreground"><Brand className="size-4" />Tennis Buddy</span>
          <div className="flex items-center gap-5">
            <a className="link" href="/tournaments">Match Point</a>
            <a className="link" href="/workouts">Workouts</a>
            <a className="link" href={organizer ? '/dashboard' : '/login'}>{organizer ? 'Dashboard' : 'Sign in'}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
