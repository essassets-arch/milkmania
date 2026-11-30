import path from 'node:path';
import type { NextConfig } from 'next';

const workspaceRoot =
  typeof __dirname !== 'undefined'
    ? path.join(__dirname, '../../')
    : path.resolve(process.cwd(), '../..');

const useStandalone =
  process.platform !== 'win32' || process.env.NEXT_OUTPUT_STANDALONE === 'true';

const nextConfig: NextConfig = {
  ...(useStandalone ? { output: 'standalone' as const } : {}),
  outputFileTracingRoot: workspaceRoot,
  transpilePackages: ['@milkmania/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
