const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Home directory has an unrelated package-lock.json (mongodb). Pin tracing
  // to this app so Next does not treat ~ as the workspace root.
  outputFileTracingRoot: path.join(__dirname),
  // Black-box coverage maps browser JS back to source; only the test build ships source maps.
  productionBrowserSourceMaps: process.env.COVERAGE === '1',
  poweredByHeader: false,
  // The tests build the site twice, once as production (see playwright.config.js), so each build needs its own folder.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The season button and ?holiday= work everywhere but on the production site (see lib/preview.js).
  env: { NEXT_PUBLIC_PREVIEW: process.env.VERCEL_ENV === 'production' ? '' : '1' },
  experimental: {
    // Inline the small (~8 KB gz) global stylesheet to remove the sole render-blocking CSS request
    inlineCss: true,
  },
  webpack(config, { isServer }) {
    if (!isServer && config.optimization?.splitChunks) {
      // Keep Web Worker entry chunks self-contained so the worker never stalls on a serial importScripts() round-trip
      const orig = config.optimization.splitChunks.chunks;
      config.optimization.splitChunks.chunks = (chunk) => {
        if (chunk.getEntryOptions?.()?.chunkLoading === 'import-scripts') return false;
        if (typeof orig === 'function') return orig(chunk);
        if (orig === 'async') return !chunk.canBeInitial();
        if (orig === 'initial') return chunk.canBeInitial();
        return true;
      };
    }
    return config;
  },
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/charlottesville-top8s',
        destination: 'https://charlottesville-top8s.fly.dev/',
        permanent: true,
      },
      {
        source: '/top8s',
        destination: 'https://charlottesville-top8s.fly.dev/',
        permanent: true,
      },
      {
        source: '/cville-top8s',
        destination: 'https://charlottesville-top8s.fly.dev/',
        permanent: true,
      },
    ];
  },
  // Recamán's sequence app is its own Vercel project (McMeans/recamans),
  // built with base /recamans/. Proxy it so it lives at /recamans.
  // RECAMANS_ORIGIN lets the black-box tests point it at a local stub.
  async rewrites() {
    const origin = process.env.RECAMANS_ORIGIN || 'https://recamans.vercel.app';
    return [
      { source: '/recamans', destination: `${origin}/recamans` },
      { source: '/recamans/:path*', destination: `${origin}/recamans/:path*` },
    ];
  },
};

module.exports = nextConfig;
