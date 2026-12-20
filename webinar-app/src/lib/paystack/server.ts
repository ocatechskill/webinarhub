// Server-side Paystack + Supabase (service role) helpers.
// Imported ONLY by API route handlers (never from client components).
//
// Env vars required (in .env.local, gitignored):
//   PAYSTACK_SECRET_KEY        sk_test_... / sk_live_...   (server-only!)
//   SUPABASE_SERVICE_ROLE_KEY  bypasses RLS for webhook/verify writes
//   NEXT_PUBLIC_SUPABASE_URL

import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const PS_SECRET = process.env.PAYSTACK_SECRET_KEY ?? "";
const PS_BASE = process.env.PAYSTACK_BASE_URL ?? "https://api.paystack.co";

/** True when every server-side secret needed for payments is configured. */
export function serverConfigOk(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_KEY && PS_SECRET && !PS_SECRET.includes("REPLACE"));
}

let admin: SupabaseClient | null = null;

/** Supabase client using the service-role key (bypasses RLS). Server-only. */
export function adminClient(): SupabaseClient {
  if (!admin) {
    if (!SUPABASE_URL || !SERVICE_KEY) {
      throw new Error("Supabase service role key not configured (SUPABASE_SERVICE_ROLE_KEY).");
    }
    admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Verify the x-paystack-signature header: HMAC-SHA512 hex of the raw body. */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!PS_SECRET || !signature) return false;
  const computed = crypto.createHmac("sha512", PS_SECRET).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface PaystackTxData {
  id: number;
  status: "success" | "failed" | "abandoned" | "ongoing";
  reference: string;
  amount: number;
  currency: string;
  channel?: string;
  paid_at?: string | null;
  [k: string]: unknown;
}

export async function paystackRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!PS_SECRET) throw new Error("PAYSTACK_SECRET_KEY not configured.");
  const res = await fetch(PS_BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${PS_SECRET}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const json = (await res.json()) as { status: boolean; message?: string; data?: T };
  if (!res.ok || !json.status) {
    throw new Error(json.message ?? `Paystack API error (HTTP ${res.status})`);
  }
  return json.data as T;
}

function mapChannel(ch?: string): string {
  switch (ch) {
    case "card":
      return "card";
    case "bank_transfer":
    case "bank":
      return "bank";
    case "ussd":
      return "ussd";
    case "apple_pay":
      return "apple_pay";
    case "google_pay":
      return "google_pay";
    case "mobile_money":
      return "mobile_money";
    default:
      return "unknown";
  }
}

export type ConfirmResult =
  | "paid" // confirmed now by this call
  | "already" // was already confirmed (webhook race / double click)
  | "not_found" // no payment row with that reference
  | "not_paid_yet" // gateway says ongoing or unreachable — keep pending
  | "failed"; // gateway says failed/abandoned

export interface ConfirmOutcome {
  result: ConfirmResult;
  ticketId: string | null;
}

/**
 * Confirm a payment end-to-end:
 * 1. load our pending payments row by reference
 * 2. ask Paystack to verify the transaction (never trust the browser alone)
 * 3. on success: flip payment → paid, ticket pending → valid, increment sold
 * Idempotent: conditional updates mean a concurrent webhook wins safely.
 */
export async function confirmPaymentByReference(reference: string): Promise<ConfirmOutcome> {
  const db = adminClient();

  const { data: pay, error } = await db
    .from("payments")
    .select("*")
    .eq("reference", reference)
    .maybeSingle();
  if (error || !pay) return { result: "not_found", ticketId: null };
  if (pay.status === "paid") return { result: "already", ticketId: pay.ticket_id };
  if (pay.status !== "pending") return { result: "failed", ticketId: pay.ticket_id };

  let tx: PaystackTxData;
  try {
    tx = await paystackRequest<PaystackTxData>(
      `/transaction/verify/${encodeURIComponent(reference)}`
    );
  } catch (e) {
    console.error("[paystack] verify request failed:", e);
    return { result: "not_paid_yet", ticketId: pay.ticket_id };
  }

  if (tx.status !== "success") {
    if (tx.status === "failed" || tx.status === "abandoned") {
      await db.from("payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
      // Nothing was paid — remove the pending ticket so the buyer can retry cleanly.
      if (pay.ticket_id) {
        await db.from("tickets").delete().eq("id", pay.ticket_id).eq("status", "pending");
      }
      return { result: "failed", ticketId: null };
    }
    return { result: "not_paid_yet", ticketId: pay.ticket_id }; // ongoing (e.g. transfer in flight)
  }

  // Gateway confirms success — commit, but only if still pending (webhook may have raced us).
  const { data: updated } = await db
    .from("payments")
    .update({
      status: "paid",
      paystack_id: tx.id,
      channel: mapChannel(tx.channel),
      paid_at: tx.paid_at ?? new Date().toISOString(),
    })
    .eq("reference", reference)
    .eq("status", "pending")
    .select("id, ticket_id, ticket_type_id");

  if (!updated || updated.length === 0) {
    // Webhook already confirmed this payment.
    const { data: row } = await db.from("payments").select("ticket_id").eq("reference", reference).maybeSingle();
    return { result: "already", ticketId: row?.ticket_id ?? null };
  }

  if (updated[0].ticket_id) {
    await db
      .from("tickets")
      .update({ status: "valid" })
      .eq("id", updated[0].ticket_id)
      .eq("status", "pending");
  }

  // Increment sold. Oversell race (two buyers, last seat): we still honour the
  // first verified payment and log the second for the admin refund queue.
  const { data: tt } = await db
    .from("ticket_types")
    .select("sold, capacity, name")
    .eq("id", updated[0].ticket_type_id)
    .maybeSingle();
  if (tt) {
    if (tt.sold >= tt.capacity) {
      console.warn(
        `[paystack] OVERSOLD on ticket_type ${updated[0].ticket_type_id} ("${tt.name}") — ref ${reference} — flag for refund`
      );
    }
    await db.from("ticket_types").update({ sold: tt.sold + 1 }).eq("id", updated[0].ticket_type_id);
  }

  return { result: "paid", ticketId: updated[0].ticket_id };
}

/** Refund a paid transaction (organizer-owned webinars only — caller passes user id). */
export async function refundPayment(
  paymentId: string,
  userId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = adminClient();

  const { data: pay } = await db.from("payments").select("*").eq("id", paymentId).maybeSingle();
  if (!pay) return { ok: false, error: "Payment not found." };
  if (pay.status !== "paid") return { ok: false, error: "Only paid transactions can be refunded." };
  if (!pay.paystack_id) return { ok: false, error: "No Paystack transaction id on record." };

  // Authorization: the caller must own the org that owns the webinar.
  const { data: wb } = await db.from("webinars").select("org_id").eq("id", pay.webinar_id).maybeSingle();
  const { data: org } = await db.from("orgs").select("owner_id").eq("id", wb?.org_id ?? "").maybeSingle();
  if (!org || org.owner_id !== userId) return { ok: false, error: "Not authorized to refund this payment." };

  try {
    await paystackRequest("/refund", {
      method: "POST",
      body: JSON.stringify({ transaction: pay.paystack_id }),
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Refund failed at Paystack." };
  }

  await db.from("payments").update({ status: "refunded" }).eq("id", paymentId);
  if (pay.ticket_id) {
    await db.from("tickets").update({ status: "refunded" }).eq("id", pay.ticket_id);
  }
  const { data: tt } = await db.from("ticket_types").select("sold").eq("id", pay.ticket_type_id).maybeSingle();
  if (tt && tt.sold > 0) {
    await db.from("ticket_types").update({ sold: tt.sold - 1 }).eq("id", pay.ticket_type_id);
  }

  return { ok: true };
}