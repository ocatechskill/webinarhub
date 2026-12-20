-- ============================================================================
-- WebinarHub — 0003_email_events.sql
-- Email send log with dedupe (one confirmation + one reminder per ticket).
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

create table if not exists public.email_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  type text not null check (type in ('confirmation', 'reminder', 'replay')),
  provider text not null default 'resend',
  status text not null default 'sent' check (status in ('sent', 'skipped', 'failed')),
  sent_at timestamptz not null default now()
);

create index if not exists email_events_ticket_idx on public.email_events (ticket_id);

-- Dedupe guard: at most one 'sent' email of each type per ticket
create unique index if not exists email_events_dedupe_idx
  on public.email_events (ticket_id, type)
  where status = 'sent';

alter table public.email_events enable row level security;

-- Organizers can read email logs for tickets in their webinars.
-- Writes happen server-side only (service role) — no anon write policy.
drop policy if exists "email_events_owner_read" on public.email_events;
create policy "email_events_owner_read" on public.email_events
  for select using (
    exists (
      select 1
      from public.tickets t
      join public.webinars w on w.id = t.webinar_id
      join public.orgs o on o.id = w.org_id
      where t.id = email_events.ticket_id and o.owner_id = auth.uid()
    )
  );