'use client';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Stepper } from '@/components/ui/field';
import { Switch } from '@/components/ui/switch';
import { explain } from '@/data/errors';
import { discardOffline, goOffline, releaseCheckout } from '@/data/offline';
import { fullName, type Player, type TournamentView } from '@/data/view';
import type { Kind } from '@/domain/matchmaking';
import { PRESETS, type Format } from '@/domain/scoring';
import { createRoundRobin, deleteTournament, enterPlayers, leaveTournament, LOCKED, patchTournament, setAway } from '@/lib/actions';
import { go, openSheet, setAdminOn, toast, useSure } from '@/lib/ui';
import { Pill } from './bits';
import { plural, runSync } from './tournament';

export const LEVELS = [['newbie', 'Newbie'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']] as const;
export const LEVEL_NAME: Record<string, string> = Object.fromEntries(LEVELS);
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-[22px]"><h2 className="mb-1 min-h-8 text-lg">{title}</h2>{children}</section>;

export function SetupPage({ v, adminOn }: { v: TournamentView; adminOn: boolean }) {
  const { t } = v, finished = !!t.finished_at, [armed, sure] = useSure();
  const toggleAdmin = (on: boolean) => {
    if (!on) { setAdminOn(false); return }
    if (armed !== 'unlock') toast('Tap again to turn admin controls back on.');
    sure('unlock', () => setAdminOn(true));
  };
  return (
    <main className="wrap">
      <header className="flex min-h-12 items-center gap-1.5">
        <Button variant="ghost" size="icon" className="-ml-2.5" aria-label="Back to matches" onClick={() => go({ view: 'list', tid: t.id })}><ChevronLeft /></Button>
        <h1 className="flex-1 text-xl">Setup</h1>
      </header>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-6 gap-y-1">
        <Switch checked={adminOn} onChange={toggleAdmin}>Admin (this device)</Switch>
        {adminOn && <Switch checked={t.is_public} onChange={on => void patchTournament(v, { is_public: on })}>Public link</Switch>}
      </div>
      {!adminOn && <p className="hint mt-0.5">{armed === 'unlock' ? 'Tap again to turn admin controls back on.' : 'This device can score matches, but can’t change setup or results.'}</p>}
      {adminOn && <>
        {v.isOwner && !finished && <OfflineMode v={v} />}
        {v.lockedElsewhere && !v.isOwner && <p className="hint mt-2">{LOCKED}</p>}
        <Section title="Scorers">
          <p className="hint mb-2.5">{t.has_scorer_pin ? 'Anyone with the PIN can score matches here, without an account.' : 'Set a PIN so people can score from their own phone, without an account.'}</p>
          <div className="flex flex-wrap gap-2.5">
            {!finished && <Button disabled={!!v.offline} onClick={() => openSheet({ type: 'pin' })}>{t.has_scorer_pin ? 'Change PIN' : 'Set a PIN'}</Button>}
            {t.has_scorer_pin && !finished && <Button onClick={() => openSheet({ type: 'share' })}>Show QR code</Button>}
            {v.isOwner && <Button disabled={!!v.offline} onClick={() => openSheet({ type: 'members', club: t.club_id, tid: t.club_id ? null : t.id })}>Members</Button>}
          </div>
        </Section>
        <Section title="Tournament">
          <div className="grid grid-cols-1 gap-x-[18px] gap-y-4 min-[440px]:grid-cols-2">
            <NameField key={t.id} name={t.name} save={name => void patchTournament(v, { name })} />
            <Field label="Type" group><Segmented<Kind> label="Type" disabled={v.matches.length > 0 || finished} value={t.kind} onChange={kind => void patchTournament(v, { kind })} options={[{ value: 'singles', label: 'Singles' }, { value: 'doubles', label: 'Doubles' }]} /></Field>
          </div>
          {v.matches.length > 0 && !finished && <p className="hint mt-2">Delete matches first to switch between singles and doubles.</p>}
        </Section>
        <FormatSection f={t.format} save={format => void patchTournament(v, { format })} />
        <Players v={v} />
        {!finished && <Matches v={v} />}
        <Ending v={v} />
      </>}
    </main>
  );
}

function OfflineMode({ v }: { v: TournamentView }) {
  const [busy, setBusy] = useState(false), [armed, sure] = useSure(), id = v.t.id, on = !!v.offline;
  const toggle = async () => {
    setBusy(true);
    if (on) await runSync(id, {}, true);
    else try { await goOffline(id); toast('Offline mode is on. The whole tournament is saved on this device.') } catch (e) { toast(explain(e)) }
    setBusy(false);
  };
  if (v.lockedElsewhere) return (
    <div className="mt-2">
      <p className="hint">Another device has this tournament in Offline mode. Turn it off there, so its changes are sent. If that device is lost, you can unlock the tournament here.</p>
      <Button variant="destructive" className="mt-2.5" onClick={() => sure('release', () => void releaseCheckout(id).catch(e => toast(explain(e))))}>{armed === 'release' ? 'Tap again: unsent changes there may clash' : 'Unlock here'}</Button>
    </div>
  );
  return (
    <div className="mt-1">
      <Switch checked={on} disabled={busy} onChange={() => void toggle()}>{busy ? (on ? 'Syncing…' : 'Copying…') : 'Offline mode'}</Switch>
      <p className="hint mt-0.5">{v.offline?.gone ? 'This tournament was deleted on the server. Discard to remove it from this device.' : on ? 'Everything is saved on this device only. Use Sync on the tournament page when you have a connection. Turning this off syncs first.' : 'Offline mode keeps the whole tournament on this device until you sync. Other devices can’t change rounds meanwhile. Turn it on while you’re connected.'}</p>
      {v.offline && (v.offline.unsynced > 0 || v.offline.gone) && <Button variant="destructive" className="mt-2.5" onClick={() => sure('discard', () => void discardOffline(id).then(() => toast('Offline changes discarded.')))}>{armed === 'discard' ? 'Tap again to erase the changes on this device' : 'Discard offline changes'}</Button>}
    </div>
  );
}

function NameField({ name, save }: { name: string; save: (name: string) => void }) {
  const [text, setText] = useState(name), [synced, setSynced] = useState(name), [lastSaved, setLastSaved] = useState(name);
  if (name !== synced) {
    setSynced(name);
    if (name !== lastSaved) { setLastSaved(name); setText(name) }
  }
  const saveRef = useRef(save), savedRef = useRef(name), textRef = useRef(text), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { saveRef.current = save });
  useEffect(() => { savedRef.current = lastSaved }, [lastSaved]);
  useEffect(() => { textRef.current = text }, [text]);

  useEffect(() => {
    clearTimeout(timer.current);
    const trimmed = text.trim();
    if (!trimmed || trimmed === lastSaved) return;
    timer.current = setTimeout(() => {
      if (trimmed !== savedRef.current) {
        savedRef.current = trimmed;
        setLastSaved(trimmed);
        saveRef.current(trimmed);
      }
    }, 500);
    return () => clearTimeout(timer.current);
  }, [text, lastSaved]);

  useEffect(() => () => {
    clearTimeout(timer.current);
    const trimmed = textRef.current.trim();
    if (trimmed && trimmed !== savedRef.current) {
      savedRef.current = trimmed;
      saveRef.current(trimmed);
    }
  }, []);

  const commit = () => {
    clearTimeout(timer.current);
    const n = text.trim() || 'Tournament';
    setText(n);
    if (n !== savedRef.current) {
      savedRef.current = n;
      setLastSaved(n);
      save(n);
    }
  };

  return (
    <Field label="Name" className="col-span-full">
      <Input
        maxLength={60}
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.blur() } }}
      />
    </Field>
  );
}

const same = (a: Format, b: Format) => (Object.keys(b) as (keyof Format)[]).every(k => a[k] === b[k]);
function FormatSection({ f, save }: { f: Format; save: (f: Format) => void }) {
  const set = (p: Partial<Format>) => save({ ...f, ...p }), tb = f.tb === 'all' || f.tb === 'last', g = f.games;
  const num = (label: string, k: 'games' | 'tbTo' | 'mtbTo', min: number, max: number) => <Field label={label} group><Stepper label={label} value={f[k]} min={min} max={max} onChange={n => set({ [k]: n })} /></Field>;
  return (
    <Section title="Format">
      <div className="grid grid-cols-1 gap-x-[18px] gap-y-4 min-[440px]:grid-cols-2">
        <Field label="Preset" group className="col-span-full"><Segmented label="Preset" columns={2} value={Object.keys(PRESETS).find(k => same(f, PRESETS[k])) ?? null} onChange={k => save({ ...PRESETS[k] })} options={Object.keys(PRESETS).map(k => ({ value: k, label: k }))} /></Field>
        <Field label="Best of (sets)" group><Segmented label="Best of (sets)" value={f.sets} onChange={sets => set({ sets })} options={[1, 3, 5].map(n => ({ value: n, label: n }))} /></Field>
        {num('Games per set', 'games', 2, 10)}
        <Field label="Sudden death" group><Switch label="Sudden death" checked={f.deuce > 0} onChange={on => set({ deuce: on ? 2 : 0 })} /></Field>
        {f.deuce ? <Field label="On deuce" group><Segmented label="On deuce" value={f.deuce} onChange={deuce => set({ deuce })} options={[{ value: 1, label: '1st' }, { value: 2, label: '2nd' }]} /></Field> : <div className="hidden min-[440px]:block" />}
        <Field label="Tie-break" group><Switch label="Tie-break" checked={tb} onChange={on => set({ tb: on ? 'all' : 'adv' })} /></Field>
        {tb ? <>
          <Field label="Starts at" group><Segmented<Format['tb']> label="Starts at" value={f.tb} onChange={x => set({ tb: x })} options={[{ value: 'last', label: `${g - 1}–${g - 1}` }, { value: 'all', label: `${g}–${g}` }]} /></Field>
          {num('Tie-break points', 'tbTo', 3, 15)}
          <Field label="Win by 2" group><Switch label="Win by 2" checked={f.win2} onChange={win2 => set({ win2 })} /></Field>
        </> : <Field label="Win the set by" group><Segmented<Format['tb']> label="Win the set by" value={f.tb} onChange={x => set({ tb: x })} options={[{ value: 'adv', label: '2 games' }, { value: 'sudden', label: '1 game' }]} /></Field>}
        {f.sets > 1 && <>
          <Field label="Deciding set" group><Segmented<Format['final']> label="Deciding set" value={f.final} onChange={x => set({ final: x })} options={[{ value: 'full', label: 'Full' }, { value: 'mtb', label: 'Tie-break' }]} /></Field>
          {f.final === 'mtb' ? num('Deciding points', 'mtbTo', 5, 21) : <div className="hidden min-[440px]:block" />}
        </>}
      </div>
      <p className="hint mt-2.5">Changes apply to matches that haven’t started.</p>
    </Section>
  );
}

type Presence = 'in' | 'away' | 'out';
function Players({ v }: { v: TournamentView }) {
  const [find, setFind] = useState(''), q = find.trim().toLowerCase(), finished = !!v.t.finished_at;
  const rank = (p: Player) => !p.entered ? 2 : p.away ? 1 : 0;
  const list = v.pool.filter(p => !q || `${fullName(p)} ${p.nick}`.toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b) || fullName(a).localeCompare(fullName(b))), out = v.pool.filter(p => !p.entered);
  const change = (p: Player, to: Presence) => { if (to === 'out') leaveTournament(v, p.id); else if (p.entered) void setAway(v, p.id, to === 'away'); else if (to === 'in') void enterPlayers(v, [p.id]); else void setAway(v, p.id, true) };
  return (
    <Section title="Players">
      <p className="hint mb-2">{plural(v.roster.length, 'player', 'players')} in this tournament{v.t.club_id ? '. Everyone in the club is listed here.' : '.'}</p>
      {v.pool.length >= 9 && <Input type="search" placeholder="Search players" aria-label="Search players" className="mb-1.5" value={find} onChange={e => setFind(e.target.value)} />}
      {list.map(p => (
        <div key={p.id} className="flex min-h-[54px] items-center gap-2.5 border-t py-1">
          <button type="button" className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 text-left leading-tight" onClick={() => openSheet({ type: 'player', id: p.id })}>
            <span className="[overflow-wrap:anywhere]">{fullName(p)}{p.nick && <small className="ml-1.5 text-sm text-muted-foreground">{p.nick}</small>}</span><Pill>{LEVEL_NAME[p.level ?? ''] ?? 'No level'}</Pill>
          </button>
          {!finished && <Segmented<Presence> label={`${fullName(p)} in this tournament`} className="w-[174px] shrink-0 text-sm" value={!p.entered ? 'out' : p.away ? 'away' : 'in'} onChange={to => change(p, to)} options={[{ value: 'in', label: 'In' }, { value: 'away', label: 'Away' }, { value: 'out', label: 'Out' }]} />}
        </div>
      ))}
      {!list.length && q && <p className="hint border-t py-3">No one by that name.</p>}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        {!finished && <Button onClick={() => openSheet({ type: 'player', id: null })}>Add player</Button>}
        {!finished && <Button disabled={!!v.offline} onClick={() => openSheet({ type: 'pickPlayer', as: null })}>{v.t.club_id ? 'Add from another club' : 'Add from a club'}</Button>}
        {!finished && out.length > 1 && <Button onClick={() => void enterPlayers(v, out.map(p => p.id))}>Enter all {v.pool.length}</Button>}
      </div>
    </Section>
  );
}

function Matches({ v }: { v: TournamentView }) {
  const [armed, sure] = useSure(), doubles = v.t.kind === 'doubles', n = v.matches.length, begun = v.matches.filter(m => m.type !== 'bye' && m.status !== 'ready').length;
  const make = () => {
    if (v.lockedElsewhere) return toast(LOCKED); if (v.matches.some(m => m.status === 'ongoing')) return toast('Finish or reset the ongoing matches first.');
    const run = () => { void createRoundRobin(v); go({ view: 'list', tid: v.t.id }) }; if (n) sure('rr', run); else run();
  };
  return (
    <Section title="Matches">
      <p className="hint mb-2.5">{doubles ? 'Use Pair round on the tournament page. It picks partners and opponents from levels and results.' : `Use Pair round on the tournament page to go one round at a time, or create every match at once.${n ? ' Creating the round robin replaces every match and result.' : ''}`}</p>
      <div className="flex flex-wrap gap-2.5">
        {!doubles && <Button variant={armed ? 'destructive' : 'default'} disabled={v.roster.filter(p => !p.away).length < 2} onClick={make}>{armed ? (begun ? `Tap again to erase ${begun} started or finished` : 'Tap again to replace all matches') : n ? 'Create round robin again' : 'Create round robin'}</Button>}
        <Button disabled={v.roster.length < (doubles ? 4 : 2)} onClick={() => v.lockedElsewhere ? toast(LOCKED) : openSheet({ type: 'lineup', mid: null })}>Add one match</Button>
      </div>
    </Section>
  );
}

function Ending({ v }: { v: TournamentView }) {
  const [armed, sure] = useSure(), finished = !!v.t.finished_at;
  if (!finished && !v.isOwner) return null;
  return (
    <Section title="When it’s over">
      {finished && <p className={v.isOwner ? 'hint mb-2.5' : 'hint'}>This tournament is finished. Its results count in each player’s rating. Results can still be corrected.</p>}
      {v.isOwner && <>
        <div className="flex flex-wrap gap-2.5">
          <Button variant="destructive" disabled={!!v.offline} onClick={() => sure('delete', () => { void deleteTournament(v.t.id); go({ view: 'home' }) })}>{armed === 'delete' ? 'Tap again to delete everything in it' : 'Delete tournament'}</Button>
        </div>
        {v.offline && <p className="hint mt-2">Turn Offline mode off to delete this tournament.</p>}
      </>}
    </Section>
  );
}
