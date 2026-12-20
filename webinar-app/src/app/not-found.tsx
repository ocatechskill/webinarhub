import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-indigo-500/10 text-3xl">🔍</div>
      <h1 className="text-2xl font-bold text-white">Page not found</h1>
      <p className="mt-2 text-sm text-slate-400">
        This webinar page doesn&apos;t exist, or the webinar isn&apos;t published yet.
      </p>
      <Link
        href="/"
        className="mt-6 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
      >
        ← Back home
      </Link>
    </div>
  );
}