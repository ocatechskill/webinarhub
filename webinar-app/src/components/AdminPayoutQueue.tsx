"use client";

import { formatKobo } from "@/lib/format";

export interface AdminPayout {
  id: string;
  orgId: string;
  amountKobo: number;
  status: "pending" | "processing" | "paid" | "failed";
  reference: string | null;
  paystackTransferCode: string | null;
  requestedAt: string;
  executedAt: string | null;
  paidAt: string | null;
  failureReason: string | null;
  orgName: string;
}

const statusStyles: Record<string, string> = {
  paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  processing: "border-indigo-500/30 bg-indigo-500/10 text-indigo-400",
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-400",
  failed: "border-rose-500/30 bg-rose-500/10 text-rose-400",
};

interface Props {
  payouts: AdminPayout[];
  loading: boolean;
  payingId: string | null;
  onApprove: (payoutId: string) => void;
  onRefresh: () => void;
}

export default function AdminPayoutQueue({ payouts, loading, payingId, onApprove, onRefresh }: Props) {
  const pendingCount = payouts.filter((p) => p.status === "pending").length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-white">Payout queue</h1>
          <p className="mt-1 text-sm text-slate-400">
            {payouts.length} payout{payouts.length === 1 ? "" : "s"} · {pendingCount} awaiting approval
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
        >
          ↻ Refresh
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Organization</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Reference</th>
              <th className="px-4 py-3 font-medium">Requested</th>
              <th className="px-4 py-3 font-medium">Notes</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  Loading payouts…
                </td>
              </tr>
            ) : payouts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No payout requests yet. Organizers request from their /payouts page once they have a
                  verified bank account and available balance.
                </td>
              </tr>
            ) : (
              payouts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-900/60">
                  <td className="px-4 py-3 text-white">{p.orgName}</td>
                  <td className="px-4 py-3 font-medium text-white">{formatKobo(p.amountKobo)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs capitalize ${statusStyles[p.status] ?? ""}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {p.reference ?? "—"}
                    {p.paystackTransferCode && (
                      <>
                        <br />
                        <span className="text-slate-600">{p.paystackTransferCode}</span>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {new Date(p.requestedAt).toLocaleString()}
                  </td>
                  <td className="max-w-[220px] px-4 py-3 text-xs text-slate-500">
                    {p.failureReason
                      ? <span className="text-rose-400">{p.failureReason}</span>
                      : p.paidAt
                        ? `Paid ${new Date(p.paidAt).toLocaleString()}`
                        : "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {p.status === "pending" && (
                      <button
                        onClick={() => onApprove(p.id)}
                        disabled={payingId === p.id}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {payingId === p.id ? "Sending…" : "Approve & Pay"}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs text-slate-600">
        Approving fires a Paystack transfer (source: platform balance). Final status arrives via the{" "}
        <code className="text-slate-500">transfer.success</code> /{" "}
        <code className="text-slate-500">transfer.failed</code> webhooks — the PAY- reference makes
        retries safe.
      </p>
    </div>
  );
}