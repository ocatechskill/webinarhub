// Transactional email via Resend's REST API (no SDK needed).
// Degrades gracefully: when RESEND_API_KEY is a placeholder, sends are
// skipped with a console warning so the app remains fully testable.

const RESEND_KEY = process.env.RESEND_API_KEY ?? "";
// onboarding@resend.dev is Resend's free test sender — works without domain
// verification but only delivers to the email address on your Resend account.
const EMAIL_FROM = process.env.EMAIL_FROM || "WebinarHub <onboarding@resend.dev>";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export function emailConfigOk(): boolean {
  return RESEND_KEY.startsWith("re_") && !RESEND_KEY.includes("REPLACE");
}

export function ticketLink(ticketId: string): string {
  return `${APP_URL}/t/${ticketId}`;
}

export interface EmailResult {
  ok: boolean;
  id?: string;
  error?: string;
  skipped?: boolean;
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailResult> {
  if (!emailConfigOk()) {
    console.warn(
      `[email] Resend not configured — skipped "${input.subject}" → ${input.to}. ` +
        "Set RESEND_API_KEY in .env.local to enable real sending."
    );
    return { ok: false, skipped: true, error: "email_not_configured" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: EMAIL_FROM, to: [input.to], subject: input.subject, html: input.html }),
      cache: "no-store",
    });
    const json = (await res.json()) as { id?: string; message?: string; name?: string };
    if (!res.ok) {
      return { ok: false, error: json.message ?? json.name ?? `Resend HTTP ${res.status}` };
    }
    return { ok: true, id: json.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Resend request failed." };
  }
}

// ---- Templates (simple, inline-styled HTML) ----

function shell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#0f172a;font-family:Segoe UI,Roboto,Arial,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px dashed #334155;">
      <span style="display:inline-block;background:#4f46e5;color:#fff;font-weight:700;border-radius:8px;padding:4px 10px;">W</span>
      <span style="color:#e2e8f0;font-weight:600;margin-left:8px;">WebinarHub</span>
    </div>
    <div style="padding:24px;">
      <h1 style="color:#f8fafc;font-size:20px;margin:0 0 12px;">${title}</h1>
      ${body}
    </div>
    <div style="padding:16px 24px;border-top:1px solid #334155;color:#64748b;font-size:12px;">
      You received this email because you registered for a WebinarHub event.
    </div>
  </div>
</body></html>`;
}

function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:600;margin:8px 0;">${label}</a>`;
}

export function confirmationEmail(opts: {
  buyerName: string;
  webinarTitle: string;
  startsAt: string; // ISO
  ticketCode: string;
  ticketId: string;
  ticketTypeName: string;
}): string {
  const when = new Date(opts.startsAt).toLocaleString("en-NG", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return shell(
    `🎟️ Your ticket is confirmed, ${opts.buyerName}!`,
    `
    <p style="color:#cbd5e1;font-size:14px;margin:0 0 4px;"><strong style="color:#f8fafc;">${opts.webinarTitle}</strong> — ${opts.ticketTypeName}</p>
    <p style="color:#94a3b8;font-size:14px;margin:0 0 16px;">${when}</p>
    <p style="color:#cbd5e1;font-size:14px;margin:0 0 4px;">Access code:</p>
    <p style="font-family:monospace;font-size:24px;letter-spacing:6px;color:#818cf8;font-weight:700;margin:0 0 16px;">${opts.ticketCode}</p>
    ${button(ticketLink(opts.ticketId), "Open my ticket →")}
    <p style="color:#64748b;font-size:12px;margin:12px 0 0;">Keep this link private — it's your entry pass. The lobby opens 15 minutes before the start, and we'll remind you by email 1 hour before.</p>`
  );
}

export function replayEmail(opts: {
  buyerName: string;
  webinarTitle: string;
  ticketId: string;
}): string {
  return shell(
    `📼 Missed it? The replay is ready`,
    `
    <p style="color:#cbd5e1;font-size:14px;margin:0 0 12px;">Hi ${opts.buyerName}, <strong style="color:#f8fafc;">${opts.webinarTitle}</strong> has ended. The replay is available from your ticket page for the next <strong style="color:#f8fafc;">90 days</strong>.</p>
    ${button(ticketLink(opts.ticketId), "Watch the replay →")}
    <p style="color:#64748b;font-size:12px;margin:12px 0 0;">Your ticket link works the same as before — no new signup needed.</p>`
  );
}

export function reminderEmail(opts: {
  buyerName: string;
  webinarTitle: string;
  startsAt: string;
  ticketId: string;
}): string {
  const when = new Date(opts.startsAt).toLocaleString("en-NG", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return shell(
    `⏰ Starting soon: ${opts.webinarTitle}`,
    `
    <p style="color:#cbd5e1;font-size:14px;margin:0 0 12px;">Hi ${opts.buyerName}, your webinar starts at <strong style="color:#f8fafc;">${when}</strong>. The lobby opens 15 minutes earlier.</p>
    ${button(ticketLink(opts.ticketId), "Join the lobby →")}
    <p style="color:#64748b;font-size:12px;margin:12px 0 0;">Have your access code ready — it's on your ticket page.</p>`
  );
}