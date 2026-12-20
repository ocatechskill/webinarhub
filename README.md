# WebinarHub — Multi-Webinar Ticketing Platform

A multi-webinar management and ticketing web application designed to run entirely on **$0 free-tier infrastructure** (Vercel Hobby, Supabase Free, YouTube Live, Lemon Squeezy, Resend, Cloudflare R2, Sentry Free).

> 📄 **Full product spec & technical plan:** [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)

## Repository layout

```
.
├── IMPLEMENTATION_PLAN.md   # Product spec, architecture, roadmap (source of truth)
├── README.md
└── webinar-app/             # Next.js 14 application (App Router, TypeScript, Tailwind)
```

## Quick start

```bash
cd webinar-app
npm install
npm run dev        # http://localhost:3000
```

No environment variables are required yet — the app currently runs on a local mock data
layer (browser localStorage). Supabase wiring arrives in Phase 2 (see plan §8).

## Current status

| Phase | Scope | Status |
|---|---|---|
| 0 | Foundation — accounts & free-tier provisioning | ⏸️ Awaiting accounts |
| 1 | Core app UI — auth, organizer dashboard, public pages, ticket flow (mock data) | ✅ Complete |
| 2 | Webinar lifecycle — Supabase DB/auth, payments, YouTube Live, email | 🔜 Next |
| 3 | Realtime & analytics | — |
| 4 | Polish & free-tier hardening | — |

## Phase 1 features (testable now)

- Landing page with upcoming webinars
- Mock auth (login/register, no passwords yet)
- Organizer dashboard: stats, webinar table, publish/unpublish
- Create/edit webinar form: details, speakers, ticket types (free + paid)
- Public webinar page `/w/[slug]` with live countdown and free-ticket claiming
- Ticket page `/t/[ticketId]` with access code, waiting room / lobby states, replay placeholder
- Demo data reset (webinar detail page → Demo controls)

## Environment variables (Phase 2)

Copy `webinar-app/.env.example` to `webinar-app/.env.local` and fill in when the
corresponding services are provisioned. Never commit real keys.

## Tech stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · (Phase 2) Supabase · YouTube Live ·
Lemon Squeezy · Resend · Cloudflare R2 · Sentry — all on free tiers.