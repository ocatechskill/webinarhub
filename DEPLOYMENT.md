# Deployment Runbook — WebinarHub on $0 Infrastructure

Target stack: **Vercel Hobby** (app + cron) · **Supabase Free** (DB/auth/realtime) ·
**Paystack** (payments, NGN) · **Resend Free** (email) · **Sentry Free** (errors) ·
**GitHub Actions** (optional cron fallback). Fixed monthly cost: **$0**.

---

## 1. Vercel (hosting)

1. https://vercel.com → **Add New → Project** → import `ocatechskill/webinarhub`
2. **Root Directory:** `webinar-app` (important — the app lives in the subfolder)
3. Framework preset: Next.js (auto-detected)
4. Before deploying, add these **Environment Variables** (all environments):

| Variable | Value | Where to get it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://vdgoqwgwgzvwcagxdeso.supabase.co` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `sb_publishable_…` | Supabase → Settings → API (publishable/anon) |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_…` / legacy `eyJ…` | Supabase → Settings → API → **service role** (secret!) |
| `PAYSTACK_SECRET_KEY` | `sk_test_…` (→ `sk_live_…` after KYC) | Paystack → Settings → API Keys |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | `pk_test_…` (→ `pk_live_…`) | Paystack → Settings → API Keys |
| `RESEND_API_KEY` | `re_…` | resend.com → API Keys |
| `EMAIL_FROM` | `WebinarHub <onboarding@resend.dev>` (test) or your verified domain sender | Resend |
| `NEXT_PUBLIC_APP_URL` | `https://YOUR-APP.vercel.app` (set after first deploy, then redeploy) | Vercel |
| `CRON_SECRET` | any long random string | generate, e.g. `openssl rand -hex 32` |
| `ADMIN_EMAILS` | your email(s), comma-separated | — |
| `NEXT_PUBLIC_ADMIN_EMAILS` | same | — |
| `SENTRY_DSN` | `https://…@….ingest.sentry.io/…` (optional until step 6) | Sentry |
| `NEXT_PUBLIC_SENTRY_DSN` | same DSN (optional) | Sentry |

5. **Deploy.** `vercel.json` cron entries are picked up automatically; Vercel
   sends `Authorization: Bearer $CRON_SECRET` to cron endpoints when that env
   var is set — our routes expect exactly this.
6. Copy the production URL → set `NEXT_PUBLIC_APP_URL` → **redeploy** (env is
   baked at build time for `NEXT_PUBLIC_*`).

> **Vercel Hobby note:** free plan allows up to 2 cron jobs (we use exactly 2).
> If your plan/region restricts schedules, use the GitHub Actions fallback below.

## 2. Supabase (database/auth)

1. Dashboard → **Authentication → URL Configuration**:
   - Site URL: `https://YOUR-APP.vercel.app`
   - Redirect URLs: add `https://YOUR-APP.vercel.app/**`
2. Confirm migrations `0001`–`0004` are all run (SQL Editor).
3. Keep **Confirm email** OFF for launch, or ON for production polish
   (the app handles both flows).

## 3. Paystack (payments)

1. Dashboard → **Settings → Webhooks** → add webhook URL:
   `https://YOUR-APP.vercel.app/api/paystack/webhook`
2. Subscribe to events: `charge.success`, `transfer.success`, `refund.processed`
3. Test with test keys first (Paystack dashboard → Settings → API Keys → test
   toggle). Send a test webhook from the dashboard and check the app logs.
4. **Live mode (before real money):** complete KYC (BVN/NIN, ID, business/CAC
   docs), swap `sk_test/pk_test` → `sk_live/pk_live` in Vercel env, redeploy,
   and flip the admin ledger's mode banner check (it reads the key prefix).

## 4. Resend (email)

1. resend.com → API Keys → create key → set `RESEND_API_KEY` in Vercel.
2. **Test mode:** `EMAIL_FROM=WebinarHub <onboarding@resend.dev>` delivers only
   to the email on your Resend account — fine for launch-week testing.
3. **Production:** add + verify your sending domain (DNS records), then set
   `EMAIL_FROM=WebinarHub <tickets@yourdomain.com>`.

## 5. GitHub Actions cron fallback (optional)

If Vercel crons are unavailable/restricted: **Settings → Secrets and variables
→ Actions** → add `CRON_SECRET` and `APP_URL` (= production URL). The included
workflow `.github/workflows/cron.yml` pings both endpoints every 15 minutes.
All endpoints are idempotent — safe to run alongside Vercel crons.

## 6. Sentry (error tracking)

1. sentry.io → create project → **Next.js**
2. Copy the DSN → set `SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN` in Vercel →
   redeploy. Without a DSN the SDK stays a no-op (placeholders are ignored).
3. Optional (source maps): `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`
   as build-time env vars.

## 7. Post-deploy smoke checklist

- [ ] `/` loads; published webinar pages render with countdown
- [ ] Register → dashboard → create webinar → publish
- [ ] Claim a **free** ticket (incognito) → ticket page + confirmation email
- [ ] **Paid** ticket with a test card → verify → ticket valid → admin ledger shows it
- [ ] `curl https://YOUR-APP/api/cron/lifecycle` without auth → `401`
- [ ] Paystack dashboard → webhook deliveries → 200 responses
- [ ] Vercel → Settings → Crons → both jobs listed, recent invocations 200
- [ ] Force an error (e.g. bad RPC) → appears in Sentry (if configured)
- [ ] `/admin` ledger loads for `ADMIN_EMAILS` account; TEST-mode banner correct
- [ ] Lighthouse on `/w/[slug]`: no CSP violations in console

## 8. Upgrade triggers (when free tiers fill)

| Signal | Action | Cost |
|---|---|---|
| Vercel bandwidth > 100 GB/mo | Vercel Pro | $20/mo |
| Supabase DB > 500 GB or storage > 5 GB | Supabase Pro | $25/mo |
| Resend > 3K emails/mo | Amazon SES (free 62K/mo) or Resend Pro | $0–20/mo |
| Sentry > 5K errors/mo | Sentry Team | $26/mo |
| Ticket volume growing | Paystack volume discounts; consider subaccounts for organizer payouts | fee ↓ |