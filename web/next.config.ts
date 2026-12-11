import type { NextConfig } from "next";

// Applied to every response. No script-src/style-src CSP yet: Next.js inlines
// scripts, so a strict policy needs nonces. These directives are safe without them.
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // A case's private manage link carries its token in the path: never send it on as a referrer.
      // Listed last so it overrides the site-wide Referrer-Policy.
      { source: '/:locale/cases/manage/:token', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
    ]
  },
  cacheComponents: true,
  // false: with partial prefetching on, notFound() pages are sent with status 200 (soft 404).
  partialPrefetching: false,
  experimental: {
    // The database is remote (Supabase, Seoul). Building every page at once opened
    // dozens of connections; some were reset and pages hit the "use cache" timeout.
    // Fewer pages in flight per worker, and a retry for the odd dropped connection.
    staticGenerationMaxConcurrency: 2,
    staticGenerationRetryCount: 3,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
