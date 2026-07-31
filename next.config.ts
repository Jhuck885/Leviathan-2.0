import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Preserve static assets from the original prototype during migration
  // Legacy HTML pages remain available until full cut-over
};

export default nextConfig;
