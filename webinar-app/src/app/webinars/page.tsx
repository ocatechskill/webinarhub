"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { ensureOrg, listTickets, listWebinars } from "@/lib/store";
import type { Organization, Webinar } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Dashboard() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [org, setOrg] = useState<Organization | null>(null);
  const [webinars, setWebinars] = useState<Webinar[]>([]);
  const [ticketCount, setTicketCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const o = await ensureOrg();
        setOrg(o);
        const [ws, ts] = await Promise.all([listWebinars(o.id), listTickets()]);
        setWebinars(ws);
        setTicketCount(ts.length);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load dashboard.");
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  if (!ready || !user) return null;

  const published = webinars.filter((w) => w.status === "published").length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white">Your webinars</h1>
          <p className="mt-1 text-sm text-slate-400">
            {org?.name ?? "…"} · {published}/10 published this month (free-tier cap)
          </p>
        </div>
        <Link
          href="/webinars/new"
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
        >
          + New webinar
        </Link>
      </div>

      {error && (
        <p className="mb-6 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          {error}
        </p>
      )}

      {/* Stats */}
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {[
          { label: "Total webinars", value: webinars.length },
          { label: "Published", value: published },
          { label: "Tickets issued", value: ticketCount },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">{s.label}</p>
            <p className="mt-1 text-3xl font-bold text-white">{loading ? "…" : s.value}</p>
          </div>
        ))}
      </div>

      {/* List */}
      {!loading && webinars.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">
          No webinars yet.{" "}
          <Link href="/webinars/new" className="text-indigo-400 hover:underline">
            Create your first one →
          </Link>
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 text-left text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Webinar</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Starts</th>
                <th className="px-4 py-3 font-medium">Tickets sold</th>
                <th className="px-4 py-3 font-medium">Views</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-950">
              {webinars.map((w) => {
                const sold = w.ticketTypes.reduce((a, t) => a + t.sold, 0);
                return (
                  <tr key={w.id} className="hover:bg-slate-900/60">
                    <td className="px-4 py-3">
                      <Link href={`/webinars/${w.id}`} className="font-medium text-white hover:text-indigo-300">
                        {w.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatWhen(w.startsAt)}</td>
                    <td className="px-4 py-3 text-slate-300">{sold}</td>
                    <td className="px-4 py-3 text-slate-400">{w.viewCount}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/webinars/${w.id}/edit`} className="text-indigo-400 hover:underline">
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}