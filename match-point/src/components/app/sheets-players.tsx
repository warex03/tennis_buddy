'use client';
import { Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Field, Input, Segmented } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { fullName, thisTournament, usePast, type Past, type PastMatch, type TournamentView } from '@/data/view';
import { nextRound } from '@/domain/match';
import { rate, type Kind, type Level, type RatedPlayer } from '@/domain/matchmaking';
import { setsText, type Side } from '@/domain/scoring';
import { createRound, nameTaken, propose, removePlayer, savePlayer, setAway, type RoundPlan } from '@/lib/actions';
import { OUTCOMES } from '@/lib/rows';
import { closeSheet, go, toast, useNow, useSure } from '@/lib/ui';
import { LEVEL_NAME, LEVELS } from './setup';
import { OtherClubs } from './sheets-links';
import { plural } from './tournament';

// ---------- Results and ratings of one player ----------

interface Games {
  /** Every real match known here, newest first: this tournament, the finished ones, and those in our players' other clubs. */
  games: PastMatch[];
  /** Everyone in them, with the level they started from. */
  people: RatedPlayer[];
  names: (ids: string[]) => string;
  links: Past['links'];
}
function useGames(v: TournamentView): Games {
  const past = usePast(v.t.id), outsiders = new Map(past?.outsiders.map(p => [p.id, p]));
  const games = [...(past?.matches ?? []), ...thisTournament(v).filter(m => m.status === 'done')].filter(x => x.type !== 'bye' && x.type !== 'cancelled' && x.b.length).sort((x, y) => (y.at || 0) - (x.at || 0) || y.n - x.n);
  const names = (ids: string[]) => {
    const n = ids.map(i => { const p = outsiders.get(i); return p ? p.name : v.names.list([i])[0] });
    return n.length > 1 && n.every(x => x === null) ? 'two players from another club' : n.map(x => x ?? 'someone from another club').join('/');
  };
  return { games, people: [...v.everyone, ...outsiders.values()], names, links: past?.links ?? [] };
}
const kindOf = (x: PastMatch): Kind => x.a.length > 1 ? 'doubles' : 'singles';
const isIn = (x: PastMatch, id: string) => x.a.includes(id) || x.b.includes(id);
function result(names: Games['names'], x: PastMatch, id: string) {
  const w: Side = x.a.includes(id) ? 0 : 1, partner = (w ? x.b : x.a).filter(i => i !== id);
  return { won: x.winner === w, score: setsText(x.sets, w) || (x.type && x.type !== 'bye' ? OUTCOMES[x.type] : ''), who: `${partner.length ? `with ${names(partner)} ` : ''}vs ${names(w ? x.a : x.b)}` };
}

// ---------- Pairing a round ----------

export function RoundSheet({ v }: { v: TournamentView }) {
  const [seed, setSeed] = useState(0), [plan, setPlan] = useState<RoundPlan | null>(null), [sel, setSel] = useState<string | null>(null), [busy, setBusy] = useState(false), [showRatings, setShowRatings] = useState(false);
  const { bind, tip } = useHold(v), doubles = v.t.kind === 'doubles', name = (id: string) => v.names.list([id])[0];
  const { games, people } = useGames(v), now = useNow(60_000), ratings = rate(people, games, v.t.kind, now);
  // A new suggestion when someone is tapped in or out, or another one is asked for; not on every live score
  const who = v.roster.map(p => `${p.id}:${p.away}`).join(), latest = useRef(v);
  useEffect(() => { latest.current = v });
  useEffect(() => { let off = false; void propose(latest.current, seed).then(p => { if (!off) { setPlan(p); setSel(null) } }); return () => { off = true } }, [who, seed]);

  const activeCount = v.roster.filter(p => !p.away).length;
  const waiting = v.matches.filter(m => m.status !== 'done').length, round = nextRound(v.matches);
  const tapPlayer = (id: string) => {
    if (!plan) return; if (!sel) { setSel(id); return }
    if (sel === id) { setSel(null); return }
    const f = (x: string) => x === id ? sel : x === sel ? id : x; setPlan({ matches: plan.matches.map(m => ({ a: m.a.map(f), b: m.b.map(f) })), byes: plan.byes.map(f) }); setSel(null);
  };
  const create = async () => { if (!plan) return; setBusy(true); await createRound(v, plan); closeSheet(); go({ view: 'list', tid: v.t.id }) };
  const Player = (id: string) => {
    const r = showRatings ? ratings[id] : undefined;
    return (
      <button key={id} type="button" className="nm" aria-pressed={sel === id} {...bind(id, () => tapPlayer(id))}>
        {name(id)}
        {r && <span className={`num ml-1.5 text-sm font-normal ${sel === id ? 'opacity-80' : 'text-muted-foreground'}`}>{Math.round(r.rating)}</span>}
      </button>
    );
  };

  return (
    <SheetDialog title={`Round ${round}`} onClose={closeSheet}>
      <Field label={`Who’s playing (${activeCount})`} group>
        <div className="chips">{v.roster.map(p => <button key={p.id} type="button" aria-pressed={!p.away} {...bind(p.id, () => void setAway(v, p.id, !p.away))}>{name(p.id)}</button>)}</div>
      </Field>
      {!plan ? <p className="hint">Pairing players…</p> : <>
        <div className="grid min-w-0 content-start gap-[5px] text-[15px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Matches</span>
            <Switch checked={showRatings} onChange={setShowRatings} className="min-h-8 text-sm font-medium text-muted-foreground">Show ratings</Switch>
          </div>
          {sel && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">Swapping <b>{name(sel)}</b> — tap another player, or tap {name(sel)} to cancel.</p>}
          <div className="plan">
            {plan.matches.map((m, i) => <div key={i}><span className="team">{m.a.map(Player)}</span><em>vs</em><span className="team">{m.b.map(Player)}</span></div>)}
            {plan.byes.map(id => <div key={id}><span className="team">{Player(id)}</span><em /><span className="pill justify-self-start">Bye</span></div>)}
          </div>
        </div>
        <p className="hint">{plan.matches.length ? `Tap two players to swap them. Hold one to see their rating.${waiting ? ` ${plural(waiting, 'unfinished match isn’t', 'unfinished matches aren’t')} counted yet.` : ''}` : `Choose at least ${doubles ? 4 : 2} players.`}</p>
        <div className="flex gap-2.5">
          <Button size="icon" className="h-[46px] w-[46px] [&_svg]:size-5" aria-label="Previous suggestion" disabled={seed === 0 || busy} onClick={() => setSeed(s => Math.max(0, s - 1))}><Undo2 className="size-5" /></Button>
          <Button disabled={!plan.matches.length || busy} onClick={() => setSeed(s => s + 1)}>Suggest another</Button>
          <Button variant="primary" className="flex-1" disabled={!plan.matches.length || busy} onClick={() => void create()}>{busy ? 'Creating…' : 'Create round'}</Button>
        </div>
      </>}
      {tip}
    </SheetDialog>
  );
}

/** Hold a name (or hover with a mouse) to see a rating and the last two results. Letting go after a hold is not a tap. */
function useHold(v: TournamentView) {
  const [open, setOpen] = useState<{ id: string; box: DOMRect } | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined), held = useRef(false), viaPointer = useRef(false);
  const stop = useCallback(() => { clearTimeout(timer.current); setOpen(null) }, []);
  useEffect(() => {
    // A touch anywhere puts the card away; a touch on another name then starts its own
    document.addEventListener('scroll', stop, true); document.addEventListener('pointerdown', stop, true);
    return () => { clearTimeout(timer.current); document.removeEventListener('scroll', stop, true); document.removeEventListener('pointerdown', stop, true) };
  }, [stop]);
  const show = (id: string, el: Element, ms: number, hold: boolean) => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (hold) { held.current = true; try { navigator.vibrate?.(10) } catch { /* not allowed here */ } } setOpen({ id, box: el.getBoundingClientRect() }) }, ms) };
  const bind = (id: string, tap: () => void) => ({
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse') show(id, e.currentTarget, 180, false) },
    onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') stop() },
    onPointerDown: (e: PointerEvent) => { viaPointer.current = true; held.current = false; stop(); if (e.pointerType !== 'mouse') show(id, e.currentTarget, 380, true) },
    onPointerUp: () => { if (!held.current) clearTimeout(timer.current) }, onPointerCancel: () => { if (!held.current) clearTimeout(timer.current) },
    onFocus: (e: FocusEvent) => { if (viaPointer.current) { viaPointer.current = false; return } show(id, e.currentTarget, 180, false) },
    onBlur: () => { viaPointer.current = false; stop() },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: () => { viaPointer.current = false; if (held.current) { held.current = false; return } stop(); tap() },
  });
  return { bind, tip: open && <RatingTip v={v} id={open.id} box={open.box} /> };
}

function RatingTip({ v, id, box }: { v: TournamentView; id: string; box: DOMRect }) {
  const el = useRef<HTMLDivElement>(null), { games, people, names } = useGames(v), kind = v.t.kind, now = useNow(60_000), p = v.player(id);
  const r = rate(people, games, kind, now)[id], two = games.filter(x => kindOf(x) === kind && isIn(x, id)).slice(0, 2);
  useLayoutEffect(() => {
    const t = el.current; if (!t) return; const w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, box.left + box.width / 2 - w / 2))}px`; t.style.top = `${box.top - h - 10 > 8 ? box.top - h - 10 : box.bottom + 10}px`;
  });
  return (
    <div ref={el} role="status" className="tip">
      <b className="flex justify-between gap-5">{v.names.list([id])[0]} <span className="num text-[22px] leading-none">{r ? Math.round(r.rating) : ''}</span></b>
      {two.map(x => { const y = result(names, x, id); return <p key={x.id} className="mt-1">{y.won ? 'Won' : 'Lost'} <strong>{y.score}</strong> {y.who}</p> })}
      {!two.length && <p className="mt-1">No {kind} results yet{p?.level ? `, starts as ${LEVEL_NAME[p.level].toLowerCase()}` : ''}</p>}
    </div>
  );
}

// ---------- Player card ----------

export function PlayerSheet({ v, id }: { v: TournamentView; id: string | null }) {
  const p = id ? v.player(id) : undefined, { games, people, names, links } = useGames(v), now = useNow(60_000), [armed, sure] = useSure();
  const [first, setFirst] = useState(p?.first ?? ''), [last, setLast] = useState(p?.last ?? ''), [nick, setNick] = useState(p?.nick ?? ''), [level, setLevel] = useState<Level | null>(p?.level ?? null);
  const firstRef = useRef<HTMLInputElement>(null);
  if (!v.isAdmin || (id && !p)) return null; const mine = id ? games.filter(x => isIn(x, id)) : [];
  const canSave = !!(first.trim() || last.trim());
  const twin = nameTaken(v.pool, id, first, last) && canSave;
  const addAnother = () => {
    void savePlayer(v, { id: null, first, last, nick, level });
    setFirst(''); setLast(''); setNick(''); setLevel(null);
    toast('Player added.');
    firstRef.current?.focus();
  };
  const card = (kind: Kind) => {
    const r = rate(people, games, kind, now)[id!], g = mine.filter(x => kindOf(x) === kind), won = g.filter(x => result(names, x, id!).won).length;
    return <div className="grid rounded-[10px] bg-muted px-3.5 py-2.5"><span className="text-[15px] font-semibold">{kind === 'singles' ? 'Singles' : 'Doubles'}</span><b className="num text-[34px] leading-none font-extrabold">{Math.round(r.rating)}</b><small className="text-sm text-muted-foreground">{g.length ? `${won} won, ${g.length - won} lost` : 'No results yet'}</small></div>;
  };
  return (
    <SheetDialog title={id ? 'Player' : 'Add player'} onClose={closeSheet}>
      <div className="grid grid-cols-2 gap-x-[18px] gap-y-4">
        <Field label="First name"><Input ref={firstRef} maxLength={40} value={first} onChange={e => setFirst(e.target.value)} /></Field>
        <Field label="Last name"><Input maxLength={40} value={last} onChange={e => setLast(e.target.value)} /></Field>
        <Field label="Nickname" className="col-span-full"><Input maxLength={40} value={nick} onChange={e => setNick(e.target.value)} /></Field>
      </div>
      <Field label="Level" group><Segmented<Level> label="Level" columns={2} className="text-[15px]" value={level} onChange={x => setLevel(x === level ? null : x)} options={LEVELS.map(([value, label]) => ({ value, label }))} /></Field>
      {twin && <p className="hint">There is already a player called {fullName({ first: first.trim(), last: last.trim() })}.</p>}
      <div className="flex flex-wrap gap-2.5">
        <Button variant="primary" className="flex-1" disabled={!canSave} onClick={() => { closeSheet(); void savePlayer(v, { id, first, last, nick, level }) }}>Save player</Button>
        {!id && <Button disabled={!canSave} onClick={addAnother}>Save &amp; add another</Button>}
      </div>
      {id && <>
        <div className="grid grid-cols-2 gap-2.5">{card('singles')}{card('doubles')}</div>
        <Field label="History" group><ul className="hist mt-1 text-base">{mine.slice(0, 20).map(x => { const y = result(names, x, id); return <li key={x.id}><span>{y.won ? 'Won' : 'Lost'} {y.who}<small>{x.t}</small></span><b>{y.score}</b></li> })}{!mine.length && <li>No matches yet</li>}</ul></Field>
        {!p?.gone && <OtherClubs v={v} id={id} links={links} />}
        {!p?.gone && <Button variant="destructive" onClick={() => sure('remove', () => { if (removePlayer(v, id)) closeSheet() })}>{armed ? 'Tap again to remove' : 'Remove player'}</Button>}
      </>}
    </SheetDialog>
  );
}
