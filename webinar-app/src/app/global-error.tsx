"use client";

// Last-resort boundary for root-layout render crashes (Sentry recommends it
// so React rendering errors get reported). Renders its own <html>/<body>.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0f172a", color: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 420, textAlign: "center" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
            <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Application error</h1>
            <p style={{ color: "#94a3b8", fontSize: 14, margin: "0 0 8px" }}>
              A critical error occurred. The error has been logged.
            </p>
            {error.digest && (
              <p style={{ color: "#475569", fontSize: 12, fontFamily: "monospace" }}>digest: {error.digest}</p>
            )}
            <button
              onClick={reset}
              style={{
                marginTop: 20,
                background: "#4f46e5",
                color: "#fff",
                border: "none",
                borderRadius: 10,
                padding: "10px 20px",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}