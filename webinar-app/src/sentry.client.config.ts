// Sentry browser SDK — no-op until NEXT_PUBLIC_SENTRY_DSN is a real DSN.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn && dsn.startsWith("http") && !dsn.includes("REPLACE")) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    // Free tier: keep sampling low
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
  });
}