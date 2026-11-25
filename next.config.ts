import type { NextConfig } from 'next';

// Report-only for now: the builder relies on inline styles, data:/blob: pictures and pdf.js workers,
// so the policy is observed before it is ever enforced.
const REPORT_ONLY_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.public.blob.vercel-storage.com",
  "font-src 'self' data:",
  "connect-src 'self' https://vercel.com https://*.vercel-storage.com",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Content-Security-Policy-Report-Only', value: REPORT_ONLY_CSP },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The GitHub check runs `eslint .` (the same eslint.config.mjs, over every file, src included) in
  // its Lint step before Build, so next build's own lint pass there is the same check a second time.
  // Skipped only on GitHub Actions; Vercel and local builds still lint. Type checking is kept: next
  // build also checks the route types it generates (.next/types), which the earlier tsc step cannot see.
  eslint: { ignoreDuringBuilds: process.env.GITHUB_ACTIONS === 'true' },
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  outputFileTracingIncludes: {
    '/api/om/publish-attach': [
      './node_modules/@sparticuz/chromium/**/*',
      './public/fonts/adventor/**/*',
      './public/pdfjs/**/*',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
      './node_modules/pdfjs-dist/build/pdf.worker.mjs',
    ],
  },
  images: {
    
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // Every response. Listed first so the narrower rules below (same key) take precedence.
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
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
      {
        // Same for a sign-up confirmation link.
        source: '/verify-email',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/api/auth/verify-email/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default nextConfig;
