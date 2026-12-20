-- ============================================================================
-- WebinarHub — 0004_analytics.sql
-- View counters, analytics RPC (organizer-gated), realtime publications.
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- ============ VIEW COUNTER ============
alter table public.webinars add column if not exists view_count int not null default 0;

-- Record a page view (public page calls this once per browser session).
-- Never fails the page load; only counts published webinars.
create or replace function public.record_webinar_view(p_webinar_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.webinars
     set view_count = view_count + 1
   where id = p_webinar_id
     and status = 'published';
end;
$$;

-- ============ ANALYTICS RPC ============
-- SECURITY NOTE: security definer bypasses RLS, so the organizer-ownership
-- check is done explicitly inside the function. Anyone else gets NOT_AUTHORIZED.
create or replace function public.get_webinar_analytics(p_webinar_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_views int;
  v_result jsonb;
begin
  if not exists (
    select 1
    from public.webinars w
    join public.orgs o on o.id = w.org_id
    where w.id = p_webinar_id
      and o.owner_id = auth.uid()
  ) then
    raise exception 'NOT_AUTHORIZED';
  end if;

  select view_count into v_views from public.webinars where id = p_webinar_id;

  select jsonb_build_object(
    'views', coalesce(v_views, 0),

    -- 30-day claim counts (zero-filled)
    'claims_by_day', (
      select coalesce(jsonb_agg(
               jsonb_build_object('date', to_char(gs.day, 'YYYY-MM-DD'), 'count', coalesce(tc.cnt, 0))
               order by gs.day), '[]'::jsonb)
      from generate_series(date_trunc('day', now()) - interval '29 days',
                           date_trunc('day', now()),
                           interval '1 day') as gs(day)
      left join (
        select claimed_at::date as day, count(*) as cnt
        from public.tickets
        where webinar_id = p_webinar_id and status <> 'refunded'
        group by claimed_at::date
      ) tc on tc.day = gs.day::date
    ),

    -- 30-day revenue in kobo (zero-filled)
    'revenue_by_day', (
      select coalesce(jsonb_agg(
               jsonb_build_object('date', to_char(gs.day, 'YYYY-MM-DD'), 'kobo', coalesce(pr.kobo, 0))
               order by gs.day), '[]'::jsonb)
      from generate_series(date_trunc('day', now()) - interval '29 days',
                           date_trunc('day', now()),
                           interval '1 day') as gs(day)
      left join (
        select paid_at::date as day, sum(amount_kobo) as kobo
        from public.payments
        where webinar_id = p_webinar_id and status = 'paid'
        group by paid_at::date
      ) pr on pr.day = gs.day::date
    ),

    'tickets_by_type', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'name', tt.name,
                 'sold', tt.sold,
                 'capacity', tt.capacity,
                 'price_kobo', (tt.price * 100)::bigint)
               order by tt.name), '[]'::jsonb)
      from public.ticket_types tt
      where tt.webinar_id = p_webinar_id
    ),

    'totals', (
      select jsonb_build_object(
        'tickets', (select count(*) from public.tickets
                     where webinar_id = p_webinar_id and status <> 'refunded'),
        'paid', (select count(*) from public.payments
                  where webinar_id = p_webinar_id and status = 'paid'),
        'refunded', (select count(*) from public.payments
                      where webinar_id = p_webinar_id and status = 'refunded'),
        'pending', (select count(*) from public.payments
                     where webinar_id = p_webinar_id and status = 'pending'),
        'revenue_kobo', (select coalesce(sum(amount_kobo), 0) from public.payments
                          where webinar_id = p_webinar_id and status = 'paid'),
        'conversion_pct', case
          when coalesce(v_views, 0) > 0 then
            round((select count(*) from public.tickets
                    where webinar_id = p_webinar_id and status <> 'refunded')::numeric
                  / v_views * 100, 1)
          else 0
        end
      )
    )
  ) into v_result;

  return v_result;
end;
$$;

-- ============ REALTIME PUBLICATIONS ============
-- Enables postgres_changes for live "spots left" (ticket_types) and the
-- organizer new-ticket feed (tickets). RLS still applies to subscribers:
-- anon only receives rows they're allowed to select (published webinars).
do $$
begin
  begin
    alter publication supabase_realtime add table public.ticket_types;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.tickets;
  exception when duplicate_object then null;
  end;
end $$;