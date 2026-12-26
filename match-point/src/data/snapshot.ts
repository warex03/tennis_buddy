// Fetches fresh copies from the server: the home list, one tournament, and the finished tournaments that ratings need.
import { db, serverTables } from './db';
import { hasSession } from './auth';
import { Refused, Unreachable, ask } from './errors';
import { at, type Op } from './ops';
import { linkedSchema, readEdit, readMatch, readPlayer, readShared, readTournament } from './schemas';
import { loaded, mark, memberPath, newer, replaceRows, dropTournament, scopedPlayers, scopeOf, toDocs, type Scope } from './store';
import { patience, sb } from './supabase';
import { ROOT_LANE } from './lanes';
import { md5 } from './md5';
import type { DocMap } from './sync';
import type { ClubMemberRow, ClubRow, EntryRow, MatchEditRow, MatchRow, PlayerRow, TournamentMemberRow, TournamentRow } from './types';

type Raw = Record<string, unknown>;
const PAGE = 1000;
/** PostgREST returns at most 1000 rows per request; this walks through all of them. */
async function pages(make: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status: number }>): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let from = 0; ; from += PAGE) { const rows = await ask<Raw[]>(make(from, from + PAGE - 1)); out.push(...rows); if (rows.length < PAGE) return out }
}
const chunks = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

const entryPath = (e: EntryRow) => at.entry(e.tournament_id, e.player_id), entryKey = (e: EntryRow) => [e.tournament_id, e.player_id];

/** Without a session every query comes back empty, which must never be mistaken for "deleted". */
export async function signedIn(): Promise<void> { if (!await hasSession()) throw new Unreachable('signed out') }

export async function refreshHome(uid: string): Promise<void> {
  await signedIn();
  const since = mark(), s = sb();
  const [clubs, clubMembers, tournaments, tourMembers] = await Promise.all([
    pages((a, b) => s.from('clubs').select('*').order('id').range(a, b).abortSignal(patience())) as Promise<unknown> as Promise<ClubRow[]>,
    pages((a, b) => s.from('club_members').select('*').eq('user_id', uid).order('club_id').range(a, b).abortSignal(patience())) as Promise<unknown> as Promise<ClubMemberRow[]>,
    pages((a, b) => s.from('tournaments').select('*').order('id').range(a, b).abortSignal(patience())).then(x => x.map(r => readTournament(r))),
    pages((a, b) => s.from('tournament_members').select('*').eq('user_id', uid).order('tournament_id').range(a, b).abortSignal(patience())) as Promise<unknown> as Promise<TournamentMemberRow[]>,
  ]);
  await db.transaction('rw', [...serverTables(), db.offline_copies], async () => {
    await replaceRows(db.clubs, await db.clubs.toArray(), clubs, c => at.club(c.id), c => c.id, since);
    await replaceRows(db.club_members, await db.club_members.toArray(), clubMembers, memberPath.club, m => [m.club_id, m.user_id], since);
    await replaceRows(db.tournament_members, await db.tournament_members.toArray(), tourMembers, memberPath.tournament, m => [m.tournament_id, m.user_id], since);
    const have = await db.tournaments.toArray(), seen = new Set(tournaments.map(t => t.id)), kept = new Set([...await db.offline_copies.toArray(), ...await db.shared.toArray()].map(c => c.tournament_id));
    const gone = have.filter(t => !seen.has(t.id) && !kept.has(t.id) && !newer(at.tournament(t.id), since));
    await replaceRows(db.tournaments, have.filter(t => seen.has(t.id)), tournaments, t => at.tournament(t.id), t => t.id, since);
    for (const t of gone) await dropTournament(t.id);
    await db.meta.put({ key: 'home', at: Date.now() });
  });
  // Tournaments opened from a link aren't in those answers, so the ones still going are asked for one by one
  for (const { tournament_id: id } of await db.shared.toArray()) if (!(await db.tournaments.get(id))?.finished_at) void refreshTournament(id).catch(() => undefined);
}

interface Fetched {
  t: TournamentRow; entries: EntryRow[]; matches: MatchRow[]; edits: MatchEditRow[]; players: PlayerRow[];
  /** This person is no member: all of it comes from the public link. */
  shared?: boolean;
}
/** null when there is no such tournament, or its public link is off. */
async function fetchShared(slug: string): Promise<Fetched | null> {
  const data = await ask<unknown>(sb().rpc('get_public_tournament', { p_slug: slug }).abortSignal(patience()));
  return data ? { ...readShared(data), edits: [], shared: true } : null;
}
async function fetchTournament(tid: string): Promise<Fetched> {
  await signedIn();
  const s = sb(), link = await db.shared.get(tid);
  const [raw, shared] = await Promise.all([
    ask<Raw | null>(s.from('tournaments').select('*').eq('id', tid).abortSignal(patience()).maybeSingle()),
    link ? fetchShared(link.slug) : null,
  ]);
  if (!raw) { if (shared) return shared; throw new Refused('tournament_gone') }
  const t = readTournament(raw);
  const scope = (a: number, b: number) => { const q = s.from('players').select('*'); return (t.club_id ? q.eq('club_id', t.club_id) : q.is('club_id', null).eq('owner_id', t.owner_id ?? tid)).order('id').range(a, b).abortSignal(patience()) };
  const [entries, matches, edits, scoped] = await Promise.all([
    pages((a, b) => s.from('tournament_players').select('*').eq('tournament_id', tid).order('player_id').range(a, b).abortSignal(patience())) as Promise<unknown> as Promise<EntryRow[]>,
    pages((a, b) => s.from('matches').select('*').eq('tournament_id', tid).order('id').range(a, b).abortSignal(patience())).then(x => x.map(r => readMatch(r))),
    pages((a, b) => s.from('match_edits').select('*').eq('tournament_id', tid).order('id').range(a, b).abortSignal(patience())).then(x => x.map(readEdit)),
    pages(scope).then(x => x.map(readPlayer)),
  ]);
  const have = new Set(scoped.map(p => p.id)), missing = [...new Set([...entries.map(e => e.player_id), ...matches.flatMap(m => [m.a1, m.a2, m.b1, m.b2])])].filter((i): i is string => !!i && !have.has(i));
  const more: PlayerRow[] = [];
  for (const ids of chunks(missing, 100)) more.push(...(await ask<Raw[]>(s.from('players').select('*').in('id', ids).abortSignal(patience()))).map(readPlayer));
  return { t, entries, matches, edits, players: [...scoped, ...more] };
}

/** The server's version of one tournament as documents, for the Offline mode sync. Touches nothing on this device. */
export async function fetchDocs(tid: string): Promise<DocMap> {
  const f = await fetchTournament(tid); return toDocs(f.t, f.entries, f.matches, f.players);
}

const createsIt = (tid: string) => (op: Op) => op.type === 'create_tournament' && op.row.id === tid;

/** Reloads one tournament. Does nothing while this device has it in Offline mode. */
export async function refreshTournament(tid: string): Promise<void> {
  if (await db.offline_copies.get(tid)) return;
  const since = mark(); let f: Fetched;
  try { f = await fetchTournament(tid) } catch (e) {
    if (!(e instanceof Refused) || e.code !== 'tournament_gone') throw e;
    const waiting = (await db.outbox.where('lane').equals(ROOT_LANE).toArray()).some(i => createsIt(tid)(i.op)); // not sent yet, so of course it isn't there
    if (!waiting) await db.transaction('rw', serverTables(), () => dropTournament(tid));
    return;
  }
  await save(f, since);
}

/** Asks whether a public link leads anywhere, without keeping anything. */
export const linkWorks = async (slug: string): Promise<boolean> => !!await fetchShared(slug);
/** Opens a tournament from its public link. Returns its id, or null when the link leads nowhere. */
export async function loadShared(slug: string): Promise<string | null> {
  const since = mark(), f = await fetchShared(slug); if (!f) return null;
  await save(f, since); return f.t.id;
}

async function save(f: Fetched, since: number): Promise<void> {
  const tid = f.t.id;
  await db.transaction('rw', serverTables(), async () => {
    await replaceRows(db.tournaments, [f.t], [f.t], t => at.tournament(t.id), t => t.id, since);
    if (f.shared) await db.shared.put({ tournament_id: tid, slug: f.t.slug, players: f.players });
    else { await db.shared.delete(tid); await replaceRows(db.players, await scopedPlayers(f.t, []), f.players, p => at.player(p.id), p => p.id, since) }
    await replaceRows(db.tournament_players, await db.tournament_players.where('tournament_id').equals(tid).toArray(), f.entries, entryPath, entryKey, since);
    await replaceRows(db.matches, await db.matches.where('tournament_id').equals(tid).toArray(), f.matches, m => at.match(m.id), m => m.id, since);
    await db.match_edits.where('tournament_id').equals(tid).delete(); await db.match_edits.bulkPut(f.edits);
    await db.meta.put({ key: loaded(tid), at: Date.now() });
  });
}

/** The edit history isn't broadcast, so the match page asks for it whenever the match changes. */
export async function refreshEdits(mid: string): Promise<void> {
  await signedIn();
  const rows = (await ask<Raw[]>(sb().from('match_edits').select('*').eq('match_id', mid).order('created_at', { ascending: false }).limit(200).abortSignal(patience()))).map(readEdit);
  await db.transaction('rw', db.match_edits, async () => { await db.match_edits.where('match_id').equals(mid).delete(); await db.match_edits.bulkPut(rows) });
}

/** Finished tournaments of the same club, or of the same owner when there is no club. Their results feed the ratings. */
export const historyOf = (all: TournamentRow[], t: TournamentRow): TournamentRow[] =>
  all.filter(x => x.id !== t.id && x.finished_at && (t.club_id ? x.club_id === t.club_id : !x.club_id && x.owner_id === t.owner_id));

const FRESH_FOR = 5 * 60_000;
/** Everything ratings are replayed from: this club's finished tournaments, and what its players did in other clubs. */
export async function refreshHistory(tid: string, force = false): Promise<void> {
  const t = await db.tournaments.get(tid); if (!t) return;
  await refreshPast(t, force);
  // Ratings work without the other clubs too, so a server that says no must not keep Offline mode from turning on
  await refreshLinked(t).catch(e => { if (e instanceof Unreachable) throw e; console.error('linked history', e) });
}

/**
 * The organizer of t, or the admins of its club, may ask what their players did elsewhere. Fetched every time a tournament
 * is opened: nothing here tells us when another club finishes a tournament.
 */
export async function refreshLinked(t: Scope): Promise<void> {
  await signedIn();
  const got = linkedSchema.parse(await ask(sb().rpc('linked_history', scopeArgs(t)).abortSignal(patience())));
  await db.linked.put({ scope: scopeOf(t), ...got });
}
export const scopeArgs = (t: Scope) => ({ p_club: t.club_id, p_owner: t.club_id ? null : t.owner_id });

async function refreshPast(t: TournamentRow, force: boolean): Promise<void> {
  // The key names the tournaments, so one that was finished a minute ago is fetched at once
  const ids = historyOf(await db.tournaments.toArray(), t).map(x => x.id).sort(); if (!ids.length) return;
  const key = `history:${md5(ids.join())}`, last = await db.meta.get(key); if (!force && last && Date.now() - last.at < FRESH_FOR) return;
  await signedIn();
  const since = mark(), rows: MatchRow[] = [];
  for (const part of chunks(ids, 40)) rows.push(...(await pages((a, b) => sb().from('matches').select('*').in('tournament_id', part).order('id').range(a, b).abortSignal(patience()))).map(r => readMatch(r)));
  await db.transaction('rw', serverTables(), async () => {
    await replaceRows(db.matches, await db.matches.where('tournament_id').anyOf(ids).toArray(), rows, m => at.match(m.id), m => m.id, since);
    await db.meta.put({ key, at: Date.now() });
  });
}
