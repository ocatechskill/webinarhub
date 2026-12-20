# Phase 3 Plan — Realtime, Analytics & Lifecycle Automation

> Status: **3A + 3B + 3C BUILT** (commits `1f7e77c` + next, awaiting SQL run 0004 + keys to test).
> **3D (Q&A stretch) NOT started** — build-or-defer decision pending.
> Depends on Phase 2 being tested with live keys.
> Constraint carried over: $0 free-tier infrastructure only.

---

## Goals

1. **Analytics** — organizers see how their webinar is performing: views, conversions, revenue over time, ticket-type mix.
2. **Realtime** — live "spots left" counters on public pages and a live lobby headcount for organizers; instant sold-out updates.
3. **Lifecycle automation** — webinars flip `published → live → ended` automatically, and a replay email goes out after the stream ends.
4. **Stretch** — public Q&A with pinned questions during the lobby.

Everything below stays inside the free tiers: Supabase Realtime (free), Postgres RPCs, Chart.js (client-side, free), existing cron route.

---

## 3A — Analytics Foundation

### Schema (migration `0004_analytics.sql`)

```sql
-- Counter cache on webinars (cheap; no event-log bloat)
alter table public.webinars add column if not exists view_count int not null default 0;

-- Record a view (called once per browser session per webinar, client-side guard
-- via localStorage + server-side no-op dedupe is unnecessary at MVP scale)
create or replace function public.record_webinar_view(p_webinar_id uuid) ...
-- security definer; increments view_count; never fails the page load

-- Organizer-only analytics rollup (JSON blob for Chart.js)
create or replace function public.get_webinar_analytics(p_webinar_id uuid)
returns jsonb ...
-- SECURITY CHECK INSIDE THE RPC: auth.uid() must own the webinar's org,
-- else raise 'NOT_AUTHORIZED' (security definer bypasses RLS!).
-- Returns: {
--   views: number,
--   claims_by_day: [{date, count}],          -- last 30 days
--   revenue_by_day: [{date, kobo}],           -- paid payments
--   tickets_by_type: [{name, sold, capacity, price}],
--   totals: { tickets, paid, refunded, pending, revenue_kobo, conversion_pct }
-- }
```

### Why counters, not an event log
- 500K DB-change events/month free-tier cap — a raw view-events table would burn it on a popular page.
- `view_count` + existing `tickets`/`payments` tables answer every MVP question (views, conversion %, revenue).
- Upgrade path: if day-by-day *view* history is ever needed, add an append-only `webinar_view_events` table with monthly partitioning — noted, not built.

### UI (organizer)
- New tab/section on `/webinars/[id]` → **Analytics**:
  - 4 stat cards: Views, Conversion % (claims ÷ views), Revenue (₦, paid), Refunds
  - **Chart.js line chart**: claims + revenue by day (last 30 days)
  - **Chart.js doughnut**: tickets sold by type
  - Empty state before data exists
- Dependency: `npm i chart.js react-chartjs-2` (both MIT/free).
- Dashboard `/webinars` gains a "Top webinars" strip (views + revenue) using the same RPC.

### Public page instrumentation
- `/w/[slug]` calls `record_webinar_view` once per mount, guarded by
  `sessionStorage` (`viewed:{webinarId}`) so refreshes don't inflate counts.
- Fire-and-forget; failures are silent (analytics must never break ticketing).

---

## 3B — Realtime

### Free-tier budget (Supabase free)
- Realtime: ~200 concurrent connections / 500K messages per month (verify current numbers in dashboard → Realtime usage).
- Mitigations built in: subscribe **only during the lobby window**, presence heartbeats every 30s, batched sold-count updates, unsubscribe on unmount.

### B1 — Live "spots left" on the public page
- Migration: `alter publication supabase_realtime add table public.ticket_types;`
- `/w/[slug]` subscribes:
  ```ts
  supabase.channel(`public:${webinarId}:tickets`)
    .on("postgres_changes",
        { event: "UPDATE", schema: "public", table: "ticket_types",
          filter: `webinar_id=eq.${webinarId}` },
        (payload) => updateSoldCounts(payload.new))
    .subscribe();
  ```
- UI: "🔥 12 spots left" pill; when a type hits capacity → instant "Sold out" styling + disable its radio; toast "A ticket type just sold out".
- RLS already allows anon reads of published webinar ticket types → realtime inherits the same policy.

### B2 — Lobby headcount (presence)
- Ticket page (`/t/[ticketId]`) during the lobby window joins a presence channel:
  ```ts
  const ch = supabase.channel(`webinar:${webinarId}:lobby`);
  ch.on("presence", { event: "sync" }, () => setCount(Object.keys(ch.presenceState()).length));
  ch.subscribe(async (s) => { if (s === "SUBSCRIBED") ch.track({ name: ticket.buyerName }); });
  ```
- Organizer webinar detail shows **"👥 In lobby: N"** (same channel, organizer view) with a pulse indicator.
- Only subscribes while `lobbyOpensAt ≤ now ≤ endsAt` and the tab is visible.

### B3 — Instant confirmation to the organizer
- Organizer detail page subscribes to `tickets` INSERTs (RLS: owner reads) → new-ticket toast + counts refresh without manual reload.

---

## 3C — Lifecycle Automation & Replay Email ✅ BUILT

### `/api/cron/lifecycle` (separate route, same CRON_SECRET protection)
Runs every 15 min (vercel.json; GitHub-Actions fallback):

| Condition | Action |
|---|---|
| `published` AND `starts_at ≤ now` | status → `live` |
| `live` AND `now > starts_at + duration_min` | status → `ended` |
| transition to `ended` | send **replay email** to all `valid` tickets (once — `email_events` type `replay`, dedupe index already exists) |

- Replay email template: "Missed it? Replay is live for 90 days" + ticket link (ticket page already has the replay state UI).
- Ticket page: when webinar `status = 'live'` → skip lobby, show embed immediately; `ended` → replay card (already built).

### Why cron and not DB triggers
- Free-tier Supabase has no `pg_cron` access without extra setup; we already have a Vercel-cron-compatible endpoint pattern and a GitHub-Actions fallback. One mechanism for reminders + lifecycle = simpler ops.

---

## 3D — Stretch: Public Q&A (only if 3A–3C land cleanly)

- Table `qa_questions` (id, webinar_id, question, asked_by, pinned bool, created_at) — RLS: anon INSERT (rate-limited by a simple per-IP… MVP: per-email dedupe), organizer can pin/hide, public read for published webinars.
- Realtime on the table; lobby page shows a Q&A panel; pinned questions highlighted.
- Abuse control for MVP: one question per email per webinar (unique index), profanity filter skipped, organizer moderation (hide) only.
- Decision point: **build or defer** — it's the only piece with real abuse surface; defer to Phase 4 if time is short.

---

## Execution Order & Testing

| Step | Deliverable | How we test it (UI-first, as before) |
|---|---|---|
| 1 | `0004_analytics.sql` + `record_webinar_view` + `get_webinar_analytics` | Run SQL; curl RPC with anon key → NOT_AUTHORIZED (proves the auth check); as organizer → JSON |
| 2 | Chart.js analytics section on `/webinars/[id]` | Open page, seed a few claims/views, charts render; conversion % math checked by hand |
| 3 | Realtime sold-counts on `/w/[slug]` | Two browser windows: claim the last VIP seat in one → other window shows "Sold out" instantly, no refresh |
| 4 | Lobby presence headcount | Two windows on ticket pages during lobby window → organizer detail shows "In lobby: 2" |
| 5 | Lifecycle cron + replay email | Set a webinar starting 2 min out → run cron manually (curl) → status flips to `live`; move `starts_at` to the past → `ended` + replay email logged in `email_events` |
| 6 | (Stretch) Q&A | Ask from two emails, pin one, verify public ordering |

Each step: build → `npm run build` → commit → push → hand you a 2-minute test script → fix feedback → next step. Same loop as Phases 1–2.

---

## Dependencies & Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Phase 2 still untested (keys not in) | Analytics charts render empty; realtime untested with real traffic | Finish Phase 2 testing first — this plan can be *built* now but *validated* properly after keys land |
| `get_webinar_analytics` is security-definer | An auth bug = analytics leak | Explicit `auth.uid()` org-ownership check inside the RPC + anon-key curl test in step 1 |
| Realtime message volume on viral pages | Free-tier cap (500K msgs/mo) | Subscribe only in lobby windows; presence heartbeat 30s; if a page goes viral, disable B2 for that webinar via env flag |
| Chart.js bundle size | +~60KB gzip on analytics pages | Lazy-load the chart components (dynamic import) so ticket pages stay lean |
| Status auto-flip vs organizer intent | Organizer may want `live` before `starts_at` | `live` flip is time-based only for MVP; manual override button on detail page (sets status directly) |

## Out of Scope (stays in Phase 4)
- Vercel deployment + production webhook URL + Sentry
- JWT-gated embed tokens (currently: unlisted video + ticket-gated lobby)
- Paystack live mode / KYC, Resend domain verification
- Payouts to organizers (Transfer API / subaccounts)
- Email open/click tracking