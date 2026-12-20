-- ============================================================================
-- WebinarHub — 0005_payouts.sql
-- Organizer payouts: recipients (Paystack NUBAN), payout requests, earnings RPC.
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- ============ ORGANIZER RECIPIENTS ============
-- One verified bank account per org at MVP (unique org_id); re-registering
-- upserts. The Paystack-side recipient persists; our row points at the
-- current one.
create table if not exists public.organizer_recipients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null unique references public.orgs (id) on delete cascade,
  recipient_code text not null,          -- Paystack recipient_code (RCP_…)
  bank_name text,
  account_last4 text,
  account_name text,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.organizer_recipients enable row level security;

drop policy if exists "recipients_owner_all" on public.organizer_recipients;
create policy "recipients_owner_all" on public.organizer_recipients
  for all
  using (exists (select 1 from public.orgs o where o.id = organizer_recipients.org_id and o.owner_id = auth.uid()))
  with check (exists (select 1 from public.orgs o where o.id = organizer_recipients.org_id and o.owner_id = auth.uid()));

-- ============ PAYOUTS ============
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paid', 'failed')),
  reference text unique,                  -- our idempotency key (PAY-…), sent to Paystack
  paystack_transfer_code text,            -- Paystack transferCode (filled on execute)
  period_start timestamptz,
  period_end timestamptz,
  requested_by uuid references auth.users (id),
  requested_at timestamptz not null default now(),
  executed_at timestamptz,
  paid_at timestamptz,
  failure_reason text
);

create index if not exists payouts_org_idx on public.payouts (org_id);
create index if not exists payouts_status_idx on public.payouts (status);

alter table public.payouts enable row level security;

-- Organizers read their own payouts. INSERT happens only via the
-- request_payout RPC (security definer); UPDATE only server-side
-- (service role: execute route + webhook).
drop policy if exists "payouts_owner_read" on public.payouts;
create policy "payouts_owner_read" on public.payouts
  for select using (
    exists (select 1 from public.orgs o where o.id = payouts.org_id and o.owner_id = auth.uid())
  );

-- ============ RPC: organizer earnings ============
-- Available balance = Σ(paid − refunded − estimated local Paystack fees)
--                   − pending/processing payouts − paid payouts.
-- Fee estimate assumes local NGN rate (1.5% + ₦100, waived under ₦2,500,
-- capped ₦2,000). Admin ledger shows the authoritative figures.
create or replace function public.get_organizer_earnings(p_org_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_result jsonb;
begin
  if not exists (
    select 1 from public.orgs o
    where o.id = p_org_id and o.owner_id = auth.uid()
  ) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select jsonb_build_object(
    'by_webinar', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'webinar_id', w.id,
        'title', w.title,
        'tickets', coalesce(agg.tickets, 0),
        'paid_kobo', coalesce(agg.paid_kobo, 0),
        'refunded_kobo', coalesce(agg.refunded_kobo, 0),
        'fee_kobo', coalesce(agg.fee_kobo, 0),
        'net_kobo', coalesce(agg.paid_kobo, 0) - coalesce(agg.refunded_kobo, 0) - coalesce(agg.fee_kobo, 0)
      ) order by w.title), '[]'::jsonb)
      from public.webinars w
      left join lateral (
        select
          (select count(*) from public.tickets t
            where t.webinar_id = w.id and t.status <> 'refunded') as tickets,
          (select coalesce(sum(p.amount_kobo), 0) from public.payments p
            where p.webinar_id = w.id and p.status = 'paid') as paid_kobo,
          (select coalesce(sum(p.amount_kobo), 0) from public.payments p
            where p.webinar_id = w.id and p.status = 'refunded') as refunded_kobo,
          (select coalesce(sum(round(
              case when (p.amount_kobo / 100.0) < 2500
                   then (p.amount_kobo / 100.0) * 0.015
                   else least((p.amount_kobo / 100.0) * 0.015 + 100, 2000)
              end * 100)::bigint), 0)
            from public.payments p
            where p.webinar_id = w.id and p.status = 'paid') as fee_kobo
      ) agg on true
      where w.org_id = p_org_id
    ),
    'pending_payout_kobo', (
      select coalesce(sum(amount_kobo), 0) from public.payouts
       where org_id = p_org_id and status in ('pending', 'processing')
    ),
    'paid_out_kobo', (
      select coalesce(sum(amount_kobo), 0) from public.payouts
       where org_id = p_org_id and status = 'paid'
    )
  ) into v_result;

  return v_result;
end;
$$;

-- ============ RPC: request a payout ============
-- Validates ownership, minimum (₦5,000 = 500000 kobo), verified recipient,
-- and available balance. Creates a 'pending' payout for admin approval.
create or replace function public.request_payout(p_org_id uuid, p_amount_kobo bigint)
returns public.payouts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient public.organizer_recipients;
  v_net bigint;
  v_pending bigint;
  v_paidout bigint;
  v_available bigint;
  v_period_start timestamptz;
  v_payout public.payouts;
begin
  if not exists (
    select 1 from public.orgs o
    where o.id = p_org_id and o.owner_id = auth.uid()
  ) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  if p_amount_kobo < 500000 then
    raise exception 'BELOW_MINIMUM';
  end if;

  select * into v_recipient
    from public.organizer_recipients
   where org_id = p_org_id and verified
   limit 1;
  if not found then
    raise exception 'NO_RECIPIENT';
  end if;

  -- Net earnings after refunds and estimated fees
  select
    coalesce(sum(case when p.status = 'paid' then p.amount_kobo else 0 end), 0)
    - coalesce(sum(case when p.status = 'refunded' then p.amount_kobo else 0 end), 0)
    - coalesce(sum(
        case when p.status = 'paid' then round(
          case when (p.amount_kobo / 100.0) < 2500
               then (p.amount_kobo / 100.0) * 0.015
               else least((p.amount_kobo / 100.0) * 0.015 + 100, 2000)
          end * 100)::bigint
        else 0 end), 0)
  into v_net
  from public.payments p
  join public.webinars w on w.id = p.webinar_id
  where w.org_id = p_org_id
    and p.status in ('paid', 'refunded');

  select coalesce(sum(amount_kobo), 0) into v_pending
    from public.payouts
   where org_id = p_org_id and status in ('pending', 'processing');

  select coalesce(sum(amount_kobo), 0) into v_paidout
    from public.payouts
   where org_id = p_org_id and status = 'paid';

  v_available := v_net - v_pending - v_paidout;

  if v_available <= 0 then
    raise exception 'NO_BALANCE';
  end if;
  if p_amount_kobo > v_available then
    raise exception 'EXCEEDS_BALANCE';
  end if;

  select coalesce(min(p.paid_at), now()) into v_period_start
    from public.payments p
    join public.webinars w on w.id = p.webinar_id
   where w.org_id = p_org_id and p.status = 'paid';

  insert into public.payouts (org_id, amount_kobo, status, requested_by, period_start, period_end)
  values (p_org_id, p_amount_kobo, 'pending', auth.uid(), v_period_start, now())
  returning * into v_payout;

  return v_payout;
end;
$$;