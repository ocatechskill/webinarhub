// Paystack webhook receiver.
// Point your Paystack dashboard webhook (or ngrok/Vercel URL) at:
//   POST /api/paystack/webhook
// Signature: x-paystack-signature = HMAC-SHA512(raw body, PAYSTACK_SECRET_KEY)
import { NextResponse } from "next/server";
import {
  adminClient,
  confirmPaymentByReference,
  serverConfigOk,
  verifyWebhookSignature,
} from "@/lib/paystack/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json({ error: "payments_not_configured" }, { status: 500 });
  }

  const raw = await req.text();
  const signature = req.headers.get("x-paystack-signature");
  if (!verifyWebhookSignature(raw, signature)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let event: {
    event?: string;
    data?: {
      reference?: string;
      transferCode?: string;
      reason?: string;
      transaction?: { id?: number };
    };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  try {
    const name = event.event ?? "";

    if (name === "charge.success" && event.data?.reference) {
      await confirmPaymentByReference(event.data.reference);
    } else if ((name === "transfer.success" || name === "transfer.failed") && event.data?.reference) {
      // Organizer payout status updates (Phase 5A). Our `reference` (PAY-…)
      // is echoed back by Paystack on the transfer object.
      const db = adminClient();
      const { data: payout } = await db
        .from("payouts")
        .select("id, status")
        .eq("reference", event.data.reference)
        .maybeSingle();
      if (payout && payout.status !== "paid" && payout.status !== "failed") {
        if (name === "transfer.success") {
          await db
            .from("payouts")
            .update({
              status: "paid",
              paid_at: new Date().toISOString(),
              ...(event.data.transferCode
                ? { paystack_transfer_code: String(event.data.transferCode) }
                : {}),
            })
            .eq("id", payout.id);
        } else {
          await db
            .from("payouts")
            .update({
              status: "failed",
              failure_reason: event.data.reason ?? "Transfer failed at Paystack.",
            })
            .eq("id", payout.id);
        }
      }
    } else if (name === "refund.processed") {
      // Refund initiated elsewhere (Paystack dashboard / our refund route already
      // updated locally). Keep state consistent if this arrives first.
      const txId = event.data?.transaction?.id;
      if (txId) {
        const db = adminClient();
        const { data: pay } = await db
          .from("payments")
          .select("id, ticket_id, ticket_type_id")
          .eq("paystack_id", txId)
          .maybeSingle();
        if (pay) {
          await db.from("payments").update({ status: "refunded" }).eq("id", pay.id).neq("status", "refunded");
          if (pay.ticket_id) {
            await db.from("tickets").update({ status: "refunded" }).eq("id", pay.ticket_id);
          }
          const { data: tt } = await db
            .from("ticket_types")
            .select("sold")
            .eq("id", pay.ticket_type_id)
            .maybeSingle();
          if (tt && tt.sold > 0) {
            await db.from("ticket_types").update({ sold: tt.sold - 1 }).eq("id", pay.ticket_type_id);
          }
        }
      }
    }
  } catch (e) {
    // Log but still 200 — a retry storm helps nobody; reconciliation cron is the safety net.
    console.error("[paystack-webhook] processing error:", e);
  }

  return NextResponse.json({ received: true });
}