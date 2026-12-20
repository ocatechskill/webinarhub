"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { deleteWebinar, getWebinar, listTickets, publishWebinar, unpublishWebinar } from "@/lib/store";
import type { Ticket, Webinar } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";

export default function WebinarDetailPage() {
  const { user, ready } = useAuth();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!params.id) return;
    try {
      const w = await getWebinar(params.id);
      setWebinar(w ?? null);
      if (w) setTickets(await listTickets(w.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load webinar.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  useEffect(() => {
    reload();
  }, [reload]);

  if (!ready || !user) return null;

  if (loading) {
    return <div className="mx-auto max-w-3xl px-4 py-24 text-center text-slate-500">Loading…</div>;
  }

  if (!webinar) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center text-slate-400">
        {error ?? "Webinar not found."}{" "}
        <button onClick={() => router.push("/webinars")} className="text-indigo-400 hover:underline">
          Back to dashboard
        </button>
      </div>
    );
  }

  const revenue = tickets.reduce((sum, t) => {
    const tt = webinar.ticketTypes.find((x) => x.id === t.ticketTypeId);
    return sum + (tt?.price ?? 0);
  }, 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-3">
            <StatusBadge status={webinar.status} />
            <span className="text-sm text-slate-500">
              {new Date(webinar.startsAt).toLocaleString()}
            </span>
          </div>
          <h1 className="text-3xl font-bold text-white">{webinar.title}</h1>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/webinars/${webinar.id}/edit`}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Edit
          </Link>
          {webinar.status === "published" ? (
            <button
              onClick={async () => {
                await unpublishWebinar(webinar.id);
                reload();
              }}
              className="rounded-lg border border-amber-500/40 px-4 py-2 text-sm text-amber-400 hover:bg-amber-500/10"
            >
              Unpublish
            </button>
          ) : (
            <button
              onClick={async () => {
                await publishWebinar(webinar.id);
                reload();
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Publish
            </button>
          )}
        </div>
      </div>

      {/* Public link */}
      <div className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <p className="text-xs uppercase tracking-wide text-slate-500">Public page</p>
        <div className="mt-1 flex items-center justify-between gap-3">
          <code className="truncate text-indigo-400">/w/{webinar.slug}</code>
          <Link href={`/w/${webinar.slug}`} className="shrink-0 text-sm text-indigo-400 hover:underline">
            Open →
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Tickets issued</p>
          <p className="mt-1 text-2xl font-bold text-white">{tickets.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Revenue (demo)</p>
          <p className="mt-1 text-2xl font-bold text-white">${revenue.toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Speakers</p>
          <p className="mt-1 text-2xl font-bold text-white">{webinar.speakers.length}</p>
        </div>
      </div>

      {/* Ticket types */}
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">Ticket types</h2>
        <div className="space-y-2">
          {webinar.ticketTypes.map((tt) => (
            <div key={tt.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-4 py-3 text-sm">
              <span className="text-white">{tt.name}</span>
              <span className="text-slate-400">
                {tt.price === 0 ? "Free" : `$${tt.price}`} · {tt.sold}/{tt.capacity} sold
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Issued tickets */}
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">Issued tickets ({tickets.length})</h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-slate-500">
            None yet. Share the public page to let people claim tickets.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="pb-2 font-medium">Code</th>
                <th className="pb-2 font-medium">Buyer</th>
                <th className="pb-2 font-medium">Email</th>
                <th className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 font-mono text-indigo-400">{t.code}</td>
                  <td className="py-2 text-white">{t.buyerName}</td>
                  <td className="py-2 text-slate-400">{t.buyerEmail}</td>
                  <td className="py-2 text-right">
                    <Link href={`/t/${t.id}`} className="text-indigo-400 hover:underline">
                      View ticket →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Danger zone */}
      <section className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-6">
        <h2 className="mb-2 font-semibold text-rose-400">Danger zone</h2>
        <p className="mb-3 text-sm text-slate-400">
          Deleting a webinar also removes its speakers, ticket types and issued tickets. This cannot be undone.
        </p>
        <button
          onClick={async () => {
            if (confirm(`Delete "${webinar.title}" and all its tickets?`)) {
              await deleteWebinar(webinar.id);
              router.push("/webinars");
            }
          }}
          className="rounded-lg border border-rose-500/40 px-4 py-2 text-sm text-rose-400 hover:bg-rose-500/10"
        >
          Delete webinar
        </button>
      </section>
    </div>
  );
}