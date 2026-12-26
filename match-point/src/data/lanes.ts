/**
 * Changes to clubs, players and new tournaments. They wait for everything queued before them and
 * hold back everything queued after them, because any tournament may depend on them.
 */
export const ROOT_LANE = 'root';
/** Changes to someone's own workouts. No tournament depends on them. */
export const WORKOUT_LANE = 'workouts';
