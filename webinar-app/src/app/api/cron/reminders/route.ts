// GET|POST /api/cron/reminders
// Sends "starting in ~1 hour" reminder emails to valid-ticket holders of
// published webinars whose start time falls inside the next 70 minutes.
// Protected by CRON_SECRET (Authorization: Bearer <secret>).
//
// Production scheduling options (all $0):
//   1. Vercel Cron (vercel.json) — set CRON_SECRET in Vercel env and add the
//      header to the cron config, or verify via the secret check below.
//   2. GitHub Actions schedule (free on public repos) — curl this endpoint
//      every 15 minutes with the bearer token.
//   3. Manual trigger for testing:
//      curl -H "Authorization: Bearer local-dev-secret" http://localhost:3000/api/cron/reminders
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/paystack/server";
import { emailConfigOk, reminderEmail, sendEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MIN = 70; // fires for webinars starting within this many minutes

async function handler(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!secret || secret.includes("REPLACE") || token !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let db;
  try {
    db = adminClient();
  } catch {
    return NextResponse.json({ error: "supabase_not_configured" }, { status: 500 });
  }

  const now = new Date();
  const windowEnd = new Date(now.getTime() + WINDOW_MIN * 60_000);

  const { data: webinars, error } = await db
    .from("webinars")
    .select("id, title, starts_at")
    .eq("status", "published")
    .gte("starts_at", now.toISOString())
    .lte("starts_at", windowEnd.toISOString());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const summary = { webinars: webinars?.length ?? 0, sent: 0, skipped: 0, emailConfigured: emailConfigOk() };

  for (const w of webinars ?? []) {
    const { data: tickets } = await db
      .from("tickets")
      .select("id, buyer_name, buyer_email")
      .eq("webinar_id", w.id)
      .eq("status", "valid");
    if (!tickets || tickets.length === 0) continue;

    const { data: evts } = await db
      .from("email_events")
      .select("ticket_id")
      .eq("type", "reminder")
      .eq("status", "sent")
      .in("ticket_id", tickets.map((t) => t.id));
    const alreadySent = new Set((evts ?? []).map((e: { ticket_id: string }) => e.ticket_id));

    for (const t of tickets) {
      if (alreadySent.has(t.id)) {
        summary.skipped += 1;
        continue;
      }
      const result = await sendEmail({
        to: t.buyer_email,
        subject: `⏰ Starting soon: ${w.title}`,
        html: reminderEmail({
          buyerName: t.buyer_name,
          webinarTitle: w.title,
          startsAt: w.starts_at,
          ticketId: t.id,
        }),
      });
      if (result.ok) {
        await db.from("email_events").insert({
          ticket_id: t.id,
          type: "reminder",
          provider: "resend",
          status: "sent",
        });
        summary.sent += 1;
      } else {
        summary.skipped += 1;
        if (result.error === "email_not_configured") break; // don't hammer — bail out
      }
    }
  }

  return NextResponse.json(summary);
}

export { handler as GET, handler as POST };