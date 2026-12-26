// Two very different failures: the server said no (drop the change and tell the person),
// or the change never got an answer (keep it and try again).

export class Refused extends Error {
  constructor(readonly code: string, readonly detail = '') { super(code); this.name = 'Refused' }
}
export class Unreachable extends Error {
  constructor(message = 'unreachable') { super(message); this.name = 'Unreachable' }
}

const TEXT: Record<string, string> = {
  already_started: 'This match was already started on another device.',
  player_busy: 'One of these players is still in another match.',
  being_scored: 'Someone is scoring this match right now. You can carry on if they stop.',
  not_holder: 'Another device took over this match, or the admin changed it.',
  match_gone: 'This match was deleted on another device.',
  match_ongoing: 'Finish or reset the ongoing matches first.',
  not_ongoing: 'This match isn’t being played any more.',
  cannot_reopen: 'This match can’t be reopened.',
  tournament_finished: 'This tournament is finished.',
  tournament_gone: 'This tournament can’t be found.',
  link_off: 'There is no tournament under this link, or the organizer has turned the link off.',
  tournament_offline_locked: 'Another device has this tournament in Offline mode. Rounds and players are locked until it syncs.',
  not_allowed: 'You don’t have permission to do that.',
  singles_only: 'A round robin is for singles only.',
  player_wrong_club: 'That player belongs to another club.',
  invalid_code: 'That player code isn’t right, or it has run out. Ask for a new one.',
  already_here: 'This player is already here.',
  player_twice: 'They are two separate players in one of the clubs, so they can’t be linked.',
  player_gone: 'This player was removed on another device.',
  no_account: 'No one has signed in with that email yet. Ask them to sign in once, then add them.',
  own_role: 'You can’t change your own role.',
  signed_out: 'Sign in first.',
  not_configured: 'The app isn’t connected to a server yet.',
};
export const say = (code: string): string => TEXT[code] ?? 'That change couldn’t be saved.';
export const OFFLINE_TEXT = 'Can’t reach the server. Check the connection and try again.';
export const explain = (e: unknown): string => e instanceof Refused ? say(e.code) : OFFLINE_TEXT;

interface Answer<T> { data: T | null; error: { message: string; code?: string } | null; status: number }

/** Awaits a Supabase call and sorts its failure into Refused or Unreachable. */
export async function ask<T>(call: PromiseLike<Answer<unknown>>): Promise<T> {
  let r: Answer<unknown>;
  try { r = await call } catch (e) { throw new Unreachable(String(e)) }
  if (!r.error) return r.data as T;
  // 0: no answer. 401: the session is being refreshed. 408, 429 and 5xx: the server is busy or restarting.
  const s = r.status; if (!s || s === 401 || s === 408 || s === 429 || s >= 500) throw new Unreachable(r.error.message);
  const c = r.error.code; // P0001 is `raise exception 'code'` in our own functions
  throw new Refused(c === 'P0001' ? r.error.message : c === '42501' ? 'not_allowed' : c || 'unknown', r.error.message);
}
