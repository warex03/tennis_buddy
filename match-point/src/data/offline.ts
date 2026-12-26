// Offline mode: the owner checks a whole tournament out to this device, works without a connection,
// and syncs by hand. The server blocks round, line-up and walkover changes from everyone else meanwhile.
import { db, serverTables, type OfflineCopy } from './db';
import { auth } from './auth';
import { deviceHash, deviceId } from './device';
import { Refused, Unreachable, ask } from './errors';
import { applyOp, at, tournamentOf } from './ops';
import { flushed, who } from './outbox';
import { readTournament } from './schemas';
import { fetchDocs, refreshHistory, refreshTournament } from './snapshot';
import { putTournament, readDocs, writeDiff } from './store';
import { patience, sb } from './supabase';
import { canon, plan, type Choice, type Doc, type DocMap } from './sync';
import type { EntryRow, MatchRow, PlayerRow, TournamentRow } from './types';

const checkout = async (tid: string, on: boolean): Promise<TournamentRow> =>
  readTournament(await ask<Record<string, unknown>>(sb().rpc('set_offline_checkout', { p_tournament: tid, p_device: deviceId(), p_checkout: on }).abortSignal(patience())));

const busy = new Set<string>();

/** Locks the tournament on the server and copies all of it here. Needs a connection. */
export async function goOffline(tid: string): Promise<void> {
  if (busy.has(tid)) return; busy.add(tid);
  try {
    if (!await flushed(tid)) throw new Unreachable();
    await checkout(tid, true);
    try {
      const docs = await fetchDocs(tid); await refreshHistory(tid, true);
      await db.transaction('rw', db.offline_copies, db.outbox, async () => {
        const mine = { ...docs }; // anything tapped while the copy was on its way belongs in it too
        for (const i of await db.outbox.orderBy('seq').toArray()) if (tournamentOf(i.op) === tid) { applyOp(mine, i.op, who()); await db.outbox.delete(i.seq!) }
        await db.offline_copies.put({ tournament_id: tid, docs: mine, base: docs, at: Date.now() });
      });
    } catch (e) { await checkout(tid, false).catch(() => undefined); throw e }
  } finally { busy.delete(tid) }
}

/** The checkout itself is managed online, so it is never a conflict. Copies made before scorer PINs were dropped still have the last one. */
const SERVER_ONLY = ['offline_device_id', 'offline_at', 'has_scorer_pin'];
const comparable = (path: string, d: Doc): Doc => path.startsWith('tournaments/') ? Object.fromEntries(Object.entries(d).filter(([k]) => !SERVER_ONLY.includes(k))) : d;
const comparableAll = (m: DocMap): DocMap => Object.fromEntries(Object.entries(m).map(([k, d]) => [k, comparable(k, d)]));
const differs = (path: string, a?: Doc, b?: Doc) => canon(a ? comparable(path, a) : null) !== canon(b ? comparable(path, b) : null);

export const unsynced = (c: OfflineCopy): number => [...new Set([...Object.keys(c.docs), ...Object.keys(c.base)])].filter(p => differs(p, c.docs[p], c.base[p])).length;

export interface Clash { path: string; here: Doc | null; server: Doc | null }
export type SyncResult = { status: 'done'; sent: number } | { status: 'clash'; list: Clash[] };

/**
 * Compares this device, the copy it started from and the server, then sends and takes what is safe.
 * Anything changed in both places comes back as a clash to choose from. `leave` also turns Offline mode off.
 */
export async function syncOffline(tid: string, choice: Choice = {}, leave = false): Promise<SyncResult> {
  if (busy.has(tid)) return { status: 'done', sent: 0 }; busy.add(tid);
  try {
    let sent = 0;
    for (let round = 0; round < 5; round++) { // scoring may go on during a sync, so leaving can need another pass
      const copy = await db.offline_copies.get(tid), uid = auth.get().me?.id; if (!copy) return { status: 'done', sent }; if (!uid) throw new Refused('signed_out');
      const L = copy.docs; let S: DocMap;
      try { S = await fetchDocs(tid) } catch (e) { if (e instanceof Refused && e.code === 'tournament_gone') await db.offline_copies.update(tid, { gone: true }); throw e }
      const r = plan(comparableAll(L), comparableAll(copy.base), comparableAll(S), deviceHash(), choice);
      await record(tid, L, Object.fromEntries(r.take.map(p => [p, S[p] ?? null])));
      sent += r.push.length; await push(tid, r.push, L, S, uid);
      if (r.clash.length) return { status: 'clash', list: r.clash.map(path => ({ path, here: L[path] ?? null, server: S[path] ?? null })) };
      const now = await db.offline_copies.get(tid); if (!now) return { status: 'done', sent };
      if (!leave) { await db.offline_copies.update(tid, { at: Date.now() }); return { status: 'done', sent } }
      if (unsynced(now)) continue;
      const t = await checkout(tid, false);
      await db.transaction('rw', [...serverTables(), db.offline_copies], async () => {
        await db.offline_copies.delete(tid); await writeDiff(await readDocs(tid), now.docs); await putTournament(t);
      });
      void refreshTournament(tid).catch(() => undefined);
      return { status: 'done', sent };
    }
    throw new Unreachable('still changing');
  } finally { busy.delete(tid) }
}

/** Both copies now agree with the server on these documents (null: deleted). Newer taps on this device are kept. */
async function record(tid: string, L: DocMap, agreed: Record<string, Doc | null>): Promise<void> {
  await db.transaction('rw', db.offline_copies, async () => {
    const c = await db.offline_copies.get(tid); if (!c) return; const docs = { ...c.docs }, base = { ...c.base };
    for (const [p, d] of Object.entries(agreed)) {
      const same = !differs(p, docs[p], L[p]);
      if (d) { base[p] = d; if (same) docs[p] = d } else { delete base[p]; if (same) delete docs[p] }
    }
    await db.offline_copies.put({ ...c, docs, base });
  });
}

/** Players, tournament, entries, matches: each may point at the ones before it. Deletes go the other way round. */
async function push(tid: string, paths: string[], L: DocMap, S: DocMap, uid: string): Promise<void> {
  const of = (table: string) => paths.filter(p => p.startsWith(table + '/')), s = sb(), slow = () => AbortSignal.timeout(30_000);

  const players = of('players').filter(p => L[p]);
  const added = players.filter(p => !S[p]).map(p => L[p] as PlayerRow);
  if (added.length) await ask(s.from('players').insert(added.map(playerColumns)).abortSignal(slow()));
  for (const p of players.filter(p => S[p])) { const { id, ...x } = playerColumns(L[p] as PlayerRow); await ask(s.from('players').update({ first_name: x.first_name, last_name: x.last_name, nickname: x.nickname, level: x.level, removed_at: x.removed_at }).eq('id', id).abortSignal(slow())) }
  await record(tid, L, Object.fromEntries(players.map(p => [p, L[p]])));

  const tp = at.tournament(tid), t = L[tp] as TournamentRow | undefined;
  if (paths.includes(tp) && t) {
    await ask(s.from('tournaments').update({ name: t.name, kind: t.kind, format: t.format, is_public: t.is_public, finished_at: t.finished_at }).eq('id', tid).abortSignal(slow()));
    await record(tid, L, { [tp]: t });
  }

  const entries = of('tournament_players'), kept = entries.filter(p => L[p]);
  if (kept.length) await ask(s.from('tournament_players').upsert(kept.map(p => { const e = L[p] as EntryRow; return { tournament_id: e.tournament_id, player_id: e.player_id, away: e.away } }), { onConflict: 'tournament_id,player_id' }).abortSignal(slow()));
  await record(tid, L, Object.fromEntries(kept.map(p => [p, L[p]])));

  const matches = of('matches'), rows = matches.filter(p => L[p]).map(p => {
    const m = L[p] as MatchRow, old = S[p] as MatchRow | undefined;
    const scored = m.status === 'done' && m.first_side != null && !m.edited && old?.status !== 'done';
    return { path: p, m, scored, rev: Math.max(m.rev, (old?.rev ?? -1) + 1) }; // other devices only listen when rev goes up
  });
  // A match that was scored here point by point goes through "ongoing" first. Written as finished straight away,
  // the server's edit history would call it a result typed in by hand and mark it Edited.
  const live = rows.filter(r => r.scored).map(r => ({ ...matchColumns(r.m, r.rev, uid), status: 'ongoing', outcome: null, winner: null, sets: [], finished_at: null, device_id: deviceId(), scorer_id: uid }));
  if (live.length) await ask(s.from('matches').upsert(live, { onConflict: 'id' }).abortSignal(slow()));
  const final = rows.map(r => ({ path: r.path, doc: { ...r.m, rev: r.scored ? r.rev + 1 : r.rev } }));
  if (final.length) await ask(s.from('matches').upsert(final.map(f => matchColumns(f.doc, f.doc.rev, uid)), { onConflict: 'id' }).abortSignal(slow()));
  await record(tid, L, Object.fromEntries(final.map(f => [f.path, f.doc])));

  const goneMatches = matches.filter(p => !L[p]), goneEntries = entries.filter(p => !L[p]);
  if (goneMatches.length) await ask(s.from('matches').delete().eq('tournament_id', tid).in('id', goneMatches.map(p => (S[p] as MatchRow).id)).abortSignal(slow()));
  if (goneEntries.length) await ask(s.from('tournament_players').delete().eq('tournament_id', tid).in('player_id', goneEntries.map(p => (S[p] as EntryRow).player_id)).abortSignal(slow()));
  await record(tid, L, Object.fromEntries([...goneMatches, ...goneEntries].map(p => [p, null])));
}

const playerColumns = (p: PlayerRow) => ({ id: p.id, club_id: p.club_id, owner_id: p.owner_id, first_name: p.first_name, last_name: p.last_name, nickname: p.nickname, level: p.level, removed_at: p.removed_at, created_at: p.created_at });
const matchColumns = (m: MatchRow, rev: number, uid: string) => ({
  id: m.id, tournament_id: m.tournament_id, position: m.position, round: m.round, a1: m.a1, a2: m.a2, b1: m.b1, b2: m.b2, status: m.status, outcome: m.outcome, winner: m.winner,
  format: m.format, first_side: m.first_side, server_order: m.server_order, swapped: m.swapped, points: m.points, sets: m.sets, rev,
  // Only this device can hold a lock on something it changed itself; the stored value is a hash, the server needs the real id
  device_id: m.device_id ? deviceId() : null, scorer_id: m.device_id ? uid : null,
  edited: m.edited, edited_by: m.edited_by, edited_at: m.edited_at, finished_at: m.finished_at,
});

/** Forgets what was done offline. If the tournament is gone from the server, the copy goes too. */
export async function discardOffline(tid: string): Promise<void> {
  await db.transaction('rw', db.offline_copies, async () => {
    const c = await db.offline_copies.get(tid); if (!c) return;
    if (c.gone) await db.offline_copies.delete(tid); else await db.offline_copies.put({ ...c, docs: c.base });
  });
}

/** Lets an owner unlock a tournament whose offline device was lost. */
export async function releaseCheckout(tid: string): Promise<void> { const t = await checkout(tid, false); await db.transaction('rw', db.tournaments, () => putTournament(t)) }

/** The server still thinks this device is offline, but there is no copy here (a checkout that broke off). Unlock it. */
export async function releaseOrphan(tid: string): Promise<void> {
  if (busy.has(tid) || await db.offline_copies.get(tid)) return;
  const t = await db.tournaments.get(tid); if (t?.offline_device_id === deviceHash()) await releaseCheckout(tid).catch(() => undefined);
}
