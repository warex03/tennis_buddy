'use client';
import { useEffect } from 'react';
import { auth, onSession } from '@/data/auth';
import { refreshHome } from '@/data/snapshot';

/**
 * Runs `refresh` at the start, after signing in, when the connection returns, and whenever the page comes back to the
 * front. It has to be the same function from one render to the next.
 */
export function useRefresh(refresh: () => void): void {
  useEffect(() => {
    const run = () => { if (document.visibilityState === 'visible') refresh() };
    run(); const off = onSession(run);
    addEventListener('online', run); document.addEventListener('visibilitychange', run);
    return () => { off(); removeEventListener('online', run); document.removeEventListener('visibilitychange', run) };
  }, [refresh]);
}

const home = () => { const id = auth.get().me?.id; if (id) void refreshHome(id).catch(() => undefined) };
/** Keeps the list of clubs and tournaments up to date. */
export const useHomeSync = (): void => useRefresh(home);
