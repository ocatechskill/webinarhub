// POST /api/email/confirmation  { ticketId: uuid }
// Sends the ticket-confirmation email (free or paid) via Resend.
// Called fire-and-forget by the client right after a ticket is claimed or a
// payment is confirmed. Idempotent: the email_events unique index allows only
// one 'sent' confirmation per ticket, so repeat calls are harmless.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/paystack/server";
import { confirmationEmail, emailConfigOk, sendEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { ticketId?: string } | null;
  const ticketId = body?.ticketId;
  if (!ticketId || typeof ticketId !== "string") {
    return NextResponse.json({ ok: false, error: "ticketId required." }, { status: 400 });
  }

  let db;
  try {
    db = adminClient();
  } catch {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured." },
      { status: 500 }
    );
  }

  // Load ticket + webinar + ticket type (service role — buyers aren't logged in)
  const { data: ticket } = await db
    .from("tickets")
    .select("id, buyer_name, buyer_email, code, ticket_type_id, webinars(title, starts_at, slug), ticket_types(name)")
    .eq("id", ticketId)
    .maybeSingle();

  if (!ticket) {
    return NextResponse.json({ ok: false, error: "Ticket not found." }, { status: 404 });
  }
  // Only send for tickets that are actually confirmed
  const { data: row } = await db.from("tickets").select("status").eq("id", ticketId).maybeSingle();
  if (row?.status !== "valid") {
    return NextResponse.json({ ok: true, skipped: true, reason: `ticket_${row?.status ?? "unknown"}` });
  }

  // Dedupe: already sent?
  const { data: existing } = await db
    .from("email_events")
    .select("id")
    .eq("ticket_id", ticketId)
    .eq("type", "confirmation")
    .eq("status", "sent")
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ ok: true, skipped: true, reason: "already_sent" });
  }

  if (!emailConfigOk()) {
    return NextResponse.json({
      ok: false,
      skipped: true,
      error: "email_not_configured",
      hint: "Set RESEND_API_KEY in .env.local to enable real emails.",
    });
  }

  const webinar = ticket.webinars as unknown as { title: string; starts_at: string } | null;
  const tt = ticket.ticket_types as unknown as { name: string } | null;

  const result = await sendEmail({
    to: ticket.buyer_email,
    subject: `🎟️ Your ticket for ${webinar?.title ?? "the webinar"} is confirmed`,
    html: confirmationEmail({
      buyerName: ticket.buyer_name,
      webinarTitle: webinar?.title ?? "the webinar",
      startsAt: webinar?.starts_at ?? new Date().toISOString(),
      ticketCode: ticket.code,
      ticketId: ticket.id,
      ticketTypeName: tt?.name ?? "General Admission",
    }),
  });

  if (result.ok) {
    await db.from("email_events").insert({
      ticket_id: ticket.id,
      type: "confirmation",
      provider: "resend",
      status: "sent",
    });
    return NextResponse.json({ ok: true, id: result.id });
  }

  return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
}