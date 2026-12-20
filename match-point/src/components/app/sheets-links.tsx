'use client';
// One person in several clubs: bringing someone in from another club, and the part of the player card about it.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { explain } from '@/data/errors';
import { listAddable, playerCode, unlink, type Addable, type Source } from '@/data/links';
import { fullName, type Past, type TournamentView } from '@/data/view';
import { bringPlayer } from '@/lib/actions';
import { closeSheet, openSheet, toast, useSure } from '@/lib/ui';

/** Picks someone from the organizer's other clubs, or by the code another organizer gave them. */
export function PickPlayerSheet({ v, as }: { v: TournamentView; as: string | null }) {
  const { club_id, owner_id } = v.t, me = as ? v.player(as) : undefined;
  const [list, setList] = useState<Addable[] | null>(null), [error, setError] = useState(''), [find, setFind] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null), [same, setSame] = useState<{ id: string; name: string; from: Source } | null>(null);
  const load = useCallback(() => listAddable({ club_id, owner_id }).then(x => { setList(x); setError('') }, e => setError(explain(e))), [club_id, owner_id]);
  useEffect(() => { void load() }, [load]);
  if (!v.isAdmin || (as && !me)) return null;

  const take = async (key: string, from: Source, to: string | null = as, isNew = false) => {
    setBusy(key);
    try {
      const twin = await bringPlayer(v, from, { as: to, isNew, enter: !as });
      if (twin) setSame({ ...twin, from });
      else if (as) { toast('Linked. Results from both count now.'); openSheet({ type: 'player', id: as }); return }
      else { toast(to ? 'Linked. Results from both count now.' : 'Player added.'); setSame(null); setCode(''); await load() }
    } catch (e) { toast(explain(e)) }
    setBusy(null);
  };
  const byCode = (e: FormEvent) => { e.preventDefault(); void take('code', { code }) };

  if (same) return (
    <SheetDialog title="Same person?" onClose={closeSheet}>
      <p>There is already a player called <b>{same.name}</b> here. If that’s the same person, link the two, and results from both clubs count for them.</p>
      <Button variant="primary" disabled={!!busy} onClick={() => void take('same', same.from, same.id)}>Yes, link them</Button>
      <Button disabled={!!busy} onClick={() => void take('new', same.from, null, true)}>No, add someone else with that name</Button>
    </SheetDialog>
  );

  const q = find.trim().toLowerCase(), name = fullName(me).toLowerCase(), hit = (p: Addable) => Number(!!me && fullName(p).toLowerCase() === name);
  const shown = (list ?? []).filter(p => !q || `${fullName(p)} ${p.nick} ${p.clubs.join(' ')}`.toLowerCase().includes(q)).sort((a, b) => hit(b) - hit(a)); // the likely one first
  return (
    <SheetDialog title={me ? `Link ${fullName(me)}` : club_id ? 'Add from another club' : 'Add from a club'} onClose={closeSheet}>
      <p className="hint">{me ? 'Choose the same person in another club. Results from both clubs then count in their ratings.' : 'They keep their results: what they played in the other club counts in their ratings here.'}</p>
      {error ? <p role="alert" className="text-destructive">{error}</p> : !list ? <p className="hint">Loading…</p> : (
        <div>
          {list.length >= 9 && <Input type="search" placeholder="Search players" aria-label="Search players" className="mb-1.5" value={find} onChange={e => setFind(e.target.value)} />}
          {shown.map(p => (
            <div key={p.id} className="flex min-h-[54px] items-center gap-2.5 border-t py-1">
              <span className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere]">{fullName(p)}{p.nick && <small className="ml-1.5 text-sm text-muted-foreground">{p.nick}</small>}<small className="block text-sm text-muted-foreground">{p.clubs.join(', ') || 'Without a club'}</small></span>
              <Button disabled={!!busy} aria-label={`${me ? 'Link' : 'Add'} ${fullName(p)}`} onClick={() => void take(p.id, { player: p.id })}>{busy === p.id ? (me ? 'Linking…' : 'Adding…') : me ? 'Link' : 'Add'}</Button>
            </div>
          ))}
          {!shown.length && <p className="hint border-t py-3">{q ? 'No one by that name.' : 'No one else in the clubs you run.'}</p>}
        </div>
      )}
      <form onSubmit={byCode} className="grid gap-3.5 border-t pt-3.5">
        <Field label="Player code"><Input value={code} onChange={e => setCode(e.target.value)} maxLength={20} placeholder="k3f9-7xq2" className="num text-xl font-bold tracking-wider" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></Field>
        <p className="hint">For a club you don’t run. Its organizer finds the code on the player’s card.</p>
        <Button type="submit" disabled={!!busy || !code.trim()}>{busy === 'code' ? 'Checking…' : me ? 'Link with the code' : 'Add with the code'}</Button>
      </form>
    </SheetDialog>
  );
}

const listed = (x: string[]) => x.length > 1 ? `${x.slice(0, -1).join(', ')} and ${x.at(-1)}` : x[0];

/** Which other clubs count in this player's ratings, and how to change that. */
export function OtherClubs({ v, id, links }: { v: TournamentView; id: string; links: Past['links'] }) {
  const [code, setCode] = useState<string | null>(null), [busy, setBusy] = useState(false), [armed, sure] = useSure();
  const mine = links.filter(l => l.player === id), unnamed = mine.filter(l => !l.club && !l.own).length;
  const where = [...mine.flatMap(l => l.club ?? (l.own ? 'your tournaments without a club' : [])), ...(unnamed ? [unnamed > 1 ? `${unnamed} other clubs` : 'another club'] : [])];
  const run = async (job: () => Promise<void>) => { setBusy(true); try { await job() } catch (e) { toast(explain(e)) } setBusy(false) };
  const copy = async () => { try { await navigator.clipboard.writeText(code!); toast('Code copied.') } catch { toast('Couldn’t copy the code.') } };
  return (
    <Field label="Other clubs" group>
      <p className="hint">{where.length ? `Results from ${listed(where)} count in these ratings too.` : 'Does this player play in another club too? Link the two, and results from both count in these ratings.'}</p>
      {v.offline ? <p className="hint">Turn Offline mode off to change this.</p> : (
        <div className="mt-1 flex flex-wrap gap-2.5">
          <Button disabled={busy} onClick={() => openSheet({ type: 'pickPlayer', as: id })}>Link to another club</Button>
          {!code && <Button disabled={busy} onClick={() => void run(async () => { const c = await playerCode(v.t, id); setCode(`${c.slice(0, 4)}-${c.slice(4)}`) })}>Get a player code</Button>}
          {where.length > 0 && <Button variant="destructive" disabled={busy} onClick={() => sure('unlink', () => void run(async () => { await unlink(v.t, id); toast('Unlinked. Only results from here count now.') }))}>{armed ? 'Tap again to unlink' : 'Unlink'}</Button>}
        </div>
      )}
      {code && <>
        <div className="mt-1 flex items-center justify-between gap-2.5 rounded-[10px] bg-muted px-3.5 py-2">
          <b className="num text-xl tracking-wider select-all">{code}</b>
          <Button className="min-h-10 px-3 py-1" onClick={() => void copy()}>Copy code</Button>
        </div>
        <p className="hint">Give this to the other club’s organizer. They type it in Setup, under Add from another club. It works for 7 days.</p>
      </>}
    </Field>
  );
}
