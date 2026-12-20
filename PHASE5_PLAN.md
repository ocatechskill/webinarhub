# Phase 5 Plan — Post-Launch: Payouts, Attendee Experience & Scale

> Status: **5A BUILT** (migration `0005_payouts.sql`, payouts server lib, 5 API
> routes, webhook transfer events, organizer `/payouts` page, admin Payouts
> tab) — awaiting SQL run + Paystack keys to test. 5B/5C/5D not started.
> Prerequisites: Phases 2–4 tested with real keys, app deployed (DEPLOYMENT.md),
> and the current test queue closed (SQL 0002–0004 + env keys).
> Good news: 5A is **fully developable and testable in Paystack test mode** —
> test charges create a test balance, and test transfers work before live KYC.

---

## 5A — Organizer Payouts (the core of Phase 5)

### Policy (decide before building)
- Platform's Paystack account collects 100% of ticket revenue (current model).
- **Organizer earnings** = paid payments − refunds − estimated Paystack fees
  (1.5% + ₦100 capped ₦2,000 local; 3.9% + ₦100 intl) − **platform commission**
  (launch: 0%; later: 5–10%, disclosed on `/limits`).
- Payout threshold: e.g. ₦5,000 minimum. Schedule: **manual approval MVP**
  (admin clicks "Pay" → transfer fires; webhook updates status). Auto-weekly
  cron is a later option once trust/volume exists.

### Paystack APIs used (Transfer suite)
| Endpoint | Purpose |
|---|---|
| `POST /transfer/recipient` | Register organizer's Nigerian bank account (NUBAN) → returns `recipient_code` |
| `GET /transfer/recipient/:code` | Verify recipient details before paying |
| `POST /transfer` | Send payout (reason: "Webinar ticket payout — {period}") |
| webhook `transfer.success` / `transfer.failed` | Status updates (webhook route already exists — extend it) |

### Schema (migration `0005_payouts.sql`)
```sql
organizer_recipients (
  id uuid pk, org_id → orgs, recipient_code text (paystack),
  bank_name text, account_last4 text, account_name text,
  verified bool default false, created_at
)
payouts (
  id uuid pk, org_id → orgs, amount_kobo bigint,
  status text check (pending|processing|paid|failed),
  paystack_transfer_code text, period_start timestamptz, period_end timestamptz,
  requested_by uuid, requested_at, paid_at, failure_reason text
)
```
Earnings are **computed on the fly** from `payments`/`tickets` (no ledger table
at MVP — materialize later only if volume demands).

RLS: organizers read/write their own recipient row + read own payouts;
writes to `payouts` happen server-side (service role) only.

### UI
- **Organizer** `/payouts`: available balance (with per-webinar earnings
  breakdown), "Add bank account" form (recipient verification shows account
  name before confirming), "Request payout" button (enabled ≥ threshold),
  payout history with status chips.
- **Admin** `/admin` → new "Payouts" tab: pending requests queue with
  earnings math shown, **Approve & Pay** button (calls transfer API),
  failure reasons inline, TEST/LIVE banner already covers mode.

### Test plan (test mode)
1. Test-mode charge → payments row `paid` → earnings appear on `/payouts`
2. Add test recipient (Paystack docs provide test NUBANs) → account name verifies
3. Request payout → admin approves → transfer fires → `transfer.success`
   webhook (or `scripts/simulate-webhook.mjs` extension) flips payout to `paid`
4. Threshold + double-approve guards (idempotency via transfer code)

---

## 5B — Attendee Experience ✅ BUILT (migration `0006_covers_attendance.sql`)

| Feature | Approach (as built) | Notes |
|---|---|---|
| **Cover images** | Supabase Storage bucket `covers` (public read, authenticated upload, owner delete) + upload in webinar form (≤2MB validation, preview, remove) + `next/image` on public page & landing cards | Replaces the deferred R2 idea; one less account |
| **Attendance certificates** | `attended_at`/`attended_source` columns on tickets + `mark_attendance` RPC (organizer path: anytime; attendee path: anonymous, valid ticket, lobby→end window, idempotent) + auto-ping from ticket page during lobby (sessionStorage-guarded) + organizer "Mark" buttons + client-side PDF via `@react-pdf/renderer` (lazy-loaded A4 landscape certificate) | Certificate = name, webinar, date, duration, ticket code |
| **Replay VOD swap** | Organizer pastes the VOD link into the existing YouTube field after stream ends — replay embed already reads it | Zero new schema; documented workflow |

---

## 5C — Hardening & Scale (post-deploy only)

- **JWT-gated embed tokens**: signed 2h tokens for the lobby stream URL so a
  leaked `/t/` link can't be replayed after the event (closes the last MVP
  shortcut from plan §9.4)
- **Public Q&A** (old Phase 3D stretch): build only if launch feedback asks
  for it — it's the highest-abuse feature on the roadmap
- **Load test**: k6 script against deployed `/w/[slug]` + realtime channel
  capacity (free-tier message budget under 100+ concurrent lobby users)
- **Playwright smoke suite** (optional): register → publish → claim → pay
  (test mode) → refund, run in CI
- **Email engagement**: Resend webhooks (`delivery.delivered`, `opened`) →
  update `email_events.status`
- **View history**: daily `webinar_view_events` partitioned table only if
  organizers ask for trend charts beyond 30 days

---

## 5D — Business decisions (non-code, before scale)

- Platform commission % + disclosure wording on `/limits`
- Payout schedule + minimum threshold policy
- Paystack volume-discount review (fees drop at scale — pass through?)
- **Subaccount model evaluation**: organizers connect their own Paystack,
  platform takes `subaccount` split at charge time. Bigger change — only if
  the marketplace grows past what pooled collection + transfers can handle.

---

## Suggested order

1. **5A payouts** (test mode, no KYC needed to build/test) ← start here after launch
2. **5B cover images** (quick win, visible polish)
3. **5B certificates** (needs attendance concept first)
4. **5C hardening** as real traffic appears
5. **5D** decisions when revenue is real