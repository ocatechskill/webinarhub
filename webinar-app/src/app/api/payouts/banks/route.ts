// GET /api/payouts/banks — Nigerian bank list (Paystack /bank, cached 1h).
import { NextResponse } from "next/server";
import { serverConfigOk } from "@/lib/paystack/server";
import { listNigerianBanks } from "@/lib/payouts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!serverConfigOk()) {
    return NextResponse.json(
      { error: "Paystack is not configured (PAYSTACK_SECRET_KEY)." },
      { status: 503 }
    );
  }
  try {
    const banks = await listNigerianBanks();
    return NextResponse.json({ banks });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load banks." },
      { status: 502 }
    );
  }
}