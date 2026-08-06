import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    // Logo is a simple PNG; unoptimized avoids extra loader config during migration
    unoptimized: true,
  },
};

export default nextConfig;
