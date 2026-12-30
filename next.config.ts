import type { NextConfig } from 'next';

/**
 * Extra hostnames allowed to open the dev server, for sharing it through a tunnel (ngrok, cloudflared). Set DEV_ORIGINS to a comma-separated list of
 * exact hostnames, for example DEV_ORIGINS=my-name.ngrok-free.dev npm run dev. Empty by default and only used by `next dev`.
 */
const devOrigins = (process.env.DEV_ORIGINS ?? '').split(',').map(h => h.trim()).filter(Boolean);

/** A separate build folder for the end-to-end tests' own dev server (npm run test:e2e sets NEXT_DIST_DIR=.next-e2e), so it never touches the .next a dev server on :3000 uses. Unset: Next's default. */
const distDir = process.env.NEXT_DIST_DIR?.trim();

const nextConfig: NextConfig = {
  ...(distDir ? { distDir } : {}),
  poweredByHeader: false,
  // Crawlers get <link rel="canonical"> and the robots meta inside <head> instead of streamed into <body> after it. Search Console reported
  // "Duplicate without user-selected canonical" for /artists/<slug>?from=<id> although the canonical was there, only late in the body.
  // Browsers keep streaming metadata. This replaces Next's default bot list, so it has to cover Google, Bing, and the social link-preview scrapers.
  htmlLimitedBots: /bot|crawl|spider|slurp|google|bing|yandex|duckduck|baidu|facebookexternalhit|facebot|meta-external|twitter|slack|whatsapp|telegram|linkedin|pinterest|discord|embedly|preview|lighthouse|inspection/i,
  ...(devOrigins.length ? { allowedDevOrigins: devOrigins } : {}),
  output: process.env.DOCKER_BUILD === '1' ? 'standalone' : undefined,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      { source: '/api/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
      // The Christmas still has the version in its name, so browsers and the CDN may keep it for a year: a repeat visitor sees the room at once.
      { source: '/christmas/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
};

export default nextConfig;
