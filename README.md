# WebinarHub — Multi-Webinar Ticketing Platform

A multi-webinar management and ticketing web application designed to run entirely on
**$0 free-tier infrastructure**: Vercel Hobby · Supabase Free · YouTube Live (Unlisted) ·
**Paystack** (NGN payments) · Resend Free · Sentry Free · GitHub Actions (cron fallback).

> 📄 **Product spec & architecture:** [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)
> 🚀 **Going live:** [DEPLOYMENT.md](./DEPLOYMENT.md)
> 📋 **Phase plans:** [3](./PHASE3_PLAN.md) · [4](./PHASE4_PLAN.md) · [5](./PHASE5_PLAN.md)

## Repository layout

```
.
├── IMPLEMENTATION_PLAN.md   # Product spec, architecture, roadmap (source of truth)
├── DEPLOYMENT.md            # Vercel/Supabase/Paystack/Resend/Sentry runbook + smoke checklist
├── PHASE3_PLAN.md           # Realtime, analytics, lifecycle automation (3A–3C built)
├── PHASE4_PLAN.md           # Deployment prep, hardening, limits (4A–4C built)
├── PHASE5_PLAN.md           # Post-launch: organizer payouts, certificates, scale
├── .github/workflows/       # cron.yml — free cron fallback (reminders + lifecycle)
├── scripts/                 # simulate-webhook.mjs — local Paystack webhook testing
├── supabase/
│   ├── migrations/          # 0001 init · 0002 payments · 0003 email_events · 0004 analytics
│   └── seed.sql             # optional demo data for first registered user
└── webinar-app/             # Next.js 14 application (App Router, TypeScript, Tailwind)
```

## Quick start

```bash
cd webinar-app
npm install
cp .env.example .env.local   # then fill in the values (see below)
npm run dev                  # http://localhost:3000
```

Run the SQL migrations in `supabase/migrations/` (Supabase → SQL Editor) before
first use. Local Paystack webhook testing: `node scripts/simulate-webhook.mjs <reference>`.

## Current status

| Phase | Scope | Status |
|---|---|---|
| 0 | Foundation — accounts & free-tier provisioning | 🟡 Partial (Supabase ✅, Paystack/Resend keys pending) |
| 1 | Core app UI — auth, dashboard, public pages, ticket flow | ✅ Complete |
| 2 | Supabase DB/auth + RLS, Paystack payments (NGN), emails, YouTube lobby | 🟢 Code complete — **awaiting keys + SQL runs to test** |
| 3 | Realtime (spots-left, lobby presence), analytics charts, lifecycle cron + replay emails | 🟢 3A–3C built — awaiting test |
| 4 | Sentry, security headers/CSP, error boundaries, /limits, deployment runbook, Actions cron | 🟢 Built — **deployment is the remaining step** |
| 5 | Organizer payouts (Paystack Transfers), cover images, certificates, hardening | 📋 Planned — see PHASE5_PLAN.md |

## Features (all built, testing pending keys)

- **Attendees:** public webinar pages with live countdown, free-ticket claims,
  Paystack checkout (card/bank transfer/USSD/Apple·Google Pay, ₦), ticket page
  with access code, pending-payment state, lobby presence headcount, live stream
  embed, 90-day replay
- **Organizers:** dashboard, webinar create/edit (details, speakers, ticket
  types in ₦, YouTube streaming link), publish/unpublish + manual status
  override, analytics charts (views, conversion, revenue), payments ledger with
  refunds, reminder/lifecycle/replay email automation
- **Admin:** `/admin` payments ledger (GMV, fee estimates, success rate,
  per-row verify), TEST/LIVE banner, allowlist-gated via `ADMIN_EMAILS`
- **Platform:** `/limits` free-tier transparency page, CSP + security headers,
  10-webinars/month cap enforced, graceful degradation everywhere (missing
  keys → features skip with clear messages, never crash)

## Environment variables

Copy `webinar-app/.env.example` → `webinar-app/.env.local` and fill in as each
service is provisioned (Supabase, Paystack test keys, Resend, cron secret,
Sentry DSN, admin emails). Never commit real keys — `.env.local` is gitignored.

## Tech stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres + Auth +
Realtime + RPCs) · Paystack (Inline + webhooks, NGN/kobo) · YouTube Live embeds ·
Resend · Chart.js (lazy) · Sentry (DSN-gated) — all on free tiers, $0 fixed cost.