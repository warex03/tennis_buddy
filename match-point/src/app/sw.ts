/// <reference lib="webworker" />
// The service worker keeps the app itself on the device: the prerendered pages, scripts, styles, fonts and icons.
// It deliberately caches nothing else. Scores live in Dexie, and a cached API answer would pass for a fresh one.
import { Serwist, type PrecacheEntry, type SerwistGlobalConfig } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig { __SW_MANIFEST: (PrecacheEntry | string)[] | undefined }
}
declare const self: ServiceWorkerGlobalScope;

new Serwist({ precacheEntries: self.__SW_MANIFEST, precacheOptions: { cleanupOutdatedCaches: true }, skipWaiting: true, clientsClaim: true, navigationPreload: false, runtimeCaching: [] }).addEventListeners();
