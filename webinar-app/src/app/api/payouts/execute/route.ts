// POST /api/payouts/execute  { payoutId }
// Admin-only: fires the Paystack transfer for an approved pending payout.
// Idempotent: the pending→processing claim is atomic; the PAY- reference
// makes retries safe. Statuses finalize via transfer.success/failed webhooks.
import { NextResponse } from "next/server";
import { serverConfigOk } from "@/lib/paystack/server";
import { authenticate, executePayout, isAdminEmail } from "@/lib/payouts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json({ ok: false, error: "payments_not_configured" }, { status: 500 });
  }
  const auth = await authenticate(req);
  if (!auth) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }
  if (!isAdminEmail(auth.email)) {
    return NextResponse.json({ ok: false, error: "Not authorized." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { payoutId?: string } | null;
  if (!body?.payoutId) {
    return NextResponse.json({ ok: false, error: "payoutId required." }, { status: 400 });
  }

  const result = await executePayout(body.payoutId);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}