import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@darun/ui', '@darun/utils-router'],
};

export default nextConfig;
