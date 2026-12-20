import { withSentryConfig } from "@sentry/nextjs";

const isDev = process.env.NODE_ENV !== "production";

// CSP per IMPLEMENTATION_PLAN.md §9 — allows: Next inline scripts, Paystack
// inline checkout (script + frames), Supabase (REST + realtime wss), YouTube
// embeds, Sentry. Dev needs 'unsafe-eval' for HMR. Nonce-based CSP is a
// post-launch hardening item (requires middleware instrumentation).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://js.paystack.co https://*.supabase.co`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "frame-src 'self' https://www.youtube.com https://youtube.com https://*.paystack.com https://*.paystack.co",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.paystack.co https://js.paystack.co https://*.sentry.io https://*.ingest.sentry.io",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      // Supabase Storage cover images
      { protocol: "https", hostname: "*.supabase.co" },
    ],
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

// Sentry build integration. Without SENTRY_AUTH_TOKEN it is a silent no-op
// (source-map upload disabled); runtime capture is DSN-gated in the configs.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: !process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  disableLogger: true,
  automaticVercelMonitors: false,
});