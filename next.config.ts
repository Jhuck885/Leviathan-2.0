import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Probe-only: keep Chromium out of the webpack bundle; trace fixture into the probe route.
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  outputFileTracingIncludes: {
    '/api/render-probe': [
      './fixtures/render-probe/**/*',
      './node_modules/@sparticuz/chromium/**/*',
    ],
  },

  images: {
    
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // Static, freely licensed font files (the backup PDF symbol font), outside the sign-in
        // middleware so this header never lands on a login redirect. Cached instead of re-checked on every export.
        // Anything placed in public/fonts becomes public (no sign-in needed).
        source: '/fonts/:path+',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }],
      },
      {
        // A reset link's token must never leave in a Referer header or sit in a cache.
        source: '/reset-password',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/api/auth/reset-password/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
