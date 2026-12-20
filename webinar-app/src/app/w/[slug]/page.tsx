"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { claimTicket, getWebinarBySlug } from "@/lib/store";
import type { Webinar } from "@/lib/types";
import Countdown from "@/components/Countdown";
import StatusBadge from "@/components/StatusBadge";

export default function PublicWebinarPage() {
  const params = useParams<{ slug: string }>();
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [notFound, setNotFound] = useState(false);

  // Claim form state
  const [selectedTt, setSelectedTt] = useState<string>("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [claimedTicketId, setClaimedTicketId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      const w = params.slug ? await getWebinarBySlug(params.slug) : undefined;
      if (w && w.status !== "draft") {
        setWebinar(w);
        const firstAvailable = w.ticketTypes.find((t) => t.sold < t.capacity);
        setSelectedTt(firstAvailable?.id ?? w.ticketTypes[0]?.id ?? "");
      } else {
        setNotFound(true);
      }
    })().catch(() => setNotFound(true));
  }, [params.slug]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-white">Webinar not found</h1>
        <p className="mt-2 text-slate-400">This page doesn&apos;t exist or the webinar isn&apos;t published yet.</p>
        <Link href="/" className="mt-6 inline-block text-indigo-400 hover:underline">
          ← Back home
        </Link>
      </div>
    );
  }

  if (!webinar) {
    return <div className="mx-auto max-w-4xl px-4 py-24 text-center text-slate-500">Loading…</div>;
  }

  const isPast = new Date(webinar.startsAt).getTime() < Date.now() - webinar.durationMin * 60_000;

  async function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!webinar) return;
    setFormError(null);
    setSubmitting(true);
    const res = await claimTicket({
      webinarId: webinar.id,
      ticketTypeId: selectedTt,
      buyerName: name.trim(),
      buyerEmail: email.trim(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    // Phase 2b: an email via Resend carries this link. For now we navigate directly.
    setClaimedTicketId(res.ticket.id);
  }

  const inputCls =
    "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-indigo-500";

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      {claimedTicketId ? (
        /* Success state */
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-2xl">
            🎟️
          </div>
          <h1 className="text-2xl font-bold text-white">You&apos;re in!</h1>
          <p className="mt-2 text-slate-300">
            Your ticket for <strong>{webinar.title}</strong> is confirmed.
          </p>
          <p className="mt-1 text-sm text-slate-500">
            In production this link would also be emailed to you (Resend → confirmation email, Phase 2).
          </p>
          <Link
            href={`/t/${claimedTicketId}`}
            className="mt-6 inline-block rounded-lg bg-emerald-600 px-6 py-3 font-medium text-white hover:bg-emerald-500"
          >
            Open my ticket →
          </Link>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          {/* Left: details */}
          <div>
            <div className="mb-4 flex items-center gap-3">
              <StatusBadge status={webinar.status} />
              {isPast && <span className="text-sm text-slate-500">Replay available for 90 days</span>}
            </div>
            <h1 className="text-3xl font-bold text-white sm:text-4xl">{webinar.title}</h1>
            <p className="mt-4 leading-relaxed text-slate-300">{webinar.description}</p>

            <div className="mt-6 flex flex-wrap items-center gap-4 text-sm text-slate-400">
              <span>
                📅 {new Date(webinar.startsAt).toLocaleString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
              <span>⏱ {webinar.durationMin} minutes</span>
            </div>

            <div className="mt-6">
              <p className="mb-2 text-sm font-medium text-slate-400">
                {isPast ? "Webinar in progress / ended" : "Starts in"}
              </p>
              {!isPast && <Countdown iso={webinar.startsAt} />}
            </div>

            {webinar.speakers.length > 0 && (
              <div className="mt-10">
                <h2 className="mb-4 text-xl font-semibold text-white">Speakers</h2>
                <div className="space-y-4">
                  {webinar.speakers.map((sp) => (
                    <div key={sp.id} className="flex gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
                      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-indigo-600/20 text-lg font-bold text-indigo-400">
                        {sp.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-medium text-white">{sp.name}</p>
                        {sp.title && <p className="text-sm text-slate-400">{sp.title}</p>}
                        {sp.bio && <p className="mt-1 text-sm text-slate-500">{sp.bio}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: ticket panel */}
          <aside className="lg:sticky lg:top-20 h-fit rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="mb-4 font-semibold text-white">Get your ticket</h2>
            {isPast ? (
              <p className="text-sm text-slate-400">
                This webinar has ended. Ticket holders can access the replay from their ticket page.
              </p>
            ) : (
              <form onSubmit={submitClaim} className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm text-slate-300">Ticket type</label>
                  <div className="space-y-2">
                    {webinar.ticketTypes.map((tt) => {
                      const soldOut = tt.sold >= tt.capacity;
                      return (
                        <label
                          key={tt.id}
                          className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-sm ${
                            soldOut
                              ? "cursor-not-allowed border-slate-800 text-slate-600"
                              : selectedTt === tt.id
                                ? "border-indigo-500 bg-indigo-500/10 text-white"
                                : "border-slate-700 text-slate-300 hover:border-slate-600"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="tt"
                              disabled={soldOut}
                              checked={selectedTt === tt.id}
                              onChange={() => setSelectedTt(tt.id)}
                              className="accent-indigo-500"
                            />
                            {tt.name}
                          </span>
                          <span className={soldOut ? "text-rose-500" : "text-slate-400"}>
                            {soldOut ? "Sold out" : tt.price === 0 ? "Free" : `$${tt.price}`}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm text-slate-300">Full name</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Ada Lovelace" />
                </div>
                <div>
                  <label className="mb-1 block text-sm text-slate-300">Email</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="you@example.com" />
                </div>
                {formError && (
                  <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400">
                    {formError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting || !selectedTt}
                  className="w-full rounded-lg bg-indigo-600 py-2.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {submitting ? "Claiming…" : "Claim free ticket"}
                </button>
                <p className="text-center text-xs text-slate-600">
                  Paid ticket types route through Lemon Squeezy checkout in Phase 2.
                </p>
              </form>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}