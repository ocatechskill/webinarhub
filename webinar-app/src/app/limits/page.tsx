import Link from "next/link";

const infraLimits = [
  {
    service: "Vercel Hobby",
    cap: "100 GB bandwidth/mo · 2 cron jobs",
    upgrade: "Pro — $20/mo (1 TB bandwidth)",
  },
  {
    service: "Supabase Free",
    cap: "500 GB DB · 5 GB storage · 500K auth users · 1M function calls/mo · pauses after 7d idle (keep-alive ping built in)",
    upgrade: "Pro — $25/mo (8 GB DB, no pause)",
  },
  {
    service: "Supabase Realtime",
    cap: "~500K messages/mo · lobby presence self-gates to the lobby window",
    upgrade: "Pro — included in $25/mo",
  },
  {
    service: "YouTube Live (Unlisted)",
    cap: "12 h max stream · ~30K concurrent before rate limits · 90-day VOD",
    upgrade: "n/a — switch to Vimeo/Twitch fallback",
  },
  {
    service: "Paystack",
    cap: "1.5% + ₦100 per local txn (capped ₦2,000) · intl 3.9% + ₦100 · T+1 settlement free",
    upgrade: "Volume discounts; subaccounts for organizer payouts (Phase 5)",
  },
  {
    service: "Resend Free",
    cap: "3,000 emails/mo · 100/day (test sender delivers only to your own account email)",
    upgrade: "Amazon SES — free 62K/mo, or Resend Pro $20/mo",
  },
  {
    service: "Sentry Free",
    cap: "5K errors/mo · 100K spans",
    upgrade: "Team — $26/mo",
  },
  {
    service: "GitHub Actions (cron fallback)",
    cap: "Free on public repos · scheduled runs may be delayed",
    upgrade: "n/a — Vercel crons are primary",
  },
];

const appLimits = [
  { limit: "10 webinars per organizer per month", note: "enforced at creation (published webinars count toward the month)" },
  { limit: "1,000 tickets per webinar (free tier)", note: "set via ticket-type capacity; paid tiers can raise it" },
  { limit: "1 concurrent live stream per organizer", note: "YouTube unlisted streams" },
  { limit: "90-day replay window", note: "YouTube VOD retention" },
  { limit: "1 confirmation + 1 reminder + 1 replay email per ticket", note: "hard-deduped in the database" },
];

export const metadata = {
  title: "Free-tier limits — WebinarHub",
  description: "Every infrastructure cap WebinarHub runs under, and how to upgrade when you outgrow them.",
};

export default function LimitsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-3xl font-bold text-white">Free-tier limits</h1>
      <p className="mt-2 max-w-2xl text-slate-400">
        WebinarHub runs entirely on $0 infrastructure. These are the real caps of
        every free tier we use — and the exact upgrade path when you outgrow one.
        No hidden paywalls: the app itself never blocks a feature because of money.
      </p>

      <h2 className="mt-10 mb-4 text-xl font-semibold text-white">Infrastructure caps</h2>
      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Service</th>
              <th className="px-4 py-3 font-medium">Free-tier cap</th>
              <th className="px-4 py-3 font-medium">Upgrade path</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-950">
            {infraLimits.map((r) => (
              <tr key={r.service}>
                <td className="px-4 py-3 font-medium text-white">{r.service}</td>
                <td className="px-4 py-3 text-slate-400">{r.cap}</td>
                <td className="px-4 py-3 text-slate-500">{r.upgrade}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-10 mb-4 text-xl font-semibold text-white">App-enforced soft limits</h2>
      <ul className="space-y-2">
        {appLimits.map((l) => (
          <li key={l.limit} className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-900 px-4 py-3">
            <span className="mt-0.5 text-indigo-400">✓</span>
            <div>
              <p className="text-sm font-medium text-white">{l.limit}</p>
              <p className="text-xs text-slate-500">{l.note}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-10 rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
        <p className="font-medium text-white">Full technical plan</p>
        <p className="mt-1">
          Every cap, trade-off and failure mode is documented in{" "}
          <code className="text-indigo-400">IMPLEMENTATION_PLAN.md</code> in the{" "}
          <a
            href="https://github.com/ocatechskill/webinarhub"
            className="text-indigo-400 hover:underline"
            target="_blank"
            rel="noreferrer"
          >
            public repository
          </a>
          .
        </p>
      </div>

      <Link href="/" className="mt-8 inline-block text-sm text-indigo-400 hover:underline">
        ← Back home
      </Link>
    </div>
  );
}