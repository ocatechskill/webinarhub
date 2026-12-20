// POST /api/paystack/refund  { paymentId: uuid }
// Organizer-only (ownership checked server-side). Refunds via Paystack API,
// then flips payment → refunded, ticket → refunded, decrements sold.
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { refundPayment, serverConfigOk } from "@/lib/paystack/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!serverConfigOk()) {
    return NextResponse.json({ ok: false, error: "payments_not_configured" }, { status: 500 });
  }

  // Authenticate the caller with their Supabase access token.
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return NextResponse.json({ ok: false, error: "Not authenticated." }, { status: 401 });
  }
  const userClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json({ ok: false, error: "Invalid session." }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { paymentId?: string } | null;
  if (!body?.paymentId) {
    return NextResponse.json({ ok: false, error: "paymentId required." }, { status: 400 });
  }

  const result = await refundPayment(body.paymentId, userData.user.id);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }
  return NextResponse.json(result);
}