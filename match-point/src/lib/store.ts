import { useSyncExternalStore } from 'react';

export interface Store<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (fn: () => void) => () => void;
  /** Reads the store in a component. `server` is what the prerendered shell sees. */
  use: () => T;
}

/** A value outside React that components can follow. Updates are synchronous, so a tap draws in the same frame. */
export function createStore<T>(initial: T): Store<T> {
  let value = initial; const fns = new Set<() => void>();
  const get = () => value, subscribe = (fn: () => void) => { fns.add(fn); return () => { fns.delete(fn) } };
  return {
    get, subscribe,
    set: next => { const v = typeof next === 'function' ? (next as (p: T) => T)(value) : next; if (Object.is(v, value)) return; value = v; fns.forEach(f => f()) },
    use: () => useSyncExternalStore(subscribe, get, () => initial),
  };
}
