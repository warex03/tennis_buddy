// Who is using this device. The answer is kept in localStorage, so the app opens as the same person in Flight Mode,
// even after the server's one-hour token has run out.
import type { Session } from '@supabase/supabase-js';
import { createStore } from '@/lib/store';
import { local } from '@/lib/local';
import { db, serverTables } from './db';
import { AUTH_KEY, configured, sb } from './supabase';

export interface Me { id: string; email: string | null; /** As in their Google account. Missing on devices that signed in before it was kept. */ name?: string | null; anonymous: boolean }
interface AuthState { me: Me | null; /** The server no longer accepts this sign-in; local data still works. */ expired: boolean }

export const auth = createStore<AuthState>({ me: null, expired: false });
/** Whether it is known who is here. False in the prerendered pages and until startAuth() has looked. */
export const authReady = createStore(false);
const listeners = new Set<() => void>();
/** Called whenever there is a working session again: time to send what is waiting. */
export const onSession = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } };

async function take(session: Session): Promise<void> {
  const u = session.user, name: unknown = u.user_metadata.full_name ?? u.user_metadata.name;
  const me: Me = { id: u.id, email: u.email || null, name: typeof name === 'string' ? name.trim() || null : null, anonymous: !!u.is_anonymous }, before = auth.get().me ?? local.get<Me>('mp-me');
  // Someone else signed in here: their lists must not start with the last person's tournaments.
  if (before && before.id !== me.id) await db.transaction('rw', serverTables(), async () => { for (const t of serverTables()) await t.clear() });
  local.set('mp-me', me); auth.set({ me, expired: false }); listeners.forEach(f => f());
}

let started = false, leaving = false;
export function startAuth(): void {
  if (started) return; started = true;
  const me = local.get<Me>('mp-me'); if (me) auth.set({ me, expired: false });
  authReady.set(true); if (!configured) return;
  sb().auth.onAuthStateChange((event, session) => {
    // Supabase holds a lock while this runs, so anything that talks to it again has to wait a tick.
    if (session) setTimeout(() => void take(session), 0);
    else if (event === 'SIGNED_OUT' && !leaving) auth.set(s => ({ ...s, expired: !!s.me }));
    // No session at all, and not just a token that couldn't be refreshed without a connection
    else if (event === 'INITIAL_SESSION' && !local.get(AUTH_KEY)) auth.set(s => ({ ...s, expired: !!s.me }));
  });
}

export async function hasSession(): Promise<boolean> {
  if (!configured) return false;
  try { return !!(await sb().auth.getSession()).data.session } catch { return false }
}

export async function signOut(): Promise<void> {
  leaving = true;
  try { await sb().auth.signOut({ scope: 'local' }) } catch { /* no connection: forget it here anyway */ } finally { leaving = false }
  local.set(AUTH_KEY, null); for (const key of ['mp-me', 'mp-live', 'mp-workout', 'mp-sound']) local.set(key, null);
  await db.transaction('rw', [...serverTables(), db.outbox, db.offline_copies], async () => { for (const t of [...serverTables(), db.outbox, db.offline_copies]) await t.clear() });
  auth.set({ me: null, expired: false });
}
