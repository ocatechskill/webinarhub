"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { claimTicket, getWebinarBySlug, initializeTicketPayment, recordWebinarView } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { formatNaira } from "@/lib/format";
import type { Webinar } from "@/lib/types";
import Countdown from "@/components/Countdown";
import StatusBadge from "@/components/StatusBadge";

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    PaystackPop?: any;
  }
}

// Fire-and-forget: asks the server to email the confirmation (Resend).
// Never blocks the UI; failures are logged, not shown (the ticket page works
// without the email — the link is right here).
function fireConfirmationEmail(ticketId: string | null) {
  if (!ticketId) return;
  fetch("/api/email/confirmation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticketId }),
  }).catch(() => {});
}

function loadPaystackScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.PaystackPop) return resolve();
    const s = document.createElement("script");
    s.src = "https://js.paystack.co/v1/inline.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Failed to load Paystack checkout script."));
    document.head.appendChild(s);
  });
}

export default function PublicWebinarPage() {
  const params = useParams<{ slug: string }>();
  const [webinar, setWebinar] = useState<Webinar | null>(null);
  const [notFound, setNotFound] = useState(false);

  // Claim form state
  const [selectedTt, setSelectedTt] = useState<string>("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formInfo, setFormInfo] = useState<string | null>(null);
  const [claimedTicketId, setClaimedTicketId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    (async () => {
      const w = params.slug ? await getWebinarBySlug(params.slug) : undefined;
      if (w && w.status !== "draft") {
        setWebinar(w);
        const firstAvailable = w.ticketTypes.find((t) => t.sold < t.capacity);
        setSelectedTt(firstAvailable?.id ?? w.ticketTypes[0]?.id ?? "");
        // Count this view once per browser session (analytics must never block UI)
        if (!sessionStorage.getItem(`viewed:${w.id}`)) {
          sessionStorage.setItem(`viewed:${w.id}`, "1");
          recordWebinarView(w.id);
        }
      } else {
        setNotFound(true);
      }
    })().catch(() => setNotFound(true));
  }, [params.slug]);

  // Realtime: live "spots left" / instant sold-out as tickets are claimed elsewhere
  useEffect(() => {
    if (!webinar) return;
    const id = webinar.id;
    const ch = supabase
      .channel(`public:${id}:tickets`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "ticket_types",
          filter: `webinar_id=eq.${id}`,
        },
        (payload) => {
          const updated = payload.new as { id: string; sold: number };
          setWebinar((prev) =>
            prev
              ? {
                  ...prev,
                  ticketTypes: prev.ticketTypes.map((tt) =>
                    tt.id === updated.id ? { ...tt, sold: updated.sold } : tt
                  ),
                }
              : prev
          );
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [webinar?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const selectedType = webinar.ticketTypes.find((t) => t.id === selectedTt);
  const isPaid = (selectedType?.price ?? 0) > 0;
  const paystackKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY ?? "";
  const paystackConfigured = paystackKey.startsWith("pk_") && !paystackKey.includes("REPLACE");

  async function startPaidCheckout() {
    if (!webinar || !selectedType) return;
    setFormError(null);
    setFormInfo(null);
    setSubmitting(true);
    try {
      const res = await initializeTicketPayment({
        webinarId: webinar.id,
        ticketTypeId: selectedType.id,
        buyerName: name.trim(),
        buyerEmail: email.trim(),
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      if (!paystackConfigured) {
        setFormError(
          "Payments aren't configured yet (NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY missing in .env.local). Free tickets still work."
        );
        return;
      }
      await loadPaystackScript();
      setSubmitting(false);

      const handler = window.PaystackPop!.setup({
        key: paystackKey,
        email: email.trim(),
        amount: res.data.amountKobo, // Paystack expects kobo
        currency: "NGN",
        ref: res.data.reference,
        metadata: {
          custom_fields: [
            { display_name: "Webinar", variable_name: "webinar", value: webinar.title },
            { display_name: "Ticket type", variable_name: "ticket_type", value: selectedType.name },
            { display_name: "Buyer", variable_name: "buyer", value: name.trim() },
          ],
        },
        callback: async (psRes: { reference: string }) => {
          setConfirming(true);
          try {
            const r = await fetch("/api/paystack/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference: psRes.reference }),
            });
            const j = (await r.json()) as { status: string; ticketId?: string };
            setConfirming(false);
            if (j.status === "paid" || j.status === "already") {
              fireConfirmationEmail(j.ticketId ?? null);
              setClaimedTicketId(j.ticketId ?? null);
              return;
            }
            if (j.status === "not_paid_yet") {
              setFormInfo(
                "Payment is still being confirmed (this is normal for bank transfers). Open your ticket page in a few minutes and tap “Check payment status”."
              );
              if (j.ticketId) setClaimedTicketId(j.ticketId);
              return;
            }
            setFormError(
              "We couldn't confirm the payment. If your card was debited, don't worry — it will be reconciled automatically. Contact support with your email if this persists."
            );
          } catch {
            setConfirming(false);
            setFormError("Network error while confirming your payment. Check your ticket page in a few minutes.");
          }
        },
        onClose: () => {
          setConfirming(false);
          setFormInfo(
            "Checkout closed. If you completed a bank transfer, confirmation can take a few minutes — check your ticket page."
          );
        },
      });
      handler.openIframe();
    } catch (e) {
      setSubmitting(false);
      setFormError(e instanceof Error ? e.message : "Checkout failed to start. Please retry.");
    }
  }

  async function submitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!webinar || !selectedType) return;
    setFormError(null);
    setFormInfo(null);

    if (selectedType.price > 0) {
      await startPaidCheckout();
      return;
    }

    // Free ticket — instant claim, no payment
    setSubmitting(true);
    const res = await claimTicket({
      webinarId: webinar.id,
      ticketTypeId: selectedType.id,
      buyerName: name.trim(),
      buyerEmail: email.trim(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    fireConfirmationEmail(res.ticket.id);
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
            A confirmation email with this link is on its way (check spam in test mode). We&apos;ll also remind
            you 1 hour before the start.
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
            {webinar.coverImage && (
              <div className="mb-6 overflow-hidden rounded-2xl border border-slate-800">
                <Image
                  src={webinar.coverImage}
                  alt={webinar.title}
                  width={960}
                  height={400}
                  className="h-44 w-full object-cover sm:h-60"
                  priority
                />
              </div>
            )}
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
                {selectedType && selectedType.sold < selectedType.capacity && (
                  <p
                    className={`rounded-lg px-3 py-2 text-sm ${
                      selectedType.capacity - selectedType.sold <= 25
                        ? "border border-orange-500/30 bg-orange-500/10 text-orange-400"
                        : "border border-slate-700 bg-slate-950 text-slate-400"
                    }`}
                  >
                    {selectedType.capacity - selectedType.sold <= 25 ? "🔥 " : ""}
                    {selectedType.capacity - selectedType.sold} spot
                    {selectedType.capacity - selectedType.sold === 1 ? "" : "s"} left for {selectedType.name}
                  </p>
                )}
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
                            {soldOut ? "Sold out" : tt.price === 0 ? "Free" : formatNaira(tt.price)}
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
                {formInfo && (
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-400">
                    {formInfo}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting || confirming || !selectedTt}
                  className="w-full rounded-lg bg-indigo-600 py-2.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {confirming
                    ? "Confirming your payment…"
                    : submitting
                      ? "Please wait…"
                      : isPaid && selectedType
                        ? `Pay ${formatNaira(selectedType.price)}`
                        : "Claim free ticket"}
                </button>
                <p className="text-center text-xs text-slate-600">
                  {isPaid
                    ? "Secured by Paystack — card, bank transfer, USSD, Apple/Google Pay. Prices in NGN."
                    : "Free tickets are issued instantly."}
                </p>
              </form>
            )}
          </aside>
        </div>
      )}

      {/* Payment confirming overlay */}
      {confirming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 backdrop-blur-sm">
          <div className="rounded-2xl border border-slate-700 bg-slate-900 p-8 text-center">
            <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
            <p className="font-medium text-white">Confirming your payment…</p>
            <p className="mt-1 text-sm text-slate-400">Verifying with Paystack — this takes a few seconds.</p>
          </div>
        </div>
      )}
    </div>
  );
}