import type { Match } from '@/domain/match';
import type { MatchRow } from './types';

/** A stored row as the screens use it. On its own, so the public page doesn't pull in the browser's store. */
export const toMatch = (r: MatchRow): Match => ({
  id: r.id, n: r.position, round: r.round, a: [r.a1, ...(r.a2 ? [r.a2] : [])], b: [...(r.b1 ? [r.b1] : []), ...(r.b2 ? [r.b2] : [])],
  status: r.status, type: r.outcome, winner: r.winner, sets: r.sets, fmt: r.format, first: r.first_side, so: r.server_order, swap: r.swapped,
  ev: r.points, rev: r.rev, edited: r.edited, at: r.finished_at ? Date.parse(r.finished_at) : null, holder: r.device_id,
});
