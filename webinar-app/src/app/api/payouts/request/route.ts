// POST /api/payouts/request  { amountKobo }
// Organizer-only: validates and creates a pending payout request
// (all checks live in the request_payout RPC: minimum, recipient, balance).
import { NextResponse } from "next/server";
import { adminClient, serverConfigOk } from "@/lib/paystack/server";
import { authenticate, callerOrg } from "@/lib/payouts/server";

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

  const body = (await req.json().catch(() => null)) as { amountKobo?: number } | null;
  const amountKobo = Math.round(Number(body?.amountKobo ?? 0));
  if (!Number.isFinite(amountKobo) || amountKobo <= 0) {
    return NextResponse.json({ ok: false, error: "Invalid amount." }, { status: 400 });
  }

  try {
    const db = adminClient();
    const org = await callerOrg(db, auth.userId);
    if (!org) {
      return NextResponse.json({ ok: false, error: "No organization found." }, { status: 400 });
    }

    // Call the RPC as the authenticated user (ownership is enforced inside
    // via auth.uid()). The caller's JWT rides as a global request header so
    // PostgREST resolves it for the security-definer function.
    const { createClient } = await import("@supabase/supabase-js");
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const userClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }
    );
    const { data, error } = await userClient.rpc("request_payout", {
      p_org_id: org.id,
      p_amount_kobo: amountKobo,
    });
    if (error) {
      const code = error.message.replace(/"/g, "").trim();
      const messages: Record<string, string> = {
        BELOW_MINIMUM: "Minimum payout is ₦5,000.",
        NO_RECIPIENT: "Add and verify your bank account first.",
        NO_BALANCE: "No available balance to pay out.",
        EXCEEDS_BALANCE: "Amount exceeds your available balance.",
        NOT_AUTHORIZED: "Not authorized for this organization.",
      };
      return NextResponse.json({ ok: false, error: messages[code] ?? error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, payout: data });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Request failed." },
      { status: 400 }
    );
  }
}