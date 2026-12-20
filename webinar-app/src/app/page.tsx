"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { listWebinars } from "@/lib/store";
import { formatNaira } from "@/lib/format";
import type { Webinar } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Home() {
  const [featured, setFeatured] = useState<Webinar[]>([]);

  useEffect(() => {
    (async () => {
      const all = await listWebinars();
      setFeatured(
        all
          .filter((w) => w.status === "published")
          .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))
          .slice(0, 3)
      );
    })().catch(() => setFeatured([]));
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 py-20 text-center">
        <p className="mx-auto mb-4 w-fit rounded-full border border-indigo-500/30 bg-indigo-500/10 px-4 py-1 text-sm text-indigo-300">
          $0 infrastructure · Free-tier first
        </p>
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-6xl">
          Run multi-webinar events with{" "}
          <span className="bg-gradient-to-r from-indigo-400 to-violet-400 bg-clip-text text-transparent">
            ticketing built in
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400">
          Create webinars, add speakers, sell or give away tickets, and stream live —
          all managed from one dashboard on completely free infrastructure.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link
            href="/auth/register"
            className="rounded-lg bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-500"
          >
            Create your first webinar
          </Link>
          <Link
            href="/auth/login"
            className="rounded-lg border border-slate-700 px-6 py-3 font-medium text-slate-300 hover:bg-slate-800"
          >
            Log in (demo account)
          </Link>
        </div>
      </section>

      {/* Features */}
      <section className="border-y border-slate-800 bg-slate-900/40">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:grid-cols-3">
          {[
            {
              title: "Organizer dashboard",
              body: "Draft, publish and manage every webinar, speaker and ticket type from one place.",
            },
            {
              title: "Ticketing & gates",
              body: "Free or paid ticket types with capacity limits, unique codes and private viewer links.",
            },
            {
              title: "Live & replay",
              body: "Live countdown, lobby page, YouTube-powered streaming and 90-day replay access.",
            },
          ].map((f) => (
            <div key={f.title} className="rounded-xl border border-slate-800 bg-slate-900 p-6">
              <h3 className="font-semibold text-white">{f.title}</h3>
              <p className="mt-2 text-sm text-slate-400">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Upcoming webinars */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="mb-6 flex items-end justify-between">
          <h2 className="text-2xl font-bold text-white">Upcoming webinars</h2>
          <span className="text-sm text-slate-500">{featured.length} published</span>
        </div>
        {featured.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">
            No published webinars yet.{" "}
            <Link href="/auth/register" className="text-indigo-400 hover:underline">
              Create one →
            </Link>
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((w) => {
              const cheapest = Math.min(...w.ticketTypes.map((t) => t.price));
              return (
                <Link
                  key={w.id}
                  href={`/w/${w.slug}`}
                  className="group overflow-hidden rounded-xl border border-slate-800 bg-slate-900 transition hover:border-indigo-500/50"
                >
                  {w.coverImage && (
                    <Image
                      src={w.coverImage}
                      alt=""
                      width={400}
                      height={160}
                      className="h-28 w-full object-cover"
                    />
                  )}
                  <div className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <StatusBadge status={w.status} />
                    <span className="text-xs text-slate-500">{formatWhen(w.startsAt)}</span>
                  </div>
                  <h3 className="font-semibold text-white group-hover:text-indigo-300">{w.title}</h3>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-400">{w.description}</p>
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="text-slate-500">
                      {w.speakers.length} speaker{w.speakers.length === 1 ? "" : "s"}
                    </span>
                    <span className="font-medium text-indigo-400">
                      {cheapest === 0 ? "Free" : `From ${formatNaira(cheapest)}`}
                    </span>
                  </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800 py-8 text-center text-sm text-slate-600">
        WebinarHub — planned &amp; built on free-tier infrastructure.{" "}
        <Link href="/limits" className="text-slate-500 underline hover:text-slate-300">
          Free-tier limits
        </Link>{" "}
        ·{" "}
        <a
          href="https://github.com/ocatechskill/webinarhub"
          className="text-slate-500 underline hover:text-slate-300"
          target="_blank"
          rel="noreferrer"
        >
          Source
        </a>
      </footer>
    </div>
  );
}