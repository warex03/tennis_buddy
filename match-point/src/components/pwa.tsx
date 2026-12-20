'use client';
import { SerwistProvider } from '@serwist/next/react';
import { useEffect, type ReactNode } from 'react';

const isProd = process.env.NODE_ENV === 'production';

/** Evicts any leftover localhost service worker from an earlier prod build so `next dev` live-reload is never blocked. */
function DevClearSw() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.getRegistrations().then(async regs => {
      if (!regs.length) return;
      const controlled = !!navigator.serviceWorker.controller;
      await Promise.all(regs.map(r => r.unregister()));
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      if (controlled) location.reload();
    }).catch(() => undefined);
  }, []);
  return null;
}

/** Registers the service worker in production. Both automatic behaviours are off: reloading when the connection returns would interrupt a match. */
export const Pwa = ({ children }: { children: ReactNode }) =>
  isProd ? (
    <SerwistProvider swUrl="/sw.js" reloadOnOnline={false} cacheOnNavigation={false} options={{ type: 'classic' }}>{children}</SerwistProvider>
  ) : (
    <><DevClearSw />{children}</>
  );
