"use client";

// Global error boundary — friendly UI instead of the white screen of death.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-rose-500/10 text-3xl">⚠️</div>
      <h1 className="text-2xl font-bold text-white">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-400">
        The error has been logged. Try again, or go back home.
      </p>
      {error.digest && (
        <p className="mt-2 font-mono text-xs text-slate-600">digest: {error.digest}</p>
      )}
      <div className="mt-6 flex gap-3">
        <button
          onClick={reset}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Try again
        </button>
        <a
          href="/"
          className="rounded-lg border border-slate-700 px-5 py-2.5 text-sm text-slate-300 hover:bg-slate-800"
        >
          Home
        </a>
      </div>
    </div>
  );
}