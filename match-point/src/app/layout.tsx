import type { Metadata, Viewport } from 'next';
import { Sofia_Sans, Sofia_Sans_Extra_Condensed } from 'next/font/google';
import type { ReactNode } from 'react';
import { Pwa } from '@/components/pwa';
import './globals.css';

// next/font downloads these at build time and serves them from this app, so they work offline.
const text = Sofia_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-sofia', display: 'swap' });
const numbers = Sofia_Sans_Extra_Condensed({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-sofia-condensed', display: 'swap' });

export const metadata: Metadata = {
  title: 'Match Point', description: 'Run tennis tournaments and score them live, court by court.', applicationName: 'Match Point',
  appleWebApp: { capable: true, title: 'Match Point', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }], apple: '/icons/apple-touch-icon.png' },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#15181b' }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${text.variable} ${numbers.variable}`}><body><Pwa>{children}</Pwa></body></html>;
}
