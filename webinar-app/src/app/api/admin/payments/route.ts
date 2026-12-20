// GET /api/admin/payments
// Platform-wide payments ledger for admins.
// Gate: caller must be authenticated AND their email listed in ADMIN_EMAILS
// (comma-separated, in .env.local). Reads use the service-role client, so
// RLS doesn't restrict rows — the env allowlist is the access control.
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { adminClient, serverConfigOk } from "@/lib/paystack/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function GET(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json({ error: "payments_not_configured" }, { status: 500 });
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const userClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  const email = userData.user?.email?.toLowerCase();
  if (userError || !email || !adminEmails().includes(email)) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const db = adminClient();
  const { data: rows, error } = await db
    .from("payments")
    .select(
      "id, reference, paystack_id, amount_kobo, currency, channel, status, buyer_name, buyer_email, ticket_id, paid_at, created_at, webinars(title, slug, orgs(name))"
    )
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Stats + estimated Paystack fees (local NGN rate: 1.5% + ₦100, waived under
  // ₦2,500, capped at ₦2,000 — international cards would be 3.9% + ₦100).
  let gmvKobo = 0;
  let feeKobo = 0;
  const counts: Record<string, number> = { pending: 0, paid: 0, failed: 0, refunded: 0, abandoned: 0 };
  const payments = (rows ?? []).map((r: Record<string, unknown>) => {
    const status = String(r.status);
    counts[status] = (counts[status] ?? 0) + 1;
    const amount = Number(r.amount_kobo);
    if (status === "paid") {
      gmvKobo += amount;
      const naira = amount / 100;
      let fee = naira < 2500 ? naira * 0.015 : naira * 0.015 + 100;
      fee = Math.min(fee, 2000);
      feeKobo += Math.round(fee * 100);
    }
    const webinar = r.webinars as { title?: string; slug?: string; orgs?: { name?: string } } | null;
    return {
      id: r.id,
      reference: r.reference,
      paystackId: r.paystack_id,
      amountKobo: amount,
      currency: r.currency,
      channel: r.channel,
      status,
      buyerName: r.buyer_name,
      buyerEmail: r.buyer_email,
      ticketId: r.ticket_id,
      paidAt: r.paid_at,
      createdAt: r.created_at,
      webinarTitle: webinar?.title ?? "—",
      webinarSlug: webinar?.slug ?? "",
      orgName: webinar?.orgs?.name ?? "—",
    };
  });

  const finalized = counts.paid + counts.failed + counts.refunded + counts.abandoned;
  return NextResponse.json({
    payments,
    stats: {
      gmvKobo,
      feeKobo,
      counts,
      successRate: finalized > 0 ? counts.paid / finalized : null,
    },
  });
}