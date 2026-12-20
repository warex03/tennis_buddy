'use client';
// Where the person is, which sheet is open, and the short message at the bottom. Kept in the address after "#",
// so moving around never asks the server for anything and a reload in Flight Mode lands on the same screen.
import { useEffect, useState } from 'react';
import type { Clash } from '@/data/offline';
import { createStore } from './store';
import { local } from './local';

export type Nav = { view: 'home' } | { view: 'list'; tid: string } | { view: 'setup'; tid: string } | { view: 'match'; tid: string; mid: string };
const read = (hash: string): Nav => {
  const [, t, tid, what, mid] = hash.replace(/^#/, '').split('/'); if (t !== 't' || !tid) return { view: 'home' };
  return what === 'setup' ? { view: 'setup', tid } : what === 'm' && mid ? { view: 'match', tid, mid } : { view: 'list', tid };
};
export const hashOf = (n: Nav): string => n.view === 'home' ? '#/' : n.view === 'list' ? `#/t/${n.tid}` : n.view === 'setup' ? `#/t/${n.tid}/setup` : `#/t/${n.tid}/m/${n.mid}`;

export const nav = createStore<Nav>({ view: 'home' });
let sheetPushed = false, popPending = false;

export function startNav(): () => void {
  const onPop = () => {
    if (sheet.get() !== null) { sheetPushed = false; popPending = false; sheet.set(null); return }
    sheetPushed = false; popPending = false;
    const n = read(location.hash); if (hashOf(n) === hashOf(nav.get())) return;
    nav.set(n);
  };
  const sync = () => {
    const n = read(location.hash); if (hashOf(n) === hashOf(nav.get())) return;
    nav.set(n); sheetPushed = false; popPending = false; sheet.set(null);
  };
  sync();
  addEventListener('popstate', onPop);
  addEventListener('hashchange', sync);
  return () => { removeEventListener('popstate', onPop); removeEventListener('hashchange', sync) };
}

export function go(n: Nav): void {
  nav.set(n);
  const h = hashOf(n);
  if (sheet.get() !== null) sheet.set(null);
  if (popPending || (sheetPushed && typeof history !== 'undefined' && history.state?.mpSheet)) {
    popPending = false; sheetPushed = false;
    history.replaceState(null, '', h);
  } else if (location.hash !== h) {
    location.hash = h;
  }
  scrollTo(0, 0);
}

export type Sheet =
  | { type: 'menu' | 'early' }
  | { type: 'walkover' | 'result'; mid: string }
  | { type: 'lineup'; mid: string | null }
  | { type: 'round' | 'rank' | 'share' | 'pin' }
  | { type: 'player'; id: string | null }
  /** Someone from another club: a new player here, or linked to our own player `as`. */
  | { type: 'pickPlayer'; as: string | null }
  | { type: 'members'; club: string | null; tid: string | null }
  | { type: 'clash'; list: Clash[]; leave: boolean }
  | { type: 'newClub' | 'join' | 'account' }
  | { type: 'newTournament'; club: string | null }
  | { type: 'club'; id: string };
export const sheet = createStore<Sheet | null>(null);

export const openSheet = (s: Sheet): void => {
  const had = sheet.get() !== null;
  popPending = false;
  sheet.set(s);
  if (!had && !sheetPushed && typeof history !== 'undefined') {
    sheetPushed = true;
    history.pushState({ ...(typeof history.state === 'object' ? history.state : null), mpSheet: true }, '');
  }
};

export const closeSheet = (): void => {
  if (sheet.get() === null) return;
  sheet.set(null);
  if (sheetPushed && typeof history !== 'undefined' && history.state?.mpSheet) {
    popPending = true;
    queueMicrotask(() => {
      if (!popPending) return;
      popPending = false; sheetPushed = false;
      if (history.state?.mpSheet) history.back();
    });
  } else {
    sheetPushed = false;
  }
};

/** Keeps newly-created Scorer PINs in memory for this session so opening the QR sheet doesn't erase them. */
const knownPins = createStore<Record<string, string>>({});
export const rememberPin = (tid: string, pin: string | null): void => {
  const next = { ...knownPins.get() };
  if (pin) next[tid] = pin; else delete next[tid];
  knownPins.set(next);
};
export const useKnownPin = (tid: string): string | null => knownPins.use()[tid] ?? null;

/** Child lock: an owner can hand over this tablet without handing over the controls. */
const adminStore = createStore(true);
export const startAdminSwitch = () => adminStore.set(local.get<boolean>('mp-admin') !== false);
export const useAdminOn = adminStore.use;
export const setAdminOn = (on: boolean) => { local.set('mp-admin', on); adminStore.set(on) };

const message = createStore<string | null>(null); let timer: ReturnType<typeof setTimeout> | undefined;
export const useToast = message.use;
export function toast(text: string): void { message.set(text); clearTimeout(timer); timer = setTimeout(() => message.set(null), 3600) }

/** The time, refreshed every `ms`. */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms]);
  return now;
}

/** Asks for a second tap within 4 seconds before something that can't be taken back. */
export function useSure(): [string | null, (key: string, run: () => void) => void] {
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(null), 4000); return () => clearTimeout(t) }, [armed]);
  return [armed, (key, run) => { if (armed === key) { setArmed(null); run() } else setArmed(key) }];
}
