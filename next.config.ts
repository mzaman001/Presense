import path from "node:path";
import type { NextConfig } from "next";
// The service worker is built and served by src/app/serwist/[path]/route.ts;
// withSerwist only keeps esbuild out of the server bundle.
import { withSerwist } from "@serwist/turbopack";
import { withSentryConfig } from "@sentry/nextjs/config";

const sentryRelease =
  process.env.SENTRY_RELEASE ||
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
  "development";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    // The app's own pages need the microphone for voice capture;
    // an empty microphone allowlist denied it even after the user allowed it.
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  devIndicators: {
    position: "top-right",
  },
  // Memoises components and hooks at build time, so a parent re-render
  // doesn't re-render children whose props haven't changed. The Babel
  // plugin, not the experimental Rust port: CI's budget build is webpack,
  // which the Rust port doesn't support.
  reactCompiler: true,
  experimental: {
    // app/global-not-found.tsx: a missing address gets a page of its own, so
    // no other page carries the 404 screen (app/not-found.tsx is sent with
    // every page).
    globalNotFound: true,
    // Keeps a visited page's server payload for a minute, so going back to a
    // tab is instant instead of waiting on the server behind a skeleton
    // (Do 650-730 ms -> ~155 ms on a throttled phone). What it shows isn't
    // stale: every view reads its rows from the TanStack Query cache first,
    // which edits and Realtime keep current and which outlives this (5 min).
    // Sign-out does a full page load, which drops it.
    staleTimes: { dynamic: 60 },
    // Turbopack's on-disk caches are on by default in Next 16.3 and reused a
    // stale compile of globals.css: production (Vercel restores .next/cache
    // into each build) shipped new components with the previous stylesheet,
    // and `next dev` kept serving old CSS across restarts until
    // .next/dev/cache was deleted. Correct CSS matters more than warm starts.
    turbopackFileSystemCacheForBuild: false,
    turbopackFileSystemCacheForDev: false,
    optimizePackageImports: [
      "lucide-react",
      "framer-motion",
      "date-fns",
      "@dnd-kit/core",
      "@base-ui/react",
    ],
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  compiler: {
    removeConsole: { exclude: ["error"] },
  },
  // In the browser, "pino" is a small stand-in with the same API
  // (src/lib/pino-browser.ts); the server keeps real pino. The webpack hook
  // below does the same for the ANALYZE build CI's budget measures.
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        pino: path.resolve(process.cwd(), "src/lib/pino-browser.ts"),
      };
    }
    return config;
  },
  turbopack: {
    resolveAlias: {
      pino: { browser: "./src/lib/pino-browser.ts" },
    },
    rules: {
      // Strip Sentry's tracing code from the browser bundle only; the server
      // keeps tracing. See scripts/turbopack/sentry-no-tracing-loader.cjs.
      "*.{js,mjs}": {
        condition: {
          all: [
            "browser",
            { path: /node_modules[\\/]@sentry/ },
            { content: /__SENTRY_TRACING__/ },
          ],
        },
        loaders: [
          path.resolve(
            process.cwd(),
            "scripts/turbopack/sentry-no-tracing-loader.cjs",
          ),
        ],
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

import withBundleAnalyzer from "@next/bundle-analyzer";

const analyze = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

export default withSentryConfig(analyze(withSerwist(nextConfig)), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  release: { name: sentryRelease },
  silent: !process.env.CI,
  // In the browser Sentry is for error capture only, not performance tracing
  // (see instrumentation-client.ts — no tracesSampleRate/tracesSampler).
  // Without stripping, @sentry/nextjs bundles browserTracingIntegration into
  // the client build regardless. This option only reaches webpack builds
  // (ANALYZE=true); `next build` uses Turbopack, where the turbopack.rules
  // entry above does the same for the browser bundle.
  webpack: {
    treeshake: { removeTracing: true },
  },
});
