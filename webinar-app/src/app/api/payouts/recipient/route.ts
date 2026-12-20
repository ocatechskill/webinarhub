// POST /api/payouts/recipient  { accountNumber, bankCode, accountName }
// Organizer-only: resolves a Nigerian bank account via Paystack and stores
// it as the org's verified payout recipient.
import { NextResponse } from "next/server";
import { adminClient, serverConfigOk } from "@/lib/paystack/server";
import { authenticate, callerOrg, registerRecipient } from "@/lib/payouts/server";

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

  const body = (await req.json().catch(() => null)) as {
    accountNumber?: string;
    bankCode?: string;
    accountName?: string;
  } | null;

  const accountNumber = (body?.accountNumber ?? "").trim();
  const bankCode = (body?.bankCode ?? "").trim();
  const accountName = (body?.accountName ?? "").trim();

  if (!/^\d{10}$/.test(accountNumber)) {
    return NextResponse.json({ ok: false, error: "Account number must be 10 digits." }, { status: 400 });
  }
  if (!bankCode) {
    return NextResponse.json({ ok: false, error: "Pick your bank." }, { status: 400 });
  }
  if (accountName.length < 3) {
    return NextResponse.json({ ok: false, error: "Enter the account holder's full name." }, { status: 400 });
  }

  try {
    const db = adminClient();
    const org = await callerOrg(db, auth.userId);
    if (!org) {
      return NextResponse.json({ ok: false, error: "No organization found for your account." }, { status: 400 });
    }
    const recipient = await registerRecipient({
      orgId: org.id,
      accountNumber,
      bankCode,
      accountName,
    });
    return NextResponse.json({ ok: true, recipient });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Account verification failed." },
      { status: 400 }
    );
  }
}