// POST /api/paystack/verify  { reference: "WBH-XXXXXXXXXX" }
// Called right after the Paystack popup closes (and from the pending-ticket
// page's "Check payment status" button). Verifies against the Paystack API
// server-side and confirms the payment if the gateway says success.
import { NextResponse } from "next/server";
import { confirmPaymentByReference, serverConfigOk } from "@/lib/paystack/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json(
      { status: "not_configured", message: "Paystack keys are not set in .env.local yet." },
      { status: 500 }
    );
  }

  const body = (await req.json().catch(() => null)) as { reference?: string } | null;
  const reference = body?.reference;
  if (!reference || typeof reference !== "string" || reference.length > 64) {
    return NextResponse.json({ status: "bad_request" }, { status: 400 });
  }

  const { result, ticketId } = await confirmPaymentByReference(reference);

  return NextResponse.json({
    status: result, // paid | already | not_found | not_paid_yet | failed
    ticketId,
  });
}