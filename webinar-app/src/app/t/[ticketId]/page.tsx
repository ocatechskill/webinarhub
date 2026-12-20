"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getPaymentForTicket, getTicket, getWebinar } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { formatKobo } from "@/lib/format";
import { youtubeEmbedUrl } from "@/lib/youtube";
import LobbyCount from "@/components/LobbyCount";
import type { Ticket, TicketPaymentInfo, Webinar } from "@/lib/types";

export default function TicketPage() {
  const params = useParams<{ ticketId: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [payment, setPayment] = useState<TicketPaymentInfo | null>(null);
  const [state, setState] = useState<"loading" | "invalid" | "ready">("loading");
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);
  const [certBusy, setCertBusy] = useState(false);

  // Re-render every 60s so time-window states (lobby opens, stream ends)
  // flip without a manual refresh.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  // Time-window states (null-safe; recomputed on every render/tick).
  // Status-aware: cron flips published→live→ended automatically, organizers
  // can override by hand; the time logic remains the fallback.
  const now = Date.now();
  const startsAt = webinar ? new Date(webinar.startsAt).getTime() : 0;
  const lobbyOpensAt = startsAt - 15 * 60_000;
  const endsAt = webinar ? startsAt + webinar.durationMin * 60_000 : 0;
  const isEnded = !!webinar && (webinar.status === "ended" || now > endsAt);
  const isLiveNow = !!webinar && webinar.status === "live" && !isEnded;
  const inLobby = !!webinar && !isEnded && !isLiveNow && now >= lobbyOpensAt && now <= endsAt;
  const showStream = inLobby || isLiveNow;

  const load = useCallback(async () => {
    const t = params.ticketId ? await getTicket(params.ticketId) : undefined;
    if (!t) {
      setState("invalid");
      return;
    }
    const w = await getWebinar(t.webinarId);
    if (!w) {
      setState("invalid");
      return;
    }
    setTicket(t);
    setWebinar(w);
    if (t.status === "pending") {
      setPayment(await getPaymentForTicket(t.id));
    }
    setState("ready");
  }, [params.ticketId]);

  useEffect(() => {
    load().catch(() => setState("invalid"));
  }, [load]);

  // Attendance auto-ping: while the lobby/stream window is open, mark this
  // ticket attended once per browser session (RPC enforces the window).
  useEffect(() => {
    if (!ticket || ticket.status !== "valid" || !webinar) return;
    if (ticket.attendedAt) return;
    if (!showStream) return;
    const key = `attend-ping:${ticket.id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    (async () => {
      try {
        await supabase.rpc("mark_attendance", { p_ticket_id: ticket.id });
        await load();
      } catch {
        // attendance ping is best-effort; organizer can mark manually
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket?.id, ticket?.status, ticket?.attendedAt, webinar?.id, showStream]);

  async function downloadCertificate() {
    if (!webinar || !ticket) return;
    setCertBusy(true);
    try {
      const { downloadCertificate: gen } = await import("@/components/Certificate");
      await gen({
        attendeeName: ticket.buyerName,
        webinarTitle: webinar.title,
        dateLabel: new Date(webinar.startsAt).toLocaleDateString("en-NG", {
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
        durationMin: webinar.durationMin,
        ticketCode: ticket.code,
      });
    } catch (e) {
      alert(e instanceof Error ? e.message : "Certificate generation failed.");
    } finally {
      setCertBusy(false);
    }
  }

  async function checkPaymentStatus() {
    if (!payment) return;
    setChecking(true);
    setCheckMsg(null);
    try {
      const r = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: payment.reference }),
      });
      const j = (await r.json()) as { status: string };
      if (j.status === "paid" || j.status === "already") {
        await load(); // flips to valid → lobby UI
        return;
      }
      if (j.status === "failed") {
        setCheckMsg("Payment was not completed. You can claim again from the webinar page — no money was taken.");
        await load();
        return;
      }
      setCheckMsg(
        "Still awaiting confirmation. Bank transfers can take a few minutes after the transfer — check back shortly."
      );
    } catch {
      setCheckMsg("Could not reach the server. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  }

  if (state === "loading") {
    return <div className="mx-auto max-w-2xl px-4 py-24 text-center text-slate-500">Loading ticket…</div>;
  }

  if (state === "invalid" || !ticket || !webinar) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-white">Ticket not found</h1>
        <p className="mt-2 text-slate-400">
          This ticket link is invalid, refunded, or has been removed. Check the link in your confirmation email.
        </p>
        <Link href="/" className="mt-6 inline-block text-indigo-400 hover:underline">
          ← Back home
        </Link>
      </div>
    );
  }

  const ticketType = webinar.ticketTypes.find((t) => t.id === ticket.ticketTypeId);
  const isPending = ticket.status === "pending";

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      {/* Ticket card */}
      <div className={`overflow-hidden rounded-2xl border bg-slate-900 ${isPending ? "border-amber-500/40" : "border-slate-800"}`}>
        <div className="border-b border-dashed border-slate-700 p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-slate-500">Admit one</p>
              <h1 className="mt-1 text-xl font-bold text-white">{webinar.title}</h1>
              <p className="mt-1 text-sm text-slate-400">
                {new Date(webinar.startsAt).toLocaleString()} · {ticketType?.name}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-widest text-slate-500">Holder</p>
              <p className="mt-1 text-sm text-white">{ticket.buyerName}</p>
              <p className="text-xs text-slate-500">{ticket.buyerEmail}</p>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between bg-slate-950 px-6 py-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-slate-500">Access code</p>
            <p className={`mt-1 font-mono text-2xl font-bold tracking-[0.3em] ${isPending ? "text-slate-600" : "text-indigo-400"}`}>
              {isPending ? "······" : ticket.code}
            </p>
          </div>
          {isPending ? (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm text-amber-400">
              ⏳ Awaiting payment
            </span>
          ) : (
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-sm text-emerald-400">
              ✓ Valid
            </span>
          )}
        </div>
      </div>

      {/* Pending payment panel */}
      {isPending && (
        <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-6">
          <h2 className="font-semibold text-amber-400">Payment pending</h2>
          <p className="mt-2 text-sm text-slate-300">
            {payment
              ? `We're waiting for ${formatKobo(payment.amountKobo)} to clear (reference ${payment.reference}).`
              : "We're waiting for your payment to clear."}{" "}
            If you paid by card or USSD, confirmation is usually instant. Bank transfers can take a few minutes.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={checkPaymentStatus}
              disabled={checking}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
            >
              {checking ? "Checking…" : "Check payment status"}
            </button>
            <Link href={`/w/${webinar.slug}`} className="text-sm text-indigo-400 hover:underline">
              Back to webinar page
            </Link>
          </div>
          {checkMsg && <p className="mt-3 text-sm text-amber-300">{checkMsg}</p>}
          <p className="mt-3 text-xs text-slate-500">
            Your access code is issued automatically once payment is confirmed.
          </p>
        </div>
      )}

      {/* Lobby / stream area — only for valid tickets */}
      {!isPending && (
        <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="mb-4 font-semibold text-white">
            {isEnded ? "Replay" : isLiveNow ? "Live now" : inLobby ? "You're in the lobby" : "Waiting room"}
          </h2>

          {isEnded ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-6">
              <p className="mb-4 text-center font-medium text-white">
                📼 Replay available for 90 days
              </p>
              {webinar.youtubeVideoId ? (
                <div className="aspect-video overflow-hidden rounded-lg border border-slate-800">
                  <iframe
                    src={youtubeEmbedUrl(webinar.youtubeVideoId, false)}
                    title={`${webinar.title} replay`}
                    className="h-full w-full"
                    allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                </div>
              ) : (
                <p className="text-center text-sm text-slate-500">
                  The organizer hasn&apos;t linked a video for this session yet.
                </p>
              )}
            </div>
          ) : showStream ? (
            <div>
              {isLiveNow ? (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
                  </span>
                  🔴 Live now — enjoy the stream!
                </div>
              ) : (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">
                  <span className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                    </span>
                    Lobby is open — the stream will appear here when the host starts it.
                  </span>
                  <LobbyCount
                    webinarId={webinar.id}
                    startsAt={webinar.startsAt}
                    durationMin={webinar.durationMin}
                    trackAs={ticket.buyerName}
                  />
                </div>
              )}
              {webinar.youtubeVideoId ? (
                <div className="aspect-video overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                  <iframe
                    src={youtubeEmbedUrl(webinar.youtubeVideoId)}
                    title={`${webinar.title} live stream`}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="grid aspect-video place-items-center rounded-lg border border-slate-800 bg-slate-950 text-slate-600">
                  <div className="text-center">
                    <p className="text-3xl">🎥</p>
                    <p className="mt-2 text-sm">No stream linked yet — the organizer adds the YouTube link in webinar settings.</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-8 text-center">
              <p className="text-4xl">🕐</p>
              <p className="mt-3 font-medium text-white">The lobby opens 15 minutes before the start</p>
              <p className="mt-1 text-sm text-slate-500">
                Lobby opens at {new Date(lobbyOpensAt).toLocaleTimeString()} — you&apos;ll also get an email
                reminder 1 hour before (via the reminders cron).
              </p>
            </div>
          )}

          {ticket.attendedAt && (
            <div className="mt-5 flex flex-col items-center gap-1 border-t border-slate-800 pt-4">
              <button
                onClick={downloadCertificate}
                disabled={certBusy}
                className="rounded-lg border border-indigo-500/40 px-5 py-2.5 text-sm font-medium text-indigo-300 hover:bg-indigo-500/10 disabled:opacity-50"
              >
                {certBusy ? "Generating PDF…" : "⬇ Download attendance certificate (PDF)"}
              </button>
              <p className="text-xs text-slate-600">
                Marked attended {new Date(ticket.attendedAt).toLocaleString()}
                {ticket.attendedSource === "organizer" ? " (by organizer)" : ""}
              </p>
            </div>
          )}
        </div>
      )}

      <p className="mt-6 text-center text-xs text-slate-600">
        This is your personal ticket link — treat it like a password. In production it is emailed to you and
        gated by a signed token.
      </p>
    </div>
  );
}