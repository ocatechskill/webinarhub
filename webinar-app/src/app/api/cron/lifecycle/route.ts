// GET|POST /api/cron/lifecycle
// Automatic webinar status transitions + replay emails. Runs every 15 min
// (vercel.json cron; GitHub-Actions fallback documented in PHASE3_PLAN.md).
//
// Rules:
//   published AND starts_at <= now            → live
//   (published|live) AND now > start+duration → ended
//   on transition to ended                    → replay email to all valid
//                                               tickets (deduped via
//                                               email_events type='replay')
//
// Manual overrides (organizer dropdown on the detail page) are respected:
// webinars set to 'live'/'ended' by hand are never auto-flipped back.
//
// Protected by CRON_SECRET (Authorization: Bearer <secret>) — same pattern
// as /api/cron/reminders.
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/paystack/server";
import { emailConfigOk, replayEmail, sendEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function sendReplayEmails(
  db: any,
  w: { id: string; title: string }
): Promise<{ sent: number; skipped: number }> {
  const { data: tickets } = await db
    .from("tickets")
    .select("id, buyer_name, buyer_email")
    .eq("webinar_id", w.id)
    .eq("status", "valid");
  if (!tickets || tickets.length === 0) return { sent: 0, skipped: 0 };

  const { data: evts } = await db
    .from("email_events")
    .select("ticket_id")
    .eq("type", "replay")
    .eq("status", "sent")
    .in("ticket_id", tickets.map((t: any) => t.id));
  const alreadySent = new Set((evts ?? []).map((e: any) => e.ticket_id));

  let sent = 0;
  let skipped = 0;
  for (const t of tickets) {
    if (alreadySent.has(t.id)) {
      skipped += 1;
      continue;
    }
    const result = await sendEmail({
      to: t.buyer_email,
      subject: `📼 Replay is live: ${w.title}`,
      html: replayEmail({ buyerName: t.buyer_name, webinarTitle: w.title, ticketId: t.id }),
    });
    if (result.ok) {
      await db.from("email_events").insert({
        ticket_id: t.id,
        type: "replay",
        provider: "resend",
        status: "sent",
      });
      sent += 1;
    } else {
      skipped += 1;
      if (result.error === "email_not_configured") break; // don't hammer — bail out
    }
  }
  return { sent, skipped };
}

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

  const now = Date.now();
  const summary = {
    wentLive: 0,
    ended: 0,
    replayEmailsSent: 0,
    replayEmailsSkipped: 0,
    emailConfigured: emailConfigOk(),
  };

  // Candidates: anything published/live whose start time has arrived.
  const { data: candidates, error } = await db
    .from("webinars")
    .select("id, title, starts_at, duration_min, status")
    .in("status", ["published", "live"])
    .lte("starts_at", new Date(now).toISOString());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  for (const w of candidates ?? []) {
    const start = new Date(w.starts_at).getTime();
    const end = start + w.duration_min * 60_000;

    if (now > end) {
      // Fully past → ended (+ replay emails, deduped)
      const { error: uErr } = await db
        .from("webinars")
        .update({ status: "ended" })
        .eq("id", w.id)
        .neq("status", "ended");
      if (!uErr) {
        summary.ended += 1;
        const r = await sendReplayEmails(db, w);
        summary.replayEmailsSent += r.sent;
        summary.replayEmailsSkipped += r.skipped;
      }
    } else if (w.status === "published") {
      // Start time reached, still running window → live
      const { error: uErr } = await db
        .from("webinars")
        .update({ status: "live" })
        .eq("id", w.id)
        .eq("status", "published");
      if (!uErr) summary.wentLive += 1;
    }
  }

  return NextResponse.json(summary);
}

export { handler as GET, handler as POST };