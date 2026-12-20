// GET /api/admin/payouts — platform-wide payout queue for admins
// (same ADMIN_EMAILS allowlist as /api/admin/payments).
import { NextResponse } from "next/server";
import { adminClient, serverConfigOk } from "@/lib/paystack/server";
import { authenticate, isAdminEmail } from "@/lib/payouts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json({ error: "payments_not_configured" }, { status: 500 });
  }
  const auth = await authenticate(req);
  if (!auth) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  if (!isAdminEmail(auth.email)) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const db = adminClient();
  const { data, error } = await db
    .from("payouts")
    .select("*, orgs(name)")
    .order("requested_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const payouts = (data ?? []).map((r: Record<string, unknown>) => ({
    id: r.id,
    orgId: r.org_id,
    amountKobo: Number(r.amount_kobo),
    status: r.status,
    reference: r.reference,
    paystackTransferCode: r.paystack_transfer_code,
    requestedAt: r.requested_at,
    executedAt: r.executed_at,
    paidAt: r.paid_at,
    failureReason: r.failure_reason,
    orgName: (r.orgs as { name?: string } | null)?.name ?? "—",
  }));

  return NextResponse.json({ payouts });
}