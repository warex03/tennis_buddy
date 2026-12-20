// @ts-check
// Runs after `next build` and writes public/sw.js with the list of files to keep on the device.
import { serwist } from '@serwist/next/config';

export default serwist({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // The default list leaves out fonts, and without them the scoring screen changes its look in Flight Mode.
  globPatterns: ['.next/static/**/*.{js,css,woff2,png,svg,ico,json}', 'public/icons/*.png'],
  // Prerendered pages ("/", "/tournaments" and "/login") are added by Serwist itself.
  precachePrerendered: true,
  esbuildOptions: { format: 'iife' },
});
