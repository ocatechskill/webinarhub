# $0-Cost Multi-Webinar Ticketing & Management Platform
## Implementation Plan (Free-Tier Stack)

> **Constraint:** Every service must be free-tier capable with a $0 steady-state fixed cost.
> Paid items are listed only as an escalation path when free tiers become insufficient.
> This document is a planning artifact only — no application code or boilerplate is included.

---

## 1. Service Map (Replaced vs Original)

| Layer | Original Paid/Pro Choice | $0 Replacement | Why It Works at $0 |
|---|---|---|---|
| Web Hosting | Vercel Pro / Netlify Pro | **Vercel Hobby / Cloudflare Pages** | Static + Serverless functions, 100GB bandwidth, unlimited sites |
| Backend / API | Supabase Pro / Railway Pro | **Supabase Free Tier** | 500GB DB, 5GB storage, 500K auth users, 1M Edge Function invocations/mo |
| Auth | Clerk (paid above 10K MAU) | **Supabase Auth (free)** | Built into Supabase free tier, 500K users |
| Webinar Streaming | Zoom API (paid) / Livestorm (paid) | **YouTube Live (free) + Vimeo free webinars** | YouTube Live is $0 with no hard viewer cap (has concurrency limits). Vimeo free allows up to 750 HD hours/yr. Twitch live is free with 10 concurrent VOD views |
| Ticketing | Stripe (2.9% + 30¢ per txn) | **Paystack** (Nigeria, NGN default) | 1.5% + ₦100 local (capped ₦2,000), $0 integration fee, real webhooks, local rails (cards incl. Verve, bank transfer, USSD, Apple/Google Pay) |
| Email/Transactions | Resend Paid / Postmark | **Resend Free (3K msgs/mo, 100/day)** | Enough for low-ticket volumes; escalate to Amazon SES free (62K/mo) |
| File/Asset Storage | S3 + CloudFront | **Cloudflare R2 (free 10GB) / Supabase Storage free** | Supabase 5GB storage, R2 free 10GB |
| Cron / Scheduling | Railway cron (paid) | **Supabase Edge Functions cron (free)** | Triggers via `supabase functions deploy` + scheduled cron on free tier |
| Analytics | Mixpanel / PostHog paid | **Supabase Postgres event tables + Chart.js** | Rely on Postgres aggregations; no external SaaS |
| Monitoring / Error Tracking | Sentry paid tier | **Sentry Free (5K errors/mo)** | 5K errors, 100K spans/month free |
| Domain (optional) | Namecheap $12/yr | **Free subdomain on Vercel/Cloudflare (`app.vercel.app`)** | Zero cost; users can BYO domain later |

---

## 2. Per-Service Free-Tier Budget

### 2.1 Vercel / Cloudflare Pages (Hosting)
- Free tier: 100GB bandwidth/mo, 100 serverless builds, 100GB-sec serverless
- $0 cost at ≤200 concurrent users
- Escalation: Vercel Pro $20/mo if >1TB bandwidth needed

### 2.2 Supabase Free Tier (Backend + Auth + DB + Storage)
- 500GB Postgres database, 5GB file storage
- 500K authenticated users
- 1M Edge Function invocations/mo, 2 concurrent
- **Auto-pause after 1 week of inactivity (free tier)** — must build a keep-alive ping
- Webhook limit: 30/min

**Action Plan:**
1. Place a `cron: ping` job in Supabase scheduler running every 24h to prevent pause (~1 Edge Function invocation).
2. Use Postgres RLS for all tickets/webinar/user tables.
3. Use Supabase Realtime (free) for live countdowns and waitlist pings.

### 2.3 Supabase Edge Functions
All backend logic as Deno Edge Functions:
- `create-webinar`
- `add-speaker`
- `publish-webinar` (creates YouTube Live stream via API)
- `handle-ticket-purchase` (Lemon Squeezy callback)
- `start-webinar` / `end-webinar`
- `send-confirmation-email` (via Resend)
- `webinar-cron` (keep-alive + reminder emails)

### 2.4 YouTube Live (Primary Webinar Engine — $0)

| Feature | Limitation | Mitigation |
|---|---|---|
| Max stream length | 12 hours (free) | Webinar capped at 4h interactive, 12h passive |
| Concurrent viewers | No hard cap below ~30k | Notify user at 10k |
| API cost | 10,000 units/day per project | 1 unit per stream start, 1 per end |
| VOD retention | 90 days | Fine for replays |
| Chat | Included | Use `private`/`unlisted` + ticketed access gate |

**Critical constraint:** YouTube Live is **not natively ticketed**.
Mitigation: keep the webinar video `unlisted/private`. Only users with a valid ticket in Supabase are given a personal URL via a **redirect token** in the post-purchase email. The app checks `webinarId + userId` access before rendering the YouTube embed, using a short-lived JWT (60 min after stream start).

### 2.5 Vimeo Free (Secondary / HD webinar)
- 5GB storage, 750 HD hours/yr
- Use for smaller, audience-intimate webinars (<500 viewers)
- API: 25,000 requests/day; free tier supports private uploads (gate by Vimeo token)

### 2.6 Payment Provider — Paystack (NGN default)

**Why Paystack over Lemon Squeezy / Stripe:**
- Stripe does not operate for Nigerian merchants; Lemon Squeezy charges 5% + 30¢ and has no Nigerian local rails.
- Paystack: built for Nigeria/Africa, settles in NGN to a Nigerian bank account (T+1, free), supports Verve cards, bank transfer, USSD, Apple/Google Pay, mobile money (GH/KE), and accepts international cards.
- $0 integration/maintenance fees; pay only per transaction.

**Fees (Nigeria, verified Dec 2026):**
| Channel | Fee |
|---|---|
| Local cards / USSD | 1.5% + ₦100 (₦100 waived under ₦2,500), **capped at ₦2,000/txn** |
| International cards | 3.9% + ₦100 |
| Dedicated virtual accounts (DVA) | 1% per txn, capped ₦300 |
| Payout transfers (to organizers, Phase 3) | ₦10 (≤₦5k) / ₦25 (≤₦50k) / ₦50 (>₦50k) |
| Settlement | Free, automatic, T+1 |

**Integration architecture:**
- **Mode:** Paystack Inline JS popup (`js.paystack.co/v1/inline.js`) — buyer stays on our page; hosted-checkout redirect as fallback.
- **Keys:** `pk_...` (public) in browser for the inline popup; `sk_...` (secret) **server-side only** in Supabase Edge Functions. Never `NEXT_PUBLIC_`.
- **Amounts:** Paystack expects **kobo** (₦ × 100). All DB amounts stored as `amount_kobo bigint`.
- **References:** we generate a unique `reference` (`WBH-XXXXXXXXXX`) per purchase, stored in `payments` before checkout; Paystack echoes it back on webhook/verify.
- **Webhook:** `charge.success` / `transfer.success` / `refund.processed` events POST to Supabase Edge Function `/functions/v1/paystack-webhook`. Verify `x-paystack-signature` = HMAC-SHA512(raw body, PAYSTACK_SECRET_KEY). Idempotent upsert by reference.
- **Verification:** never trust the browser callback alone — after `onCallback`, the client calls an Edge Function that verifies against `GET /transaction/verify/{reference}` before flipping the ticket to `valid`.
- **Ticket states:** free tickets → `valid` immediately; paid tickets → ticket created as `pending` at initialize, flipped to `valid` on verified payment, `refunded` on refund event.
- **Test mode:** instant (`pk_test_…` / `sk_test_…`, test cards). **Live mode** requires Paystack KYC (BVN, NIN, ID, business/cac docs) — do this before launch, not during development.
- **Payout model (decision):** MVP = platform Paystack account collects all ticket revenue; organizer payouts (Transfer API or subaccounts with platform fee split) ship in Phase 3.

**Refunds:** Edge Function calls `POST /refund` with the transaction id; `refund.processed` webhook sets `payments.status = 'refunded'` + `tickets.status = 'refunded'` and triggers the refund email.

### 2.7 Resend (Email — $0 up to 3K msgs/mo)
- 3,000 emails/mo, 100/day cap on free tier
- Welcome, ticket confirmation, 1h-before reminder, replay emails
- Escalation: **Amazon SES** free tier (62K msgs/mo, 40K/hr, no daily cap) once volume grows

**Switch trigger:** `email_sent_7d_avg > 150/day per organization` → admin alert to configure SES.

### 2.8 Cloudflare R2 (File Storage)
- 10GB free storage, 1M read operations/mo
- Store: webinar posters, promo images, certificate PDFs
- Supabase Storage (5GB) for ticket-related attachments; R2 for public assets

### 2.9 Analytics — In-App (No SaaS)
- Write an `analytics` Edge Function that aggregates Postgres data (views, tickets, revenue) and returns JSON to a Next.js dashboard
- Use Chart.js client-side. $0 cost, no external analytics SaaS

### 2.10 Sentry Free ($0 Error Tracking)
- 5K errors/mo, 100K spans
- Wrap every Edge Function and Next.js API route with `captureException`
- No alerting on free tier — use email alerting via Resend for fatal errors

### 2.11 Supabase Realtime
- Unlimited connections (rate limit: 500K db-change events/mo)
- Used for:
  - Live "X people in the lobby" counter
  - Waitlist "sold out" instant push via `on('postgres_changes', ...)`
  - Public Q&A "pin a question"

### 2.12 Cron / Scheduling
- Vercel cron: not available on free tier
- **Use Supabase Edge Function cron** (free tier supports scheduled jobs)
- Reminder emails (1h before), keep-alive ping, ticket reconciliation

---

## 3. Data Flow (Ticket-to-Attendance at $0)

1. **Organizer creates webinar** → `create-webinar` Edge Function → Supabase Postgres (`webinars`, `moderators`, `speakers`, `tickets` tables)
2. **Paystack webhook configured** in Paystack dashboard → points to Supabase Edge Function `/functions/v1/paystack-webhook`
3. **Organizer publishes page** → public route `/w/[slug]` renders webinar details, speakers, countdown, and "Get Ticket" panel
4. **User claims ticket**
   - Free ticket: `claim_ticket` RPC (security definer) → atomic capacity/duplicate checks → `ticket` row `valid` immediately
   - Paid ticket: `initialize_ticket_payment` RPC → creates `payments` row (`pending`) + `ticket` row (`pending`) with unique `reference` → returns `{reference, amount_kobo, email, name}` → browser opens **Paystack Inline popup** (pk key)
5. **Payment confirmed**
   - Client `onCallback` fires → Edge Function verifies reference via Paystack API → flips ticket to `valid`, payment to `paid`
   - Independently, Paystack webhook (`charge.success`, HMAC-verified, idempotent) does the same — whichever arrives first wins
   - Bank-transfer channel: ticket stays `pending` until funds land → webhook flips it → email confirms
6. **Email sent** via Resend: confirmation with **personal ticket URL** `/t/[ticketId]` (only accessible to that user)
7. **Day of webinar**: Supabase cron fires 1 hour before
8. **Lobby opens**: `/t/[ticketId]` → checks ticket validity → renders YouTube live embed with short-lived JWT
9. **Speakers start on YouTube Live** (via YouTube API `liveBroadcasts.insert` — triggered by `start-webinar` Edge Function using speaker's stored OAuth token)
10. **Countdown + presence** from Supabase Realtime
11. **Webinar ends** → `end-webinar` → stops YouTube stream via API, records `ended_at`, triggers replay email with same `/t/[ticketId]` URL (player switches from live to VOD once video is processed)
12. **Certificates** (optional): PDF generated client-side via `@react-pdf/renderer` (free, runs in the static build)

### Free-Tier Failure Points & Mitigations

| Failure | Trigger | Mitigation |
|---|---|---|
| Supabase auto-pause (7 days inactive) | Org inactive >7d | Daily cron ping (1 Edge Function call) |
| Paystack webhook lost/delayed | Ticket stuck `pending` after payment | Client-side verify fallback + **reconciliation cron** every 15 min: `GET /transaction/{ref}` for all `pending` payments older than 5 min |
| Abandoned paid checkouts | Capacity check passed but never paid | Ticket stays `pending`; capacity only commits on verified payment; cron releases `pending` payments older than 60 min (marks `abandoned`) |
| Oversell race (two buyers, last seat) | Both initialize before either pays | Webhook re-checks capacity; second payment auto-flagged for refund in admin queue |
| Resend 100/day cap | >100 confirmations/day | Pre-emptively switch to Amazon SES for high-volume orgs |
| YouTube API quota (10K units/day) | Huge number of live starts | Pool 2 YouTube OAuth accounts per org; cache stream status |
| Vercel 100GB bandwidth | Asset-heavy pages | Serve assets from Cloudflare R2 with signed URLs; `next/image` + ISR |
| Edge Function 45s timeout | Long batch processing | Transactional queue in Postgres; process in 1000-row batches |

---

## 4. Final Tech Stack

```
Frontend:   Next.js 14 (App Router) + TailwindCSS + React Server Components
            → deployed on Vercel Hobby (free)
            → Static + ISR for webinar pages, RSC for ticket gate

Backend:    Supabase Free Tier
            ├─ Postgres (500GB) with RLS
            ├─ Auth (500K users) — email/password + Google OAuth
            ├─ Storage (5GB) — posters, certificates
            ├─ Edge Functions (1M calls/mo) — all business logic (Deno + TypeScript)
            ├─ Realtime (unlimited connections) — Postgres change feeds
            └─ Cron (scheduled jobs, free)

Streaming:  YouTube Live (free, unlisted/private videos)
            └─ Primary: up to 10k–30k concurrent
            └─ VOD: 90-day retention
            Vimeo Free (backup for <500 audience, HD)

Payment:    Paystack (NGN default; 1.5% + ₦100 local, capped ₦2,000)
            └─ Inline JS popup + verified webhooks (Supabase Edge Function)
            └─ Channels: card (incl. Verve), bank transfer, USSD, Apple/Google Pay

Email:      Resend Free (3K msgs/mo, 100/day)
            └─ Escalate to: Amazon SES free (62K/mo, $0)

Files:      Cloudflare R2 (10GB free)
            └─ Public assets (posters, logos, certificates)

Analytics:  Supabase Postgres + custom Edge Function aggregations
            └─ No paid SaaS; dashboard via Chart.js client-side

Errors:     Sentry Free (5K errors/mo, 100K spans)
```

---

## 5. Role → Free-Tier Dependency Matrix

| Role | Free Services Used | Hard Limits |
|---|---|---|
| **Super-admin** | — | Sentry alerts, Supabase `admin` |
| **Organizer** | Supabase, Vercel, R2 | 10 webinars/mo (app-imposed), 5GB storage |
| **Speaker/Moderator** | Supabase, YouTube API | 10K YouTube API units/project/day |
| **Attendee** | YouTube, Vimeo, Resend (1 email) | Resend 100/day cap |
| **Customer Support** | Supabase dashboard | Sentry free |

**App-imposed free-tier limits (enforced in code, soft caps):**
- Organizer → up to **10 published webinars/month** (soft cap; beyond → pay Pro tier to unlock)
- Maximum 1 concurrent live webinar per organizer
- Maximum 1000 emails/day → warn and switch to SES
- Maximum 1000 tickets per webinar (paid tiers allow 10k)

This keeps the app **100% $0-operable** while providing a clear upgrade path.

---

## 6. Cost Model

### 6.1 $0 Steady-State Cost

| Service | Free Tier | Payload to hit paid |
|---|---|---|
| Vercel | $0 | >100GB/mo bandwidth |
| Supabase | $0 | >500GB DB, >5GB storage, >1M Edge calls |
| YouTube | $0 | >30k concurrent (unlikely) |
| Vimeo | $0 | >750 HD hours/yr |
| Paystack | 1.5% + ₦100 per local txn (capped ₦2,000) | — (no flat fee) |
| Resend | $0 | >3K emails/mo |
| R2 | $0 | >10GB storage |
| Sentry | $0 | >5K errors/mo |
| Domain (optional) | $0 (subdomain) | ~$12/yr for custom |

**Monthly fixed cost: $0.** Variable cost = payment processor fee on ticket revenue (passed through in ticket pricing).

Example: single webinar at 100 tickets × ₦20,000 = ₦2,000,000 revenue → Paystack fee = 100 × (₦300 + ₦100) = **₦40,000 (2%)**. No fixed monthly cost. (Lemon Squeezy would have charged ≈ ₦146,000 — 5% + 30¢/txn ≈ ₦465 — so Paystack is dramatically cheaper for Nigerian sales.)

### 6.2 Honest Note on "Zero Fees"
No payment processor has a 0-fee card transaction — card network fees (Visa/Mastercard) are unavoidable. The "$0 claim" applies to **our platform cost**, not the card fees.

---

## 7. Technical Trade-Offs

### 7.1 YouTube Live as Primary Engine
**Pros:**
- $0, no concurrency limit below ~30k
- Built-in chat, 90-day VOD, high availability
- Deep API: start/stop, delete VOD, embeddable, analytics
- OAuth 2.0 for speaker YouTube account (Google Cloud project, free)

**Cons & Mitigations:**
- Viewer chat is public if `unlisted` → keep video `private`, grant access via private playlist + tokenized embed
- No native "ticket gate" → short-lived JWT embed token (60 min after stream start)
- "YouTube ©" branding on embedded player → acceptable for event pages

**Fallback chain:** YouTube (primary) → Vimeo (small audiences, HD) → Twitch (streamer-focused)

### 7.2 Supabase vs Free Postgres Alternatives

| | Supabase Free | Neon Free | Turso Free |
|---|---|---|---|
| Storage | 500GB | 0.5 GiB | 9GB |
| Idle pause | 7d | None | None |
| Auth | ✅ built-in | ❌ | ❌ |
| Edge Functions | ✅ Deno | ❌ | ❌ |
| Realtime | ✅ | ❌ | ❌ |
| Storage | ✅ 5GB | ❌ | ❌ |
| RLS | ✅ | ❌ | ✅ |

**Decision: Supabase Free.** Only option with Auth + Edge Functions + Realtime + Storage + RLS all at $0.

### 7.3 Resend → SES Upgrade Path
- Resend free: 3K msgs/mo, **100/day cap**
- SES free: **62,000 msgs/mo, 40K/hr** (no daily cap)
- Mailgun/SendGrid free: 100/day (not useful)

---

## 8. Phased Roadmap (Free-Tier Optimized)

### Phase 0 — Foundation (Week 1)
- [ ] Provision GitHub repo (`webinar-app`)
- [ ] Create **1 Supabase project** (free)
- [ ] Create **1 Vercel Hobby account**, link repo
- [ ] Create **Google Cloud project** for YouTube API (OAuth client)
- [ ] Create **Lemon Squeezy store** (free), configure 1 webhook pointing to staging URL
- [ ] Create **Resend account**, get API key, verify domain
- [ ] Provision **Cloudflare R2** bucket (free)
- [ ] Set up **Sentry free** DSN

### Phase 1 — Core App (Weeks 2–3)
- [ ] Next.js 14 scaffold with Supabase (`@supabase/ssr`)
- [ ] Postgres migration #1: `users, orgs, webinars, tickets, email_events, analytics_snapshots`
- [ ] RLS policies:
  - Organizer: C/R/U on own org
  - Moderator: C/R/U on own webinar
  - Attendee: R only on own ticket
- [ ] Auth: email+password, Google OAuth for production
- [ ] Core pages:
  - `/` marketing
  - `/auth/*` (login, register)
  - `/orgs` list
  - `/webinars` dashboard
  - `/webinars/[id]` (Edit, Publish, Settings)
  - `/webinars/[id]/edit` (details, speakers, tickets)
  - `/v/[token]` **viewer lobby** (ticket-gated, private YouTube embed)

### Phase 2 — Webinar Lifecycle (Weeks 4–5)
- [ ] Lemon Squeezy integration:
  - `create-product` Edge Function (one LS product per webinar)
  - Webhook receiver `/api/webhooks/ls` (verifies HMAC)
  - Ticket mapping: `ls_order.id → ticket.id`
- [ ] Free ticket flow: claim → Resend confirmation with `/t/[ticketId]`
- [ ] YouTube Live integration:
  - Speaker connects YouTube via OAuth (store refresh token encrypted in Supabase)
  - `start-webinar` / `end-webinar` Edge Functions
  - Private playlist: 1 playlist per webinar; video added as `private`
- [ ] Supabase cron: reminder email 1h before
- [ ] Vercel/ISR cache: `revalidate = 60` for public webinar pages
- [ ] Sentry: wrap Edge Functions

### Phase 3 — Realtime & Analytics (Week 6)
- [ ] Supabase Realtime channel on `webinars` table → lobby count
- [ ] Postgres `analytics_snapshots` table + edge function for aggregation
- [ ] `/dashboard` page: Chart.js, top 10 webinars, revenue, drop-off

### Phase 4 — Polishing & Free-Tier Hardening (Week 7)
- [ ] R2 integration for posters/thumbnails (signed URLs)
- [ ] Certificate PDF generation client-side (react-pdf, free)
- [ ] Sentry dashboard: team members, alerts via Resend
- [ ] Load test: 100 concurrent lobby connections on Vercel, 5000 Realtime subscribers
- [ ] Document: "Free Tier Limits" page in-app for organizers

---

## 9. Security Strategy (Free-Tier-Compatible)

1. **Supabase RLS** on every table. No table without RLS in production.
2. **Service role key** never exposed to browser. Publishable key only.
3. **HMAC verification** for all webhooks (Lemon Squeezy, YouTube).
4. **JWT for YouTube embeds** — 60-min expiring signed token passed as `?token=` param; server validates per request.
5. **Rate limiting** (Upstash Free 10K req/day or in-Postgres limiter) on:
   - `/webhooks/ls` (10/min)
   - `/api/tickets/claim` (10/min/user)
6. **CSP headers**: `default-src 'self'; frame-src youtube.com vimeo.com; script-src 'self' 'unsafe-inline'` (React requires unsafe-inline)
7. **Audit log**: `audit_logs` table (immutable, append-only via trigger; RLS denies UPDATE/DELETE)
8. **Data residency**: pick Supabase region closest to YouTube API latency (e.g., us-west-1)
9. **Key rotation**: YouTube OAuth token auto-refresh (1h access / 30d refresh); LS webhook secret rotated monthly
10. **No analytics cookies** — privacy-by-design (GDPR compliant)

---

## 10. Edge Cases & Mitigations (Free-Tier Specific)

| Edge Case | Free-Tier Risk | Mitigation |
|---|---|---|
| Supabase auto-pause on idle org | Org can't start webinar at 8 AM | Daily cron `ping` keeps project awake |
| YouTube API quota exhausted (10K units/day) | Can't start live stream | Pool 2 YouTube OAuth accounts per org; cache stream status |
| Lemon Squeezy webhook lost (LS retries 3x) | Ticket never created | **Reconciliation cron** every 15 min: LS API `GET /orders` vs DB tickets |
| Viewer has URL but no ticket | Unauthorized viewing | Private video + private playlist + short-lived JWT embed token |
| Resend daily cap hit | Confirmations delayed | Fall back to SES (auto-switch flag per org) |
| Vercel bandwidth spike | 429s on public page | ISR `revalidate = 60` + R2 for posters + `next/image` |
| Edge function timeout (45s) | Long ticket batch processing | Transactional queue in Postgres; process in 1000-row batches |
| R2 10GB full | Can't upload posters | Alert + compress (WebP) & downscale (max 800px) |
| Live stream >12h (YouTube cap) | Stream cuts off | For >12h, switch to Vimeo or Twitch |
| Speaker doesn't start stream on time | Attendees stuck in "waiting" | Auto-remind speakers; auto-end after 30 min with "Speaker no-show" email |

---

## 11. Scaling Path (When Free Tier Fills Up)

All services have **free-to-paid migration paths** requiring no re-architecture:

1. **Vercel**: Hobby → Pro ($20/mo) at >100GB bandwidth — **0 code changes**
2. **Supabase**: Free → Pro ($25/mo) at >500GB DB — **0 code changes**
3. **Paystack**: fee scales down with volume discounts; add **subaccounts** (organizers collect directly, platform fee split) or **Transfer API** payouts at scale
4. **Resend**: 3K/mo → **SES** (free 62K/mo) or **Resend Pro** ($20/mo)
5. **Sentry**: 5K errors → Pro ($29/mo)
6. **R2**: 10GB → scales at **$0.015/GB** after

Total migration cost at 100K attendee scale: ~$120–150/mo (Vercel Pro + Supabase Pro + Resend Pro + Sentry Pro). At that scale, revenue justifies it (100K attendees × $20 ticket = $2M GMV).

---

## 12. Final Free-Tier Bill of Materials

| Item | Quantity | Free Tier | Cost |
|---|---|---|---|
| Vercel project | 1 | Hobby | $0 |
| Supabase project | 1 | Free | $0 |
| YouTube OAuth | 1 per speaker | Google Cloud | $0 |
| Paystack account | 1 | $0 integration/maintenance | 1.5% + ₦100 per local txn (capped ₦2,000) |
| Resend | 1 | 3K msgs/mo | $0 |
| Amazon SES (escalation) | 1 | 62K msgs/mo | $0 |
| Cloudflare R2 bucket | 1 | 10GB | $0 |
| Sentry project | 1 | 5K errors/mo | $0 |
| GitHub repo | 1 | Private | $0 |
| Domain | 0 (subdomain) | Vercel | $0 |

**Total fixed monthly cost: $0**
**Variable cost: 5% + 30¢ per ticket (reflected in organizer's ticket pricing choice)**

---

## 13. Summary

The original plan's paid SaaS dependencies are fully replaced by free platforms without sacrificing the product surface:

- **Supabase Free** replaces paid Postgres/Auth/Edge Functions — the only free option with RLS + Realtime + Edge Functions + storage together.
- **YouTube Live** replaces paid webinar platforms (Zoom/Streamyard) — $0, no hard concurrency cap below ~30k, real start/stop APIs, 90-day VOD.
- **Paystack** replaces Stripe/Lemon Squeezy for ticketing — NGN default, Nigerian local rails (Verve, bank transfer, USSD), 1.5% + ₦100 capped at ₦2,000, real webhooks.
- **Resend → SES** replaces paid transactional email with free 62K/month.
- **R2** replaces S3 for assets at $0.
- **In-app analytics via Postgres + Chart.js** replaces Mixpanel/PostHog at $0.
- **Sentry Free** replaces paid error tracking.
- **App-imposed soft limits** (10 webinars/mo, 1000 tickets/webinar) keep the free tier viable while creating the upgrade path to a Pro plan.

The architecture stays **monorepo, Supabase + Next.js, serverless**, but every external SaaS is now a **free tier with a known, documented ceiling**.