// Server-side payout helpers (Paystack Transfer API + service-role Supabase).
// Imported only by API route handlers.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { adminClient, paystackRequest } from "@/lib/paystack/server";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Minimum payout: ₦5,000 (mirrored in the request_payout RPC). */
export const PAYOUT_MIN_KOBO = 500_000;

/** Estimated Paystack LOCAL fee for an amount in kobo.
 *  1.5% + ₦100 (₦100 waived under ₦2,500), capped at ₦2,000.
 *  International cards would be 3.9% + ₦100 — estimates assume local. */
export function estimateFeeKobo(amountKobo: number): number {
  const naira = amountKobo / 100;
  const fee = naira < 2500 ? naira * 0.015 : Math.min(naira * 0.015 + 100, 2000);
  return Math.round(fee * 100);
}

/** Authenticate a request via the caller's Supabase access token. */
export async function authenticate(
  req: Request
): Promise<{ userId: string; email: string } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { userId: data.user.id, email: data.user.email ?? "" };
}

/** Platform-admin allowlist check (same env as /admin). */
export function isAdminEmail(email: string): boolean {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

/** The caller's first org (MVP: one org per user). */
export async function callerOrg(
  db: SupabaseClient,
  userId: string
): Promise<{ id: string; name: string } | null> {
  const { data } = await db
    .from("orgs")
    .select("id, name")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
}

// ---- Bank list (cached 1h) ----

let banksCache: { at: number; banks: { code: string; name: string }[] } | null = null;

export async function listNigerianBanks(): Promise<{ code: string; name: string }[]> {
  if (banksCache && Date.now() - banksCache.at < 3_600_000) return banksCache.banks;
  const data = await paystackRequest<any[]>("/bank?perPage=100");
  const banks = (Array.isArray(data) ? data : [])
    .map((b) => ({ code: String(b.code ?? b.id ?? ""), name: String(b.name ?? "") }))
    .filter((b) => b.code && b.name);
  banksCache = { at: Date.now(), banks };
  return banks;
}

// ---- Recipient registration ----

export interface RecipientResult {
  recipientCode: string;
  accountName: string;
  bankName: string;
  accountLast4: string;
}

/** Resolve a Nigerian bank account via Paystack and store it for the org. */
export async function registerRecipient(opts: {
  orgId: string;
  accountNumber: string;
  bankCode: string;
  accountName: string;
}): Promise<RecipientResult> {
  const db = adminClient();

  const data = await paystackRequest<any>("/transfer/recipient", {
    method: "POST",
    body: JSON.stringify({
      type: "nuban",
      name: opts.accountName,
      account_number: opts.accountNumber,
      bank_code: opts.bankCode,
      currency: "NGN",
    }),
  });

  const recipientCode: string = String(data.recipient_code ?? data.id ?? "");
  if (!recipientCode) throw new Error("Paystack did not return a recipient code.");
  const resolvedName: string = data.details?.account_name ?? opts.accountName;

  const banks = await listNigerianBanks().catch(() => [] as { code: string; name: string }[]);
  const bankName =
    data.details?.bank?.name ??
    banks.find((b) => b.code === opts.bankCode)?.name ??
    opts.bankCode;

  const { error } = await db.from("organizer_recipients").upsert(
    {
      org_id: opts.orgId,
      recipient_code: recipientCode,
      bank_name: bankName,
      account_last4: opts.accountNumber.slice(-4),
      account_name: resolvedName,
      verified: Boolean(data.details?.account_name),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "org_id" }
  );
  if (error) throw new Error(error.message);

  return {
    recipientCode,
    accountName: resolvedName,
    bankName,
    accountLast4: opts.accountNumber.slice(-4),
  };
}

// ---- Payout execution (admin-approved) ----

export async function executePayout(
  payoutId: string
): Promise<{ ok: true; transferCode?: string } | { ok: false; error: string }> {
  const db = adminClient();

  const { data: payout } = await db.from("payouts").select("*").eq("id", payoutId).maybeSingle();
  if (!payout) return { ok: false, error: "Payout not found." };
  if (payout.status !== "pending") {
    return { ok: false, error: `Payout is already ${payout.status}.` };
  }

  const { data: recipient } = await db
    .from("organizer_recipients")
    .select("*")
    .eq("org_id", payout.org_id)
    .maybeSingle();
  if (!recipient || !recipient.verified) {
    return { ok: false, error: "Organizer has no verified bank account on file." };
  }

  // Stable idempotency reference per payout
  const reference =
    payout.reference ?? `PAY-${String(payout.id).replace(/-/g, "").slice(0, 16).toUpperCase()}`;

  // Atomic claim: only one caller can move pending → processing
  const { data: claimed } = await db
    .from("payouts")
    .update({ status: "processing", reference, executed_at: new Date().toISOString() })
    .eq("id", payoutId)
    .eq("status", "pending")
    .select("id");
  if (!claimed || claimed.length === 0) {
    return { ok: false, error: "Payout was already being processed." };
  }

  try {
    const tx = await paystackRequest<any>("/transfer", {
      method: "POST",
      body: JSON.stringify({
        source: "balance",
        reason: "WebinarHub organizer payout",
        amount: payout.amount_kobo,
        recipient: recipient.recipient_code,
        reference,
      }),
    });
    await db
      .from("payouts")
      .update({ paystack_transfer_code: String(tx.transferCode ?? tx.id ?? "") })
      .eq("id", payoutId);
    return { ok: true, transferCode: tx.transferCode };
  } catch (e) {
    // Revert to pending so an admin can retry; keep the reason for display.
    await db
      .from("payouts")
      .update({
        status: "pending",
        failure_reason: e instanceof Error ? e.message : "Transfer API error",
      })
      .eq("id", payoutId);
    return { ok: false, error: e instanceof Error ? e.message : "Transfer failed at Paystack." };
  }
}