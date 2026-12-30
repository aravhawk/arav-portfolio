import type { NextConfig } from 'next';
import { posthogRewrites } from './src/lib/posthog';
import { REDIRECT_HOSTS, SITE_URL } from './src/lib/site';

/* arav.pro is the canonical host. These are a backup for the registrar
   redirect: any request that reaches this deployment on an old or www host
   is sent to the same path on arav.pro with a permanent (308) redirect.
   The address and the hosts live in src/lib/site.ts and nowhere else. */

const nextConfig: NextConfig = {
  transpilePackages: ['next-mdx-remote'],
  agentRules: false,
  turbopack: {
    rules: {
      '*.ts': {
        condition: { path: /src\/water\/shaders\/[^/]+\.ts$/ },
        loaders: ['./scripts/shader-loader.mts'],
      },
    },
  },
  /* Pictures are served as AVIF where the browser takes it, WebP otherwise. The scenes' stills ask for the higher
     quality (still-pictures.tsx): at the default their snow and ice lose their grain. */
  images: { formats: ['image/avif', 'image/webp'], qualities: [75, 85, 90] },
  /* PostHog's API ends some paths in a slash; a redirect would break them. */
  skipTrailingSlashRedirect: true,
  // Preserve the original query encoding on the aravhawk.com redirect.
  skipProxyUrlNormalize: true,
  async redirects() {
    return [
      ...REDIRECT_HOSTS.map((host) => ({
        source: '/:path*',
        has: [{ type: 'host' as const, value: host }],
        destination: `${SITE_URL}/:path*`,
        permanent: true,
      })),
      // The flight was built at this address before it became the home page.
      // Keep the original path on aravhawk.com until its host redirect in src/proxy.ts.
      {
        source: '/flight',
        missing: [{ type: 'host', value: 'aravhawk\\.com' }],
        destination: '/',
        permanent: true,
      },
    ];
  },
  /* PostHog, first party: the SDK talks to /rime on this host and these pass it on to PostHog's US hosts
     (src/lib/posthog.ts), so blockers that list PostHog's own hosts or the usual /ingest paths do not drop it. */
  async rewrites() {
    return posthogRewrites();
  },
};

export default nextConfig;
