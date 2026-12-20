"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import {
  ensureOrg,
  getMyRecipient,
  getOrganizerEarnings,
  listMyPayouts,
} from "@/lib/store";
import { formatKobo, formatNaira } from "@/lib/format";
import type { OrganizerEarnings, OrganizerRecipient, Payout } from "@/lib/types";

const MIN_PAYOUT_NAIRA = 5000;

const statusStyles: Record<string, string> = {
  paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  processing: "border-indigo-500/30 bg-indigo-500/10 text-indigo-400",
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  failed: "border-rose-500/30 bg-rose-500/10 text-rose-400",
};

export default function PayoutsPage() {
  const { user, ready } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [earnings, setEarnings] = useState<OrganizerEarnings | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [recipient, setRecipient] = useState<OrganizerRecipient | null>(null);
  const [banks, setBanks] = useState<{ code: string; name: string }[]>([]);

  // Bank registration form
  const [accountName, setAccountName] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [registering, setRegistering] = useState(false);
  const [regMsg, setRegMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  // Payout request form
  const [amountNaira, setAmountNaira] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [reqMsg, setReqMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  useEffect(() => {
    if (ready && !user) router.replace("/auth/login");
  }, [ready, user, router]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const org = await ensureOrg();
      const [e, p, r] = await Promise.all([
        getOrganizerEarnings(org.id),
        listMyPayouts(),
        getMyRecipient(org.id),
      ]);
      setEarnings(e);
      setPayouts(p);
      setRecipient(r);
      setAmountNaira((prev) => prev || String(Math.floor(e.availableKobo / 100)));
      // Bank list is optional UI sugar — fail silently if Paystack isn't configured
      fetch("/api/payouts/banks")
        .then((res) => (res.ok ? res.json() : null))
        .then((j) => j?.banks && setBanks(j.banks))
        .catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load payouts.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  async function authHeader(): Promise<Record<string, string>> {
    const { data: { session } } = await supabase.auth.getSession();
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token}`,
    };
  }

  async function submitBank(e: React.FormEvent) {
    e.preventDefault();
    setRegistering(true);
    setRegMsg(null);
    try {
      const res = await fetch("/api/payouts/recipient", {
        method: "POST",
        headers: await authHeader(),
        body: JSON.stringify({ accountName: accountName.trim(), bankCode, accountNumber: accountNumber.trim() }),
      });
      const j = await res.json();
      if (!j.ok) {
        setRegMsg({ kind: "error", text: j.error ?? "Verification failed." });
        return;
      }
      setRegMsg({
        kind: "ok",
        text: `✓ Verified: ${j.recipient.accountName} — ${j.recipient.bankName} (****${j.recipient.accountLast4})`,
      });
      setAccountNumber("");
      await load();
    } catch {
      setRegMsg({ kind: "error", text: "Network error — try again." });
    } finally {
      setRegistering(false);
    }
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setRequesting(true);
    setReqMsg(null);
    try {
      const naira = Number(amountNaira);
      if (!Number.isFinite(naira) || naira <= 0) {
        setReqMsg({ kind: "error", text: "Enter a valid amount." });
        return;
      }
      const res = await fetch("/api/payouts/request", {
        method: "POST",
        headers: await authHeader(),
        body: JSON.stringify({ amountKobo: Math.round(naira * 100) }),
      });
      const j = await res.json();
      if (!j.ok) {
        setReqMsg({ kind: "error", text: j.error ?? "Request failed." });
        return;
      }
      setReqMsg({ kind: "ok", text: "✓ Payout requested — the platform admin will review and pay it." });
      await load();
    } catch {
      setReqMsg({ kind: "error", text: "Network error — try again." });
    } finally {
      setRequesting(false);
    }
  }

  if (!ready || !user) return null;

  const inputCls =
    "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-indigo-500";
  const availableNaira = earnings ? Math.floor(earnings.availableKobo / 100) : 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-bold text-white">Payouts</h1>
      <p className="mt-1 text-sm text-slate-400">
        Your earnings from paid tickets, minus refunds and estimated Paystack fees. Minimum payout:{" "}
        {formatNaira(MIN_PAYOUT_NAIRA)}.
      </p>

      {error && (
        <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-8 text-slate-500">Loading…</p>
      ) : (
        <>
          {/* Balance cards */}
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
              <p className="text-sm text-slate-400">Available</p>
              <p className="mt-1 text-3xl font-bold text-emerald-400">
                {formatNaira(availableNaira)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-sm text-slate-400">Pending / processing</p>
              <p className="mt-1 text-3xl font-bold text-amber-400">
                {formatNaira((earnings?.pendingPayoutKobo ?? 0) / 100)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-sm text-slate-400">Paid out</p>
              <p className="mt-1 text-3xl font-bold text-white">
                {formatNaira((earnings?.paidOutKobo ?? 0) / 100)}
              </p>
            </div>
          </div>

          {/* Earnings breakdown */}
          {earnings && earnings.byWebinar.length > 0 && (
            <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="mb-4 font-semibold text-white">Earnings by webinar</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-slate-500">
                    <tr>
                      <th className="pb-2 font-medium">Webinar</th>
                      <th className="pb-2 font-medium">Tickets</th>
                      <th className="pb-2 font-medium">Gross</th>
                      <th className="pb-2 font-medium">Refunded</th>
                      <th className="pb-2 font-medium">Est. fees</th>
                      <th className="pb-2 font-medium">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {earnings.byWebinar.map((w) => (
                      <tr key={w.webinarId}>
                        <td className="py-2 text-white">{w.title}</td>
                        <td className="py-2 text-slate-400">{w.tickets}</td>
                        <td className="py-2 text-slate-300">{formatKobo(w.paidKobo)}</td>
                        <td className="py-2 text-slate-500">
                          {w.refundedKobo > 0 ? `−${formatKobo(w.refundedKobo)}` : "—"}
                        </td>
                        <td className="py-2 text-slate-500">
                          {w.feeKobo > 0 ? `−${formatKobo(w.feeKobo)}` : "—"}
                        </td>
                        <td className="py-2 font-medium text-emerald-400">{formatKobo(w.netKobo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-600">
                Fee estimates assume the local NGN rate (1.5% + ₦100, capped ₦2,000). Final figures are
                reconciled against the platform ledger.
              </p>
            </section>
          )}

          {/* Bank account */}
          <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="mb-4 font-semibold text-white">Bank account</h2>
            {recipient?.verified ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3">
                <div>
                  <p className="font-medium text-white">{recipient.accountName}</p>
                  <p className="text-sm text-slate-400">
                    {recipient.bankName} · ••••{recipient.accountLast4}
                  </p>
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-400">
                  ✓ Verified
                </span>
              </div>
            ) : (
              <form onSubmit={submitBank} className="space-y-4">
                <p className="text-sm text-slate-400">
                  Add the Nigerian bank account where you want payouts to land. Paystack verifies the
                  account name instantly.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm text-slate-300">Account holder name</label>
                    <input
                      required
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      className={inputCls}
                      placeholder="As it appears on your bank account"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm text-slate-300">Bank</label>
                    <select
                      required
                      value={bankCode}
                      onChange={(e) => setBankCode(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">
                        {banks.length > 0 ? "Select your bank…" : "Loading banks… (Paystack key needed)"}
                      </option>
                      {banks.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-sm text-slate-300">Account number (10 digits)</label>
                    <input
                      required
                      inputMode="numeric"
                      pattern="\d{10}"
                      maxLength={10}
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ""))}
                      className={inputCls}
                      placeholder="0123456789"
                    />
                  </div>
                </div>
                {regMsg && (
                  <p
                    className={`rounded-lg px-3 py-2 text-sm ${
                      regMsg.kind === "ok"
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        : "border border-rose-500/30 bg-rose-500/10 text-rose-400"
                    }`}
                  >
                    {regMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={registering || banks.length === 0}
                  className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {registering ? "Verifying…" : "Verify account"}
                </button>
              </form>
            )}
          </section>

          {/* Request payout */}
          <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="mb-4 font-semibold text-white">Request a payout</h2>
            {availableNaira < MIN_PAYOUT_NAIRA ? (
              <p className="text-sm text-slate-500">
                You need at least {formatNaira(MIN_PAYOUT_NAIRA)} available to request a payout.
                {availableNaira > 0 && ` Current balance: ${formatNaira(availableNaira)}.`}
              </p>
            ) : (
              <form onSubmit={submitRequest} className="space-y-4">
                <div className="max-w-xs">
                  <label className="mb-1 block text-sm text-slate-300">Amount (₦)</label>
                  <input
                    required
                    type="number"
                    min={MIN_PAYOUT_NAIRA}
                    max={availableNaira}
                    value={amountNaira}
                    onChange={(e) => setAmountNaira(e.target.value)}
                    className={inputCls}
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Available: {formatNaira(availableNaira)}
                  </p>
                </div>
                {reqMsg && (
                  <p
                    className={`rounded-lg px-3 py-2 text-sm ${
                      reqMsg.kind === "ok"
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                        : "border border-rose-500/30 bg-rose-500/10 text-rose-400"
                    }`}
                  >
                    {reqMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={requesting || !recipient?.verified}
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {requesting ? "Requesting…" : `Request payout${recipient?.verified ? "" : " (verify bank account first)"}`}
                </button>
              </form>
            )}
          </section>

          {/* History */}
          <section className="mt-8 rounded-xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="mb-4 font-semibold text-white">Payout history</h2>
            {payouts.length === 0 ? (
              <p className="text-sm text-slate-500">No payout requests yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-slate-500">
                    <tr>
                      <th className="pb-2 font-medium">Amount</th>
                      <th className="pb-2 font-medium">Status</th>
                      <th className="pb-2 font-medium">Requested</th>
                      <th className="pb-2 font-medium">Paid</th>
                      <th className="pb-2 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {payouts.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 font-medium text-white">{formatKobo(p.amountKobo)}</td>
                        <td className="py-2">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs capitalize ${statusStyles[p.status] ?? ""}`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="py-2 text-xs text-slate-500">
                          {new Date(p.requestedAt).toLocaleString()}
                        </td>
                        <td className="py-2 text-xs text-slate-500">
                          {p.paidAt ? new Date(p.paidAt).toLocaleString() : "—"}
                        </td>
                        <td className="max-w-[220px] py-2 text-xs text-slate-500">
                          {p.failureReason ? <span className="text-rose-400">{p.failureReason}</span> : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}