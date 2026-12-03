import type { NextConfig } from 'next';
import { buildSecurityHeaders } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  serverExternalPackages: ['argon2', 'pino', 'pg-boss'],
  outputFileTracingIncludes: {
    '/*': ['./node_modules/argon2/prebuilds/**/*'],
  },
  async headers() {
    // Include 'unsafe-eval' only when NODE_ENV !== 'production' for Next/React dev overlays.
    return [
      {
        source: '/(.*)',
        headers: buildSecurityHeaders(process.env.NODE_ENV === 'production'),
      },
    ];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
