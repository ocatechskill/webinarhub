"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { formatKobo, formatNaira } from "@/lib/format";
import AdminPayoutQueue, { type AdminPayout } from "@/components/AdminPayoutQueue";

interface LedgerRow {
  id: string;
  reference: string;
  paystackId: number | null;
  amountKobo: number;
  currency: string;
  channel: string | null;
  status: string;
  buyerName: string;
  buyerEmail: string;
  ticketId: string | null;
  paidAt: string | null;
  createdAt: string;
  webinarTitle: string;
  webinarSlug: string;
  orgName: string;
}

interface LedgerStats {
  gmvKobo: number;
  feeKobo: number;
  counts: Record<string, number>;
  successRate: number | null;
}

const statusStyles: Record<string, string> = {
  paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  failed: "border-rose-500/30 bg-rose-500/10 text-rose-400",
  refunded: "border-slate-600 bg-slate-800 text-slate-400",
  abandoned: "border-slate-700 bg-slate-900 text-slate-500",
};

const FILTERS = ["all", "pending", "paid", "failed", "refunded", "abandoned"] as const;

export default function AdminPage() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [stats, setStats] = useState<LedgerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);

  // Payouts tab (Phase 5A)
  const [tab, setTab] = useState<"payments" | "payouts">("payments");
  const [payouts, setPayouts] = useState<AdminPayout[]>([]);
  const [payoutsLoading, setPayoutsLoading] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);

  const isTestMode = (process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY ?? "").includes("test") ||
    (process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY ?? "").includes("REPLACE");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch("/api/admin/payments", {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error ?? `HTTP ${r.status}`);
        return;
      }
      setRows(j.payments);
      setStats(j.stats);
    } catch {
      setError("Failed to load the ledger.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPayouts = useCallback(async () => {
    setPayoutsLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch("/api/admin/payouts", {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (r.ok) {
        const j = await r.json();
        setPayouts(j.payouts ?? []);
      }
    } catch {
      // ledger fetch failure is non-fatal for this tab
    } finally {
      setPayoutsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  useEffect(() => {
    if (user) {
      load();
      loadPayouts();
    }
  }, [user, load, loadPayouts]);

  async function approvePayout(payoutId: string) {
    if (!confirm("Approve this payout and send the Paystack transfer now?")) return;
    setPayingId(payoutId);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch("/api/payouts/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ payoutId }),
      });
      const j = await r.json();
      if (!j.ok) alert(j.error ?? "Approval failed.");
      await loadPayouts();
    } catch {
      alert("Approval request failed.");
    } finally {
      setPayingId(null);
    }
  }

  async function verifyRow(reference: string) {
    setVerifyingRef(reference);
    try {
      const r = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const j = await r.json();
      if (j.status !== "paid" && j.status !== "already") {
        alert(`Paystack says: ${j.status}`);
      }
      await load();
    } catch {
      alert("Verify request failed.");
    } finally {
      setVerifyingRef(null);
    }
  }

  if (!ready || !user) return null;

  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      {/* Mode banner */}
      <div
        className={`mb-6 rounded-lg border px-4 py-2.5 text-sm font-medium ${
          isTestMode
            ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
        }`}
      >
        {isTestMode ? "⚠️ TEST MODE — Paystack test keys in use. No real money moves." : "🟢 LIVE MODE — real transactions."}
      </div>

      {/* Tabs */}
      <div className="mb-6 flex gap-2">
        {(["payments", "payouts"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-4 py-1.5 text-sm capitalize ${
              tab === t
                ? "bg-indigo-600 text-white"
                : "border border-slate-700 text-slate-400 hover:bg-slate-800"
            }`}
          >
            {t}
            {t === "payouts" && payouts.some((p) => p.status === "pending")
              ? ` (${payouts.filter((p) => p.status === "pending").length})`
              : ""}
          </button>
        ))}
      </div>

      {tab === "payouts" && (
        <AdminPayoutQueue
          payouts={payouts}
          loading={payoutsLoading}
          payingId={payingId}
          onApprove={approvePayout}
          onRefresh={loadPayouts}
        />
      )}

      {tab === "payments" && (
      <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-white">Payments ledger</h1>
          <p className="mt-1 text-sm text-slate-400">Platform-wide Paystack transactions ({rows.length} most recent)</p>
        </div>
        <button
          onClick={load}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
        >
          ↻ Refresh
        </button>
      </div>

      {error && (
        <p className="mb-6 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          {error}
        </p>
      )}

      {/* Stats */}
      {stats && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">GMV (paid)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">{formatNaira(stats.gmvKobo / 100)}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Paystack fees (est.)</p>
            <p className="mt-1 text-2xl font-bold text-slate-300">{formatNaira(stats.feeKobo / 100)}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Success rate</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {stats.successRate === null ? "—" : `${Math.round(stats.successRate * 100)}%`}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Pending / Failed</p>
            <p className="mt-1 text-2xl font-bold text-amber-400">
              {stats.counts.pending ?? 0} <span className="text-slate-600">/</span>{" "}
              <span className="text-rose-400">{(stats.counts.failed ?? 0) + (stats.counts.abandoned ?? 0)}</span>
            </p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-sm capitalize ${
              filter === f
                ? "bg-indigo-600 text-white"
                : "border border-slate-700 text-slate-400 hover:bg-slate-800"
            }`}
          >
            {f}
            {f !== "all" && stats ? ` (${stats.counts[f] ?? 0})` : ""}
          </button>
        ))}
      </div>

      {/* Ledger table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Reference</th>
              <th className="px-4 py-3 font-medium">Webinar / Org</th>
              <th className="px-4 py-3 font-medium">Buyer</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Channel</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  Loading ledger…
                </td>
              </tr>
            ) : visible.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  No payments{filter !== "all" ? ` with status "${filter}"` : " yet"}.
                </td>
              </tr>
            ) : (
              visible.map((r) => (
                <tr key={r.id} className="hover:bg-slate-900/60">
                  <td className="px-4 py-3 font-mono text-xs text-indigo-400">{r.reference}</td>
                  <td className="px-4 py-3">
                    <Link href={`/w/${r.webinarSlug}`} className="text-white hover:text-indigo-300">
                      {r.webinarTitle}
                    </Link>
                    <br />
                    <span className="text-xs text-slate-500">{r.orgName}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-300">{r.buyerName}</span>
                    <br />
                    <span className="text-xs text-slate-500">{r.buyerEmail}</span>
                  </td>
                  <td className="px-4 py-3 font-medium text-white">{formatKobo(r.amountKobo)}</td>
                  <td className="px-4 py-3 capitalize text-slate-400">{r.channel ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs capitalize ${statusStyles[r.status] ?? ""}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(r.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.status === "pending" && (
                      <button
                        onClick={() => verifyRow(r.reference)}
                        disabled={verifyingRef === r.reference}
                        className="text-indigo-400 hover:underline disabled:opacity-50"
                      >
                        {verifyingRef === r.reference ? "Verifying…" : "Verify"}
                      </button>
                    )}
                    {r.ticketId && (
                      <Link href={`/t/${r.ticketId}`} className="ml-3 text-slate-400 hover:underline">
                        Ticket →
                      </Link>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Webhook config help */}
      <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-2 font-semibold text-white">Paystack webhook setup</h2>
        <p className="text-sm text-slate-400">
          In production, point your Paystack dashboard webhook at:
        </p>
        <code className="mt-2 block rounded-lg bg-slate-950 px-4 py-2 text-sm text-indigo-400">
          https://YOUR-DEPLOYMENT/api/paystack/webhook
        </code>
        <p className="mt-2 text-sm text-slate-500">
          Events to subscribe: <code className="text-slate-400">charge.success</code>,{" "}
          <code className="text-slate-400">transfer.success</code>,{" "}
          <code className="text-slate-400">refund.processed</code>. Locally, use{" "}
          <code className="text-slate-400">node scripts/simulate-webhook.mjs &lt;reference&gt;</code> instead
          of a tunnel. Signatures are verified with HMAC-SHA512 against your secret key.
        </p>
      </section>
      </>
      )}
    </div>
  );
}