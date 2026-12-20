'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Field, Segmented, Select } from '@/components/ui/field';
import type { Clash } from '@/data/offline';
import type { EntryRow, MatchRow, PlayerRow } from '@/data/types';
import { fullName, toMatch, type HomeView, type TournamentView } from '@/data/view';
import { draftLeader, draftReady, isBye, isOpen, lineupError, otherOf, resultDraft, slots, type Match, type ResultDraft } from '@/domain/match';
import { setsText, type Pair, type Side } from '@/domain/scoring';
import { table, type Outcome } from '@/domain/tournament';
import { deleteMatch, LOCKED, resetMatch, saveLineup, saveResult, saveWalkover } from '@/lib/actions';
import { OUTCOMES, rowView, statusText } from '@/lib/rows';
import { asMatch, endEarly, leave, picking, reopen, scoreOf, session } from '@/lib/scoring-session';
import { closeSheet, go, openSheet, sheet, toast, useAdminOn, useSure, type Sheet } from '@/lib/ui';
import { AccountSheet, ClubSheet, JoinSheet, MembersSheet, NewClubSheet, NewTournamentSheet, PinSheet, ShareSheet } from './sheets-online';
import { PickPlayerSheet } from './sheets-links';
import { PlayerSheet, RoundSheet } from './sheets-players';
import { runSync } from './tournament';

export function SheetHost({ v, home }: { v: TournamentView | null; home: HomeView | undefined }) {
  const s = sheet.use(), admin = useAdminOn() && !!v?.isAdmin; if (!s) return null;
  const key = JSON.stringify([s.type, 'mid' in s ? s.mid : 'id' in s ? s.id : '']);
  return <Content key={key} s={s} v={v} home={home} admin={admin} />;
}

function Content({ s, v, home, admin }: { s: Sheet; v: TournamentView | null; home: HomeView | undefined; admin: boolean }) {
  switch (s.type) {
    case 'newClub': return <NewClubSheet />;
    case 'newTournament': return <NewTournamentSheet club={home?.clubs.find(c => c.club.id === s.club)?.club ?? null} />;
    case 'club': { const c = home?.clubs.find(x => x.club.id === s.id); return c ? <ClubSheet c={c} /> : null }
    case 'join': return <JoinSheet />;
    case 'account': return <AccountSheet />;
    case 'members': return <MembersSheet club={s.club} tid={s.tid} />;
  }
  if (!v) return null;
  switch (s.type) {
    case 'share': return <ShareSheet v={v} />;
    case 'pin': return <PinSheet v={v} />;
    case 'rank': return <RankSheet v={v} admin={admin} />;
    case 'round': return <RoundSheet v={v} />;
    case 'player': return <PlayerSheet v={v} id={s.id} />;
    case 'pickPlayer': return <PickPlayerSheet v={v} as={s.as} />;
    case 'clash': return <ClashSheet v={v} list={s.list} leaveAfter={s.leave} />;
    case 'menu': return <MenuSheet v={v} />;
    case 'early': return <EarlySheet v={v} />;
    case 'walkover': { const m = v.match(s.mid); return m ? <WalkoverSheet v={v} m={m} /> : null }
    case 'lineup': { const m = s.mid ? v.match(s.mid) : null; return m === undefined ? null : <LineupSheet v={v} m={m} /> }
    case 'result': { const m = v.match(s.mid); return m ? <ResultSheet v={v} m={m} admin={admin} /> : null }
  }
}

// ---------- While scoring ----------

function MenuSheet({ v }: { v: TournamentView }) {
  const s = session.use(); if (!s) return null; const N = v.names.duo(s).map(x => x.join(' / ')), full = !!document.fullscreenElement;
  const toggle = () => { closeSheet(); (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => toast('This browser doesn’t allow full screen here.')) };
  return (
    <SheetDialog title={N.join(' vs ')} onClose={closeSheet}>
      {document.fullscreenEnabled && <Button onClick={toggle}>{full ? 'Exit full screen' : 'Full screen'}</Button>}
      <Button onClick={() => openSheet({ type: 'early' })}>End match early</Button>
      <Button onClick={() => { closeSheet(); leave() }}>Back to matches</Button>
    </SheetDialog>
  );
}

function EarlySheet({ v }: { v: TournamentView }) {
  const s = session.use(), [d, setD] = useState<ResultDraft | null>(() => s && resultDraft(asMatch(s), s.fmt, 'retired'));
  if (!s || !d || scoreOf(s).over) return null; const N = v.names.duo(s).map(x => x.join(' / '));
  return (
    <SheetDialog title="End match early" onClose={closeSheet}>
      <ResultForm d={d} set={setD} names={N} types={['retired', 'walkover', 'default', 'cancelled']} tieBreakLast={s.fmt.sets > 1 && s.fmt.final === 'mtb'} />
      <Button variant="primary" disabled={!draftReady(d)} onClick={() => { closeSheet(); endEarly(d) }}>End match</Button>
    </SheetDialog>
  );
}

function WalkoverSheet({ v, m }: { v: TournamentView; m: Match }) {
  const [winner, setWinner] = useState<Side | null>(null), N = v.names.duo(m).map(x => x.join(' / '));
  const save = () => { if (winner == null) return; if (v.lockedElsewhere) { toast(LOCKED); return } closeSheet(); if (picking.get()?.id === m.id) picking.set(null); void saveWalkover(v, m, winner) };
  return (
    <SheetDialog title="Walkover" onClose={closeSheet}>
      <Field label="Winner" group><Segmented<Side> label="Winner" value={winner} onChange={setWinner} options={([0, 1] as Side[]).map(w => ({ value: w, label: N[w] }))} /></Field>
      <Button variant="primary" disabled={winner == null || m.status !== 'ready'} onClick={save}>Save walkover</Button>
    </SheetDialog>
  );
}

// ---------- Results ----------

function ScoreInput({ label, value, min = 0, max = 99, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const b = 'h-11 w-9 shrink-0 text-[22px] leading-none disabled:opacity-45';
  const step = (next: number) => { setDraft(null); onChange(clamp(next)) };
  return (
    <div className="flex items-center justify-between overflow-hidden rounded-[9px] border-[1.5px] bg-background">
      <button type="button" className={b} disabled={value <= min} onClick={() => step(value - 1)} aria-label={`${label}, one less`}>−</button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label}
        value={draft ?? String(value)}
        onFocus={e => e.currentTarget.select()}
        onBlur={() => setDraft(null)}
        onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { setDraft(''); onChange(min); return }
          const n = Number.parseInt(raw, 10);
          if (!Number.isNaN(n)) { const c = clamp(n); setDraft(String(c)); onChange(c) }
        }}
        className="num h-11 w-full min-w-0 bg-transparent text-center text-[25px] leading-none font-extrabold focus-visible:-outline-offset-2 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button type="button" className={b} disabled={value >= max} onClick={() => step(value + 1)} aria-label={`${label}, one more`}>+</button>
    </div>
  );
}

function ResultForm({ d, set, names, types, tieBreakLast }: { d: ResultDraft; set: (d: ResultDraft) => void; names: string[]; types: Exclude<Outcome, 'bye'>[]; tieBreakLast: boolean }) {
  const games = d.type !== 'walkover' && d.type !== 'cancelled', n = d.sets.length;
  const change = (i: number, w: Side, x: number) => {
    const sets = d.sets.map((y, j): Pair => j !== i ? y : w ? [y[0], x] : [x, y[1]]); set({ ...d, sets, winner: d.type === 'played' ? draftLeader(sets) : d.winner });
  };
  return (
    <>
      {types.length <= 4 ? (
        <Segmented<Exclude<Outcome, 'bye'>> label="Outcome" columns={2} value={d.type === 'bye' ? null : d.type} onChange={type => set({ ...d, type })} options={types.map(k => ({ value: k, label: OUTCOMES[k] }))} />
      ) : (
        <div role="group" aria-label="Outcome" className="grid grid-cols-6 overflow-hidden rounded-[9px] border-[1.5px]">
          {types.map((k, idx) => (
            <button
              key={k}
              type="button"
              aria-pressed={d.type === k}
              onClick={() => set({ ...d, type: k })}
              className={`min-h-11 px-2 py-1 text-center leading-[1.1] focus-visible:-outline-offset-4 aria-pressed:bg-primary aria-pressed:font-bold aria-pressed:text-primary-foreground ${idx < 3 ? `col-span-2${idx > 0 ? ' border-l-[1.5px]' : ''}` : `col-span-3 border-t-[1.5px]${idx > 3 ? ' border-l-[1.5px]' : ''}`}`}
            >
              {OUTCOMES[k]}
            </button>
          ))}
        </div>
      )}
      {games && (
        <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2.5 gap-y-2 text-[15px] leading-[1.15] sm:gap-x-3">
          <span />{names.map((x, i) => <span key={i} className="text-center font-semibold [overflow-wrap:anywhere]">{x}</span>)}
          {d.sets.map((x, i) => [
            <span key={`l${i}`}>{n > 1 && tieBreakLast && i === n - 1 ? 'Tie-break' : `Set ${i + 1}`}</span>,
            ...([0, 1] as Side[]).map(w => <ScoreInput key={`${i}-${w}`} label={`${names[w]}, set ${i + 1}`} value={x[w]} min={0} max={99} onChange={y => change(i, w, y)} />),
          ])}
        </div>
      )}
      {d.type !== 'cancelled' && <Field label="Winner" group><Segmented<Side> label="Winner" value={d.winner} onChange={winner => set({ ...d, winner })} options={([0, 1] as Side[]).map(w => ({ value: w, label: names[w] }))} /></Field>}
    </>
  );
}

function ResultSheet({ v, m, admin }: { v: TournamentView; m: Match; admin: boolean }) {
  const [d, setD] = useState(() => resultDraft(m, v.t.format)), [armed, sure] = useSure();
  const names = v.names.duo(m).map(x => x.join(' / ')), bye = isBye(m), f = m.fmt ?? v.t.format, finished = !!v.t.finished_at;
  if (!admin) return null;
  const locked = (run: () => void) => () => { if (v.lockedElsewhere) toast(LOCKED); else run() };
  const save = async () => { closeSheet(); await saveResult(v, m, d) };
  return (
    <SheetDialog title={bye ? 'Bye' : 'Match result'} onClose={closeSheet}>
      {bye ? <p className="hint">{names[0]} has a bye, which counts as a win.</p> : <>
        <ResultForm d={d} set={setD} names={names} types={['played', 'walkover', 'retired', 'default', 'cancelled']} tieBreakLast={f.sets > 1 && f.final === 'mtb'} />
        <Button variant="primary" disabled={!draftReady(d)} onClick={locked(() => void save())}>Save result</Button>
      </>}
      {!finished && <>
        {isOpen(m) && <Button onClick={locked(() => openSheet({ type: 'lineup', mid: m.id }))}>Change players</Button>}
        {m.status === 'done' && !bye && m.ev && !m.edited && <Button onClick={() => { closeSheet(); reopen(v, m) }}>Reopen and keep scoring</Button>}
        {m.status !== 'ready' && !bye
          ? <Button variant="destructive" onClick={() => sure('reset', () => { closeSheet(); void resetMatch(v, m) })}>{armed === 'reset' ? 'Tap again to erase this score' : 'Reset to not started'}</Button>
          : <Button variant="destructive" onClick={locked(() => sure('delete', () => { closeSheet(); void deleteMatch(v, m) }))}>{armed === 'delete' ? 'Tap again to delete' : 'Delete match'}</Button>}
      </>}
    </SheetDialog>
  );
}

// ---------- Line-ups ----------

function LineupSheet({ v, m }: { v: TournamentView; m: Match | null }) {
  const doubles = v.t.kind === 'doubles', [p, setP] = useState(() => m ? slots(m, doubles) : v.roster.map(x => x.id).slice(0, doubles ? 4 : 2)), [busy, setBusy] = useState(false);
  const k = p.length / 2, error = lineupError(p), list = [...v.roster];
  for (const i of p) { const x = i ? v.player(i) : undefined; if (x && !list.some(y => y.id === i)) list.push(x) }
  // Picking someone who is already in this match swaps the two
  const choose = (i: number, id: string) => setP(old => { const n = [...old], j = old.indexOf(id); if (id && j >= 0 && j !== i) n[j] = old[i]; n[i] = id; return n });
  const save = async () => { setBusy(true); const no = await saveLineup(v, m, p); setBusy(false); if (no) { toast(no); return } closeSheet(); if (!m) go({ view: 'list', tid: v.t.id }) };
  return (
    <SheetDialog title={m ? 'Change players' : 'Add one match'} onClose={closeSheet}>
      {[0, 1].map(w => (
        <Field key={w} group label={`${k > 1 ? 'Team' : 'Player'} ${w + 1}`}>
          <div className="flex gap-2.5">
            {p.slice(w * k, w * k + k).map((id, i) => (
              <Select key={i} value={id} aria-label={k > 1 ? `Team ${w + 1}, player ${i + 1}` : `Player ${w + 1}`} onChange={e => choose(w * k + i, e.target.value)}>
                <option value="">{w ? 'Bye' : 'Nobody'}</option>
                {list.map(x => <option key={x.id} value={x.id}>{v.names.list([x.id])[0]}{otherOf(v.matches, m, x.id) ? ' (swap)' : x.away ? ' (away)' : ''}</option>)}
              </Select>
            ))}
          </div>
        </Field>
      ))}
      {error && <p className="hint">{error}</p>}
      <Button variant="primary" disabled={busy || !!error} onClick={() => void save()}>{m ? 'Save players' : 'Add match'}</Button>
    </SheetDialog>
  );
}

// ---------- Wins table ----------

const signed = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
function RankSheet({ v, admin }: { v: TournamentView; admin: boolean }) {
  const rows = table(v.matches);
  return (
    <SheetDialog title="Wins" onClose={closeSheet}>
      <table className="wins">
        <thead><tr><th /><th>{(rows[0]?.p.length ?? 1) > 1 ? 'Team' : 'Player'}</th><th>Won</th><th>Lost</th><th>Sets</th><th>Games</th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.p.join('+')}>
            <td>{i + 1}</td>
            <td>{r.p.map((id, j) => <span key={id}>{j > 0 && ' / '}{admin ? <button type="button" className="link" onClick={() => openSheet({ type: 'player', id })}>{v.names.list([id])[0]}</button> : v.names.list([id])[0]}</span>)}</td>
            <td>{r.w}</td><td>{r.l}</td><td>{signed(r.s)}</td><td>{signed(r.g)}</td>
          </tr>
        ))}</tbody>
      </table>
    </SheetDialog>
  );
}

// ---------- Offline mode: changed in both places ----------

function ClashSheet({ v, list, leaveAfter }: { v: TournamentView; list: Clash[]; leaveAfter: boolean }) {
  const [choice, setChoice] = useState<Record<string, 'here' | 'server'>>({});
  const what = ({ path, here, server }: Clash): string => {
    const d = here ?? server; if (path.startsWith('tournaments/')) return 'Tournament setup'; if (!d) return 'Removed item';
    if (path.startsWith('players/')) { const p = d as PlayerRow; return `Player: ${[p.first_name, p.last_name].filter(Boolean).join(' ')}` }
    if (path.startsWith('tournament_players/')) return `Taking part: ${fullName(v.player((d as EntryRow).player_id))}`;
    const m = toMatch(d as MatchRow); return v.names.list(m.a).join(' / ') + (isBye(m) ? '' : ` vs ${v.names.list(m.b).join(' / ')}`);
  };
  const brief = (path: string, d: Clash['here']): string => {
    if (!d) return 'Deleted'; if (path.startsWith('tournament_players/')) return (d as EntryRow).away ? 'Away' : 'In'; if (!path.startsWith('matches/')) return 'Changed';
    const m = toMatch(d as MatchRow), sets = m.status === 'ongoing' ? rowView(m, v.names, v.t.format).sets : setsText(m.sets, 0); return statusText(m) + (sets ? ` ${sets}` : '');
  };
  return (
    <SheetDialog title="Changed in both places" onClose={closeSheet}>
      <p className="hint">These changed on this device and on the server. Choose which to keep.</p>
      {list.map(c => (
        <div key={c.path} className="grid gap-1.5"><b>{what(c)}</b>
          <Segmented<'here' | 'server'> label={what(c)} className="text-[15px]" value={choice[c.path] ?? null} onChange={x => setChoice({ ...choice, [c.path]: x })} options={[{ value: 'here', label: <>This device<br />{brief(c.path, c.here)}</> }, { value: 'server', label: <>Server<br />{brief(c.path, c.server)}</> }]} />
        </div>
      ))}
      <Button variant="primary" disabled={!list.every(c => choice[c.path])} onClick={() => { closeSheet(); void runSync(v.t.id, choice, leaveAfter) }}>Finish sync</Button>
    </SheetDialog>
  );
}
