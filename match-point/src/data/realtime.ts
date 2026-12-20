// Live updates over private Supabase Broadcast. A message only ever nudges the server copy forward;
// every (re)connect is followed by a fresh snapshot, so a missed message can't leave a wrong score behind.
import type { RealtimeChannel } from '@supabase/supabase-js';
import { db, serverTables } from './db';
import { hasSession, onSession } from './auth';
import { readMatch, readPlayer, readTournament } from './schemas';
import { refreshTournament } from './snapshot';
import { dropEntry, dropMatch, dropPlayer, dropTournament, putEntry, putMatch, putPlayer, putTournament } from './store';
import { configured, sb } from './supabase';
import type { EntryRow } from './types';

type Raw = Record<string, unknown>;
interface Change { table?: string; operation?: 'INSERT' | 'UPDATE' | 'DELETE'; record?: Raw | null; old_record?: Raw | null }

async function apply({ table, operation, record, old_record }: Change): Promise<void> {
  const row = operation === 'DELETE' ? old_record : record; if (!row || !table) return;
  const gone = operation === 'DELETE';
  await db.transaction('rw', serverTables(), async () => {
    if (table === 'matches') await (gone ? dropMatch(row.id as string) : putMatch(readMatch(row, true)));
    else if (table === 'tournaments') await (gone ? dropTournament(row.id as string) : putTournament(readTournament(row, true)));
    else if (table === 'players') await (gone ? dropPlayer(row.id as string) : putPlayer(readPlayer(row)));
    else if (table === 'tournament_players') { const e = row as unknown as EntryRow; await (gone ? dropEntry(e.tournament_id, e.player_id) : putEntry({ tournament_id: e.tournament_id, player_id: e.player_id, away: !!e.away })) }
  });
}

/** Messages are applied one after the other, in the order they came in. */
let line: Promise<void> = Promise.resolve();
const queue = (c: Change) => { line = line.then(() => apply(c)).catch(e => console.error('live update', e)) };

/**
 * Channels that are still saying goodbye. Asking Supabase for the same topic before that is done hands back the
 * dying channel instead of a new one, and then no update ever arrives.
 */
const closing = new Map<string, Promise<unknown>>();
function close(topic: string, ch: RealtimeChannel): void {
  const bye: Promise<unknown> = sb().removeChannel(ch).catch(() => undefined).finally(() => { if (closing.get(topic) === bye) closing.delete(topic) });
  closing.set(topic, bye);
}

/** Follows one tournament, and its club's players, until the returned function is called. */
export function follow(tid: string, clubId: string | null): () => void {
  if (!configured) return () => undefined;
  const topics = [`tournament:${tid}`, ...(clubId ? [`club:${clubId}`] : [])], channels = new Map<string, RealtimeChannel>();
  let stopped = false, opening = false, loading = false, again = false;
  // Opening, connecting and waking up can all ask at once; one fetch at a time, and one more if something asked meanwhile
  const refresh = (): void => {
    if (stopped) return; if (loading) { again = true; return } loading = true;
    void refreshTournament(tid).catch(() => undefined).finally(() => { loading = false; if (again) { again = false; refresh() } });
  };

  const open = async () => {
    if (stopped || opening || channels.size) return; opening = true;
    try {
      if (!await hasSession() || stopped) return;
      await sb().realtime.setAuth(); // private topics are checked against the signed-in person
      await Promise.all(topics.map(t => closing.get(t)));
      if (stopped) return;
      for (const topic of topics) {
        const ch = sb().channel(topic, { config: { private: true } });
        for (const event of ['INSERT', 'UPDATE', 'DELETE']) ch.on('broadcast', { event }, (m: { payload?: unknown }) => queue((m.payload ?? {}) as Change));
        channels.set(topic, ch); ch.subscribe(status => { if (status === 'SUBSCRIBED') refresh() }); // also after every reconnect
      }
    } finally { opening = false }
  };
  const wake = () => { if (document.visibilityState === 'visible') { refresh(); void open() } };
  const off = onSession(() => { refresh(); void open() });
  addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
  refresh(); void open();

  return () => {
    stopped = true; off(); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake);
    channels.forEach((ch, topic) => close(topic, ch));
  };
}
