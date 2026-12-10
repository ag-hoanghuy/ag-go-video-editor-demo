import type { NextConfig } from 'next';
import { join } from 'node:path';

const nextConfig: NextConfig = {
  agentRules: false,
  devIndicators: false,
  output: 'standalone',
  outputFileTracingRoot: join(process.cwd(), '../..'),
  reactStrictMode: true,
};

export default nextConfig;
