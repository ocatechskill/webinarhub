"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function Navbar() {
  const { user, ready, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // Hide navbar on auth pages and the public ticket page
  if (pathname?.startsWith("/auth") || pathname?.startsWith("/t/")) return null;

  return (
    <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur sticky top-0 z-50">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold text-white">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-indigo-600 text-sm font-bold">
            W
          </span>
          WebinarHub
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          {user && (
            <>
              <Link href="/webinars" className="text-slate-300 hover:text-white">
                Dashboard
              </Link>
              <Link href="/webinars/new" className="text-slate-300 hover:text-white">
                New Webinar
              </Link>
              <Link href="/payouts" className="text-slate-300 hover:text-white">
                Payouts
              </Link>
              {(process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? "")
                .split(",")
                .map((e) => e.trim().toLowerCase())
                .includes(user.email.toLowerCase()) && (
                <Link href="/admin" className="text-amber-400 hover:text-amber-300">
                  Admin
                </Link>
              )}
            </>
          )}
          {!ready ? null : user ? (
            <>
              <span className="hidden text-slate-500 sm:inline">{user.email}</span>
              <button
                onClick={async () => {
                  await logout();
                  router.push("/");
                }}
                className="rounded-md border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/auth/login" className="text-slate-300 hover:text-white">
                Log in
              </Link>
              <Link
                href="/auth/register"
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-500"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}