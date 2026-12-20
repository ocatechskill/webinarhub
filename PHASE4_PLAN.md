# Phase 4 Plan — Deployment, Hardening & Free-Tier Polish

> Status: **IN PROGRESS**. Goal: take the app from "works on localhost" to
> "live on $0 infrastructure with monitoring and guardrails".

---

## 4A — Production Deployment (runbook: `DEPLOYMENT.md`)

- [x] `vercel.json` cron config (reminders + lifecycle, */15)
- [x] GitHub Actions cron fallback (`.github/workflows/cron.yml`) — free on
      public repos; both crons are idempotent so double-firing is safe
- [x] Security headers (CSP, X-Frame-Options, nosniff, Referrer-Policy,
      Permissions-Policy) in `next.config.mjs`
- [x] Deployment runbook covering: Vercel import + env vars, Supabase auth
      URLs, Paystack webhook + live-mode KYC, Resend domain/sender, GitHub
      secrets, Sentry project, post-deploy smoke checklist

## 4B — Monitoring & Error Handling

- [x] `@sentry/nextjs` wired (client + server configs, `instrumentation.ts`),
      **DSN-gated**: placeholder DSN = no-op, real DSN = full capture
- [x] Global `error.tsx` boundary (friendly UI + retry) and `not-found.tsx`
- [ ] Sentry alerts via email (Sentry free tier limitation — check dashboard
      rules after first real DSN)

## 4C — Free-Tier Transparency & Guardrails

- [x] Public `/limits` page: every free-tier cap, the app's soft limits, and
      upgrade paths (matches IMPLEMENTATION_PLAN.md §5–6)
- [x] **Enforce** the 10-webinars/month organizer cap in `createWebinar`
      (previously only displayed, not enforced)
- [ ] Load testing (needs a deployed URL — k6/autocannon script deferred)

## 4D — Backlog (deferred, with reasons)

| Item | Why deferred |
|---|---|
| Cover-image upload (R2 or Supabase Storage) | Needs Cloudflare/Storage bucket decision; no UI depends on it yet |
| Attendance certificates (react-pdf) | Needs an "attended" concept first (webinar `ended` + lobby join event) |
| Public Q&A (Phase 3D stretch) | Only feature with real abuse surface; decide after launch feedback |
| Organizer payouts (Paystack Transfer API / subaccounts) | Phase 5 — needs live KYC + payout policy first |
| JWT-gated YouTube embed tokens | Unlisted video + ticket-gated lobby is adequate for MVP; tighten if abuse appears |
| Stripe (international cards at scale) | Paystack already handles intl cards at 3.9% + ₦100 |
| Playwright/E2E test suite | Post-launch; manual test scripts have covered each phase |

---

## Deployment order (summary — full detail in DEPLOYMENT.md)

1. Push repo (done — everything is on GitHub)
2. Vercel: import → env vars → deploy → copy production URL
3. Supabase: Auth site URL + redirect URLs → production URL
4. Paystack: webhook → `https://<app>/api/paystack/webhook` (test mode first)
5. Resend: API key (+ domain verification optional in test mode)
6. Sentry: create Next.js project → paste DSNs → redeploy
7. GitHub: secrets `CRON_SECRET` + `APP_URL` (only if using Actions cron)
8. Smoke-test the production checklist