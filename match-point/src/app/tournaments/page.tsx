'use client';
// One address for the tournament app shell. It is prerendered and precached, so it opens in Flight Mode,
// and it never asks the server who you are first. Everything on it is drawn from Dexie in the browser.
import { useSyncExternalStore } from 'react';
import { Shell } from '@/components/app/shell';

const never = () => () => undefined;

export default function TournamentsPage() {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return inBrowser ? <Shell /> : <main className="wrap"><p className="hint mt-4">Loading…</p></main>;
}
