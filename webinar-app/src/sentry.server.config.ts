// Sentry server SDK (API routes) — no-op until SENTRY_DSN is a real DSN.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.SENTRY_DSN;

if (dsn && dsn.startsWith("http") && !dsn.includes("REPLACE")) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0.1,
  });
}