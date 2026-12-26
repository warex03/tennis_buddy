// @ts-check
// Runs after `next build` and writes public/sw.js with the list of files to keep on the device.
import { readFile } from 'node:fs/promises';
import { serwist } from '@serwist/next/config';

/**
 * three.js is only for the 3D view on /workouts, and the movements it shows aren't kept on the device either. Scorers
 * shouldn't have to download it, so it is left out. File names change with every build, so it is found by its content.
 * @type {import('@serwist/build').ManifestTransform}
 */
const without3D = async entries => {
  const big = await Promise.all(entries.map(async e => {
    const file = e.url.replace(/^\/?_next\//, '.next/').replace(/^\//, '');
    return file.startsWith('.next/static/') && file.endsWith('.js') && (await readFile(file, 'utf8')).includes('THREE.');
  }));
  return { manifest: entries.filter((_, i) => !big[i]), warnings: big.some(Boolean) ? [] : ['No three.js file was found to leave out of the list. See without3D in serwist.config.mjs.'] };
};

export default serwist({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // The default list leaves out fonts, and without them the scoring screen changes its look in Flight Mode.
  globPatterns: ['.next/static/**/*.{js,css,woff2,png,svg,ico,json}', 'public/icons/*.png'],
  manifestTransforms: [without3D],
  // Prerendered pages ("/", "/dashboard", "/tournaments", "/workouts" and "/login") are added by Serwist itself.
  precachePrerendered: true,
  esbuildOptions: { format: 'iife' },
});
