import path from 'node:path';
import type { NextConfig } from 'next';

const workspaceRoot =
  typeof __dirname !== 'undefined'
    ? path.join(__dirname, '../../')
    : path.resolve(process.cwd(), '../..');

const useStandalone =
  process.platform !== 'win32' || process.env.NEXT_OUTPUT_STANDALONE === 'true';

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  ...(useStandalone ? { output: 'standalone' as const } : {}),
  ...(basePath ? { basePath } : {}),
  outputFileTracingRoot: workspaceRoot,
  transpilePackages: ['@milkmania/shared'],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/videos/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
