import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
    ];
  },
};

export default nextConfig;
