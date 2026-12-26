'use client';
// Clubs, accounts, members and QR codes.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { SheetDialog } from '@/components/ui/dialog';
import { Field, Input, Segmented, Select } from '@/components/ui/field';
import { addMember, listMembers, openShared, removeMember, setRole, type Member, type MemberScope } from '@/data/account';
import { auth, signOut } from '@/data/auth';
import { db } from '@/data/db';
import { explain } from '@/data/errors';
import { emailSchema } from '@/data/schemas';
import type { ClubRow, Role } from '@/data/types';
import type { HomeClub, TournamentView } from '@/data/view';
import type { Kind } from '@/domain/matchmaking';
import { createClub, createTournament, deleteClub, patchTournament, renameClub } from '@/lib/actions';
import { closeSheet, go, openSheet, toast, useAdminOn, useSure } from '@/lib/ui';
import { LinkForm } from './home';

// ---------- New club, new tournament ----------

export function NewClubSheet() {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); closeSheet(); void createClub(name) };
  return (
    <SheetDialog title="New club" onClose={closeSheet}>
      <form onSubmit={submit} className="grid gap-3.5">
        <Field label="Name"><Input autoFocus maxLength={60} value={name} onChange={e => setName(e.target.value)} /></Field>
        <p className="hint">Tournaments in a club share its players, and finished results count in their ratings.</p>
        <Button type="submit" variant="primary" disabled={!name.trim()}>Create club</Button>
      </form>
    </SheetDialog>
  );
}

export function NewTournamentSheet({ club }: { club: ClubRow | null }) {
  const [name, setName] = useState(''), [kind, setKind] = useState<Kind>('singles');
  const submit = async (e: FormEvent) => { e.preventDefault(); const tid = await createTournament(name, kind, club?.id ?? null); closeSheet(); if (tid) go({ view: 'setup', tid }) };
  return (
    <SheetDialog title="New tournament" onClose={closeSheet}>
      <form onSubmit={submit} className="grid gap-3.5">
        <Field label="Name"><Input autoFocus maxLength={60} value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Type" group><Segmented<Kind> label="Type" value={kind} onChange={setKind} options={[{ value: 'singles', label: 'Singles' }, { value: 'doubles', label: 'Doubles' }]} /></Field>
        <p className="hint">{club ? `In ${club.name}.` : 'On its own, without a club. Its players are yours alone.'}</p>
        <Button type="submit" variant="primary" disabled={!name.trim()}>Create tournament</Button>
      </form>
    </SheetDialog>
  );
}

export function ClubSheet({ c }: { c: HomeClub }) {
  const [name, setName] = useState(c.club.name), [armed, sure] = useSure(), owner = c.role === 'super_admin', n = c.tournaments.length;
  return (
    <SheetDialog title={c.club.name} onClose={closeSheet}>
      <Field label="Name"><Input maxLength={60} value={name} onChange={e => setName(e.target.value)} /></Field>
      <Button variant="primary" disabled={!name.trim() || name.trim() === c.club.name} onClick={() => { closeSheet(); void renameClub(c.club.id, name) }}>Save name</Button>
      {owner && <Button onClick={() => openSheet({ type: 'members', club: c.club.id, tid: null })}>Members</Button>}
      {owner && <Button variant="destructive" disabled={n > 0} onClick={() => sure('delete', () => { closeSheet(); void deleteClub(c.club.id) })}>{armed ? 'Tap again to delete the club and its players' : 'Delete club'}</Button>}
      {owner && n > 0 && <p className="hint">Delete its tournaments first.</p>}
    </SheetDialog>
  );
}

// ---------- Account, opening a link ----------

export const LinkSheet = () => <SheetDialog title="Open a tournament" onClose={closeSheet}><LinkForm onOpen={async slug => { const tid = await openShared(slug); closeSheet(); go({ view: 'list', tid }) }} /></SheetDialog>;

export function AccountSheet() {
  const me = auth.use().me, [armed, sure] = useSure(), [busy, setBusy] = useState(false); if (!me) return null;
  const out = async () => {
    if (await db.offline_copies.count()) { toast('A tournament is in Offline mode here. Turn that off first, so its changes are sent.'); return }
    const n = await db.outbox.count();
    const go_ = async () => { setBusy(true); await signOut(); closeSheet(); go({ view: 'home' }) };
    if (n) sure('lose', () => void go_()); else await go_();
  };
  return (
    <SheetDialog title="Your account" onClose={closeSheet}>
      <p className="[overflow-wrap:anywhere]">{me.anonymous ? 'You’re scoring without an account.' : <>Signed in as <b>{me.email ?? 'an organizer'}</b></>}</p>
      {me.anonymous && <a href="/login" className="inline-flex min-h-[46px] items-center justify-center rounded-[9px] bg-primary px-4 font-bold text-primary-foreground">Sign in as an organizer</a>}
      <Button variant={armed ? 'destructive' : 'default'} disabled={busy} onClick={() => void out()}>{armed ? 'Some changes aren’t sent yet. Tap again to lose them' : me.anonymous ? 'Leave on this device' : 'Sign out'}</Button>
    </SheetDialog>
  );
}

// ---------- QR code ----------

/** One link for everyone: it shows the scores, and whoever opens it can score. */
export function ShareSheet({ v }: { v: TournamentView }) {
  const { t } = v, admin = useAdminOn() && v.isAdmin, url = `${location.origin}/t/${t.slug}`, scoring = v.canScore;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied.') } catch { toast('Couldn’t copy. Hold the link to copy it.') } };
  return (
    <SheetDialog title="Share" onClose={closeSheet}>
      {!t.is_public ? <>
        <p className="hint">The public link is off, so only members can see the scores and score matches.</p>
        {admin && <Button variant="primary" onClick={() => void patchTournament(v, { is_public: true })}>Turn on the public link</Button>}
      </> : <>
        <div className="print-area grid justify-items-center gap-3 text-center">
          <b className="text-lg">{t.name}</b>
          <QRCodeSVG value={url} size={240} marginSize={3} level="M" bgColor="#ffffff" fgColor="#0b0f14" className="rounded-lg" title={url} />
          <p>{scoring ? 'Scan to follow the scores live, or to score a match. No account needed.' : 'Scan to see the scores.'}</p>
          <p className="text-sm break-all select-all">{url}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {canShare && <Button variant="primary" className="flex-1" onClick={() => void navigator.share({ title: t.name, url }).catch(() => undefined)}>Share</Button>}
          <Button className="flex-1" onClick={() => void copy()}>Copy link</Button>
          <Button className="flex-1" onClick={() => print()}>Print</Button>
        </div>
      </>}
    </SheetDialog>
  );
}

// ---------- Members ----------

const ROLE: Record<Role, string> = { super_admin: 'Owner', admin: 'Admin', scorer: 'Scorer' };
export function MembersSheet({ club, tid }: MemberScope) {
  const me = auth.use().me, [list, setList] = useState<Member[] | null>(null), [error, setError] = useState(''), [email, setEmail] = useState(''), [role, setNewRole] = useState<Role>('admin'), [busy, setBusy] = useState(false), [armed, sure] = useSure();
  const load = useCallback(() => listMembers({ club, tid }).then(x => { setList(x); setError('') }, e => setError(explain(e))), [club, tid]);
  useEffect(() => { void load() }, [load]);
  const run = async (job: Promise<unknown>) => { setBusy(true); try { await job; await load() } catch (e) { toast(explain(e)) } setBusy(false) };
  const add = async (e: FormEvent) => { e.preventDefault(); await run(addMember({ club, tid }, email.trim(), role).then(() => setEmail(''))) };
  return (
    <SheetDialog title="Members" onClose={closeSheet}>
      <p className="hint">Admins run {club ? 'the club’s tournaments' : 'this tournament'}. Scorers can score matches, also when the public link is off. Owners can also manage members and use Offline mode.</p>
      {error ? <p role="alert" className="text-destructive">{error}</p> : !list ? <p className="hint">Loading…</p> : (
        <div>
          {list.map(m => (
            <div key={m.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-t py-2">
              <span className="text-[15px] leading-tight [overflow-wrap:anywhere]">{m.email ?? 'No email'}{m.user_id === me?.id && <small className="block text-muted-foreground">You</small>}</span>
              {m.user_id === me?.id ? <span className="pill">{ROLE[m.role]}</span> : (
                <span className="flex items-center gap-2">
                  <Select value={m.role} disabled={busy} aria-label={`Role of ${m.email ?? 'member'}`} className="w-auto" onChange={e => void run(setRole({ club, tid }, m.user_id, e.target.value as Role))}>{(Object.keys(ROLE) as Role[]).map(r => <option key={r} value={r}>{ROLE[r]}</option>)}</Select>
                  <Button variant="destructive" className="px-3 text-[15px]" disabled={busy} onClick={() => sure(m.user_id, () => void run(removeMember({ club, tid }, m.user_id)))}>{armed === m.user_id ? 'Sure?' : 'Remove'}</Button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <form onSubmit={add} className="grid gap-3.5 border-t pt-3.5">
        <Field label="Add someone by email"><Input type="email" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></Field>
        <Segmented<Role> label="Role" value={role} onChange={setNewRole} options={[{ value: 'admin', label: 'Admin' }, { value: 'scorer', label: 'Scorer' }, { value: 'super_admin', label: 'Owner' }]} />
        <Button type="submit" variant="primary" disabled={busy || !emailSchema.safeParse(email.trim()).success}>Add member</Button>
        <p className="hint">They need to have signed in here once.</p>
      </form>
    </SheetDialog>
  );
}
