"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getTicket, getWebinar } from "@/lib/store";
import type { Ticket, Webinar } from "@/lib/types";

export default function TicketPage() {
  const params = useParams<{ ticketId: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [state, setState] = useState<"loading" | "invalid" | "ready">("loading");

  useEffect(() => {
    (async () => {
      const t = params.ticketId ? await getTicket(params.ticketId) : undefined;
      if (!t || t.status !== "valid") {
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
      setState("ready");
    })().catch(() => setState("invalid"));
  }, [params.ticketId]);

  if (state === "loading") {
    return <div className="mx-auto max-w-2xl px-4 py-24 text-center text-slate-500">Loading ticket…</div>;
  }

  if (state === "invalid" || !ticket || !webinar) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-white">Ticket not found</h1>
        <p className="mt-2 text-slate-400">
          This ticket link is invalid or has been refunded. Check the link in your confirmation email.
        </p>
        <Link href="/" className="mt-6 inline-block text-indigo-400 hover:underline">
          ← Back home
        </Link>
      </div>
    );
  }

  const startsAt = new Date(webinar.startsAt).getTime();
  const now = Date.now();
  const lobbyOpensAt = startsAt - 15 * 60_000; // lobby opens 15 min before
  const endsAt = startsAt + webinar.durationMin * 60_000;
  const inLobby = now >= lobbyOpensAt && now <= endsAt;
  const isPast = now > endsAt;

  const ticketType = webinar.ticketTypes.find((t) => t.id === ticket.ticketTypeId);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      {/* Ticket card */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="border-b border-dashed border-slate-700 bg-slate-900 p-6">
          <div className="flex items-start justify-between">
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
            <p className="mt-1 font-mono text-2xl font-bold tracking-[0.3em] text-indigo-400">{ticket.code}</p>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-sm text-emerald-400">
            ✓ Valid
          </span>
        </div>
      </div>

      {/* Lobby / stream area */}
      <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 font-semibold text-white">
          {isPast ? "Replay" : inLobby ? "You're in the lobby" : "Waiting room"}
        </h2>

        {isPast ? (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-8 text-center">
            <p className="text-4xl">📼</p>
            <p className="mt-3 font-medium text-white">Replay available for 90 days</p>
            <p className="mt-1 text-sm text-slate-500">
              Phase 2 wires the YouTube VOD here automatically after the stream ends.
            </p>
          </div>
        ) : inLobby ? (
          <div>
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Lobby is open — the stream will appear here when the host starts it.
            </div>
            {/* Phase 2: private YouTube embed gated by short-lived JWT appears here */}
            <div className="grid aspect-video place-items-center rounded-lg border border-slate-800 bg-slate-950 text-slate-600">
              <div className="text-center">
                <p className="text-3xl">🎥</p>
                <p className="mt-2 text-sm">Stream embed placeholder (YouTube Live, Phase 2)</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-950 p-8 text-center">
            <p className="text-4xl">🕐</p>
            <p className="mt-3 font-medium text-white">The lobby opens 15 minutes before the start</p>
            <p className="mt-1 text-sm text-slate-500">
              Lobby opens at {new Date(lobbyOpensAt).toLocaleTimeString()} — you&apos;ll also get an email
              reminder 1 hour before (Phase 2, via Resend cron).
            </p>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-xs text-slate-600">
        This is your personal ticket link — treat it like a password. In production it is emailed to you and
        gated by a signed token.
      </p>
    </div>
  );
}