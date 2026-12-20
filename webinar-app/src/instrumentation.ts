// Next.js instrumentation hook — initializes the Sentry server SDK in the
// Node.js runtime (API routes, server components).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
}