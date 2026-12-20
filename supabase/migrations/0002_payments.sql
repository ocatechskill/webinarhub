-- ============================================================================
-- WebinarHub — 0002_payments.sql
-- Paystack integration: payments ledger, pending ticket state, init RPC.
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- ============ TICKETS: add 'pending' status ============
alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets
  add constraint tickets_status_check
  check (status in ('valid', 'pending', 'used', 'refunded'));

-- ============ PAYMENTS LEDGER ============
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,          -- our reference (WBH-XXXXXXXXXX) sent to Paystack
  paystack_id bigint,                      -- Paystack transaction id (filled on webhook/verify)
  access_code text,                        -- Paystack access_code (from initialize response)
  webinar_id uuid not null references public.webinars (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id),
  ticket_id uuid,                          -- linked ticket (pending until payment verified)
  buyer_name text not null,
  buyer_email text not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN',
  channel text check (channel in ('card', 'bank', 'ussd', 'apple_pay', 'google_pay', 'mobile_money', 'unknown')),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'refunded', 'abandoned')),
  paid_at timestamptz,
  webhook_received_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists payments_webinar_idx on public.payments (webinar_id);
create index if not exists payments_status_idx on public.payments (status);
create index if not exists payments_email_idx on public.payments (lower(buyer_email));

alter table public.payments enable row level security;

-- Organizers can read payments for webinars in their orgs.
-- Writes happen ONLY via security-definer RPCs (client) or the service-role
-- key (webhook Edge Function), so there is no anon insert/update policy.
drop policy if exists "payments_owner_read" on public.payments;
create policy "payments_owner_read" on public.payments
  for select using (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = payments.webinar_id and o.owner_id = auth.uid()
    )
  );

-- ============ RPC: initialize a paid-ticket purchase ============
-- Creates payments(pending) + tickets(pending) atomically and returns the
-- data the browser needs to open the Paystack Inline popup.
-- Capacity is NOT incremented here — it commits when payment is verified
-- (webhook or client-verify fallback), preventing abandoned carts from
-- eating seats. Oversell races are resolved in the webhook handler.
create or replace function public.initialize_ticket_payment(
  p_webinar_id uuid,
  p_ticket_type_id uuid,
  p_name text,
  p_email text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.webinars;
  tt public.ticket_types;
  p public.payments;
  v_ref text;
  v_ticket_id uuid;
begin
  select * into w from public.webinars where id = p_webinar_id;
  if not found or w.status <> 'published' then
    raise exception 'WEBINAR_UNAVAILABLE';
  end if;

  select * into tt from public.ticket_types
   where id = p_ticket_type_id and webinar_id = p_webinar_id;
  if not found then
    raise exception 'TICKET_TYPE_NOT_FOUND';
  end if;

  if tt.price <= 0 then
    raise exception 'TICKET_IS_FREE';  -- free tickets use claim_ticket()
  end if;

  if tt.sold >= tt.capacity then
    raise exception 'SOLD_OUT';
  end if;

  if exists (
    select 1 from public.tickets
     where webinar_id = p_webinar_id
       and lower(buyer_email) = lower(p_email)
       and status <> 'refunded'
  ) then
    raise exception 'DUPLICATE_EMAIL';
  end if;

  -- Release any previous unfinished checkout for this email so the buyer can retry
  update public.payments
     set status = 'abandoned'
   where webinar_id = p_webinar_id
     and lower(buyer_email) = lower(p_email)
     and status = 'pending';

  delete from public.tickets t
   where t.status = 'pending'
     and exists (
       select 1 from public.payments p
        where p.ticket_id = t.id and p.status = 'abandoned'
     );

  v_ref := 'WBH-' || upper(substr(replace(md5(random()::text), '-', ''), 1, 10));

  insert into public.payments (reference, webinar_id, ticket_type_id, buyer_name, buyer_email, amount_kobo, currency, status)
  values (v_ref, p_webinar_id, p_ticket_type_id, p_name, p_email,
          round(tt.price * 100)::bigint, 'NGN', 'pending')
  returning * into p;

  insert into public.tickets (webinar_id, ticket_type_id, buyer_name, buyer_email, code, status)
  values (p_webinar_id, p_ticket_type_id, p_name, p_email,
          upper(substr(replace(md5(random()::text), '-', ''), 1, 6)), 'pending')
  returning id into v_ticket_id;

  update public.payments set ticket_id = v_ticket_id where id = p.id;

  return jsonb_build_object(
    'reference', v_ref,
    'amount_kobo', p.amount_kobo,
    'currency', 'NGN',
    'email', p.buyer_email,
    'name', p.buyer_name,
    'ticket_id', v_ticket_id
  );
end;
$$;

-- ============ RPC: lookup payment status (for the pending-ticket page) ============
create or replace function public.get_payment_by_reference(p_reference text)
returns table (
  reference text,
  status text,
  amount_kobo bigint,
  channel text,
  ticket_id uuid,
  paid_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select reference, status, amount_kobo, channel, ticket_id, paid_at
  from public.payments
  where reference = p_reference;
$$;

-- ============ RPC: payment attached to a ticket ============
create or replace function public.get_payment_for_ticket(p_ticket_id uuid)
returns table (
  reference text,
  status text,
  amount_kobo bigint,
  channel text,
  paid_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select reference, status, amount_kobo, channel, paid_at
  from public.payments
  where ticket_id = p_ticket_id;
$$;

-- ============ Replace get_ticket: pending tickets are visible to their holder
-- (the ticket link itself is the secret; full JWT gating lands in Phase 4) ============
create or replace function public.get_ticket(p_ticket_id uuid)
returns table (
  id uuid,
  webinar_id uuid,
  ticket_type_id uuid,
  buyer_name text,
  buyer_email text,
  code text,
  status text,
  claimed_at timestamptz
)
language sql
security definer
set search_path = public
stable
as $$
  select id, webinar_id, ticket_type_id, buyer_name, buyer_email, code, status, claimed_at
  from public.tickets
  where id = p_ticket_id and status in ('valid', 'pending');
$$;