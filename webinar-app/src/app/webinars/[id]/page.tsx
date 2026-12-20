"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  deleteWebinar,
  getWebinar,
  listPayments,
  listTickets,
  publishWebinar,
  setWebinarStatus,
  unpublishWebinar,
} from "@/lib/store";
import { formatKobo, formatNaira } from "@/lib/format";
import type { Payment, Ticket, Webinar, WebinarStatus } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import LobbyCount from "@/components/LobbyCount";

// Lazy-load Chart.js so it never bloats the ticket-facing pages
const WebinarAnalytics = dynamic(() => import("@/components/WebinarAnalytics"), {
  ssr: false,
  loading: () => (
    <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
      <p className="text-sm text-slate-500">Loading analytics…</p>
    </section>
  ),
});

const channelLabels: Record<string, string> = {
  card: "Card",
  bank: "Bank transfer",
  ussd: "USSD",
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  mobile_money: "Mobile money",
  unknown: "—",
};

export default function WebinarDetailPage() {
  const { user, ready } = useAuth();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!params.id) return;
    try {
      const w = await getWebinar(params.id);
      setWebinar(w ?? null);
      if (w) {
        const [ts, ps] = await Promise.all([listTickets(w.id), listPayments(w.id)]);
        setTickets(ts);
        setPayments(ps);
      }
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

  // Realtime: new-ticket feed (owner sees INSERTs via RLS) → toast + refresh
  useEffect(() => {
    if (!webinar) return;
    const id = webinar.id;
    const ch = supabase
      .channel(`owner:${id}:tickets`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "tickets",
          filter: `webinar_id=eq.${id}`,
        },
        () => {
          setToast("🎟️ New ticket issued!");
          reload();
          setTimeout(() => setToast(null), 4000);
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [webinar?.id, reload]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const paidPayments = payments.filter((p) => p.status === "paid");
  const pendingPayments = payments.filter((p) => p.status === "pending");
  const revenueKobo = paidPayments.reduce((sum, p) => sum + p.amountKobo, 0);
  const paymentByTicket = new Map(payments.filter((p) => p.ticketId).map((p) => [p.ticketId!, p]));

  async function markAttended(ticketId: string) {
    const { error } = await supabase.rpc("mark_attendance", { p_ticket_id: ticketId });
    if (error) {
      alert(error.message);
      return;
    }
    await reload();
  }

  async function handleRefund(payment: Payment) {
    if (!confirm(`Refund ${formatKobo(payment.amountKobo)} to ${payment.buyerEmail}? This cannot be undone.`)) return;
    setRefundingId(payment.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch("/api/paystack/refund", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ paymentId: payment.id }),
      });
      const j = (await r.json()) as { ok: boolean; error?: string };
      if (!j.ok) {
        alert(j.error ?? "Refund failed.");
      }
      await reload();
    } catch {
      alert("Refund request failed. Try again.");
    } finally {
      setRefundingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {/* Realtime toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg border border-indigo-500/40 bg-slate-900 px-4 py-3 text-sm text-indigo-300 shadow-xl">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <StatusBadge status={webinar.status} />
            {/* Manual status override — the lifecycle cron advances published/live
                automatically; anything set here by hand is left alone. */}
            <select
              value={webinar.status}
              onChange={async (e) => {
                await setWebinarStatus(webinar.id, e.target.value as WebinarStatus);
                reload();
              }}
              title="Manual status override"
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300 outline-none focus:border-indigo-500"
            >
              <option value="draft">draft</option>
              <option value="published">published</option>
              <option value="live">live</option>
              <option value="ended">ended</option>
            </select>
            <span className="text-sm text-slate-500">
              {new Date(webinar.startsAt).toLocaleString()}
            </span>
            <LobbyCount
              webinarId={webinar.id}
              startsAt={webinar.startsAt}
              durationMin={webinar.durationMin}
            />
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
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Tickets issued</p>
          <p className="mt-1 text-2xl font-bold text-white">{tickets.filter((t) => t.status !== "refunded").length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Revenue (paid)</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">{formatNaira(revenueKobo / 100)}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Pending payments</p>
          <p className="mt-1 text-2xl font-bold text-amber-400">{pendingPayments.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-sm text-slate-400">Speakers</p>
          <p className="mt-1 text-2xl font-bold text-white">{webinar.speakers.length}</p>
        </div>
      </div>

      {/* Analytics (Phase 3A) */}
      <WebinarAnalytics webinarId={webinar.id} />

      {/* Ticket types */}
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">Ticket types</h2>
        <div className="space-y-2">
          {webinar.ticketTypes.map((tt) => (
            <div key={tt.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-4 py-3 text-sm">
              <span className="text-white">{tt.name}</span>
              <span className="text-slate-400">
                {tt.price === 0 ? "Free" : formatNaira(tt.price)} · {tt.sold}/{tt.capacity} sold
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Issued tickets + payments */}
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">
          Issued tickets ({tickets.length})
          <span className="ml-2 text-sm font-normal text-emerald-400">
            · {tickets.filter((t) => t.attendedAt).length} attended
          </span>
        </h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-slate-500">
            None yet. Share the public page to let people claim tickets.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">Code</th>
                  <th className="pb-2 font-medium">Buyer</th>
                  <th className="pb-2 font-medium">Ticket</th>
                  <th className="pb-2 font-medium">Payment</th>
                  <th className="pb-2 font-medium">Attended</th>
                  <th className="pb-2 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {tickets.map((t) => {
                  const p = paymentByTicket.get(t.id);
                  return (
                    <tr key={t.id}>
                      <td className="py-2 font-mono text-indigo-400">
                        {t.status === "pending" ? "······" : t.code}
                      </td>
                      <td className="py-2">
                        <span className="text-white">{t.buyerName}</span>
                        <br />
                        <span className="text-xs text-slate-500">{t.buyerEmail}</span>
                      </td>
                      <td className="py-2">
                        {t.status === "pending" ? (
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-400">
                            ⏳ Pending
                          </span>
                        ) : t.status === "refunded" ? (
                          <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-xs text-slate-400">
                            ↩️ Refunded
                          </span>
                        ) : (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-400">
                            ✓ Valid
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-slate-400">
                        {p ? (
                          p.status === "paid" ? (
                            <span>
                              {formatKobo(p.amountKobo)} · {channelLabels[p.channel ?? "unknown"]}
                            </span>
                          ) : p.status === "pending" ? (
                            <span className="text-amber-400">
                              {formatKobo(p.amountKobo)} pending
                            </span>
                          ) : (
                            <span className="capitalize text-slate-500">{p.status}</span>
                          )
                        ) : (
                          <span className="text-slate-600">Free</span>
                        )}
                      </td>
                      <td className="py-2">
                        {t.attendedAt ? (
                          <span className="text-xs text-emerald-400" title={t.attendedSource ?? ""}>
                            ✓ {new Date(t.attendedAt).toLocaleDateString()}
                          </span>
                        ) : t.status === "valid" ? (
                          <button
                            onClick={() => markAttended(t.id)}
                            className="text-xs text-indigo-400 hover:underline"
                          >
                            Mark
                          </button>
                        ) : (
                          <span className="text-xs text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {p?.status === "paid" && (
                          <button
                            onClick={() => handleRefund(p)}
                            disabled={refundingId === p.id}
                            className="mr-3 text-rose-400 hover:underline disabled:opacity-50"
                          >
                            {refundingId === p.id ? "Refunding…" : "Refund"}
                          </button>
                        )}
                        <Link href={`/t/${t.id}`} className="text-indigo-400 hover:underline">
                          View →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Danger zone */}
      <section className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-6">
        <h2 className="mb-2 font-semibold text-rose-400">Danger zone</h2>
        <p className="mb-3 text-sm text-slate-400">
          Deleting a webinar also removes its speakers, ticket types, tickets and payment records. Refunds
          should be issued before deleting. This cannot be undone.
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