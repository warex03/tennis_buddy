import path from 'node:path';
import type { NextConfig } from 'next';

// Vercel sets this during its builds.
const onVercel = !!process.env.VERCEL;

const nextConfig: NextConfig = {
  ...(onVercel ? {} : {
    // match-point is one service of the monorepo: never resolve files above this folder.
    turbopack: { root: path.resolve(process.cwd()) },
  }),
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  // QR codes printed while scorers still joined with a PIN
  redirects: async () => [{ source: '/join/:slug', destination: '/t/:slug', permanent: true }],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      // 23 MB that never changes: new files go into a new folder (FILES in components/workouts/bits.tsx)
      { source: '/exercises-3d/v1/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // The browser must always ask for a fresh worker, or an installed app can get stuck on an old build.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
    ];
  },
};

export default nextConfig;
