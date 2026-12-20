-- ============================================================================
-- WebinarHub — seed.sql (OPTIONAL demo data)
-- Run AFTER: 0001_init.sql AND after you register your first account in the app.
-- Creates a demo org ("Chigozie Labs") owned by the first registered user,
-- one published webinar (with speakers + ticket types + a demo ticket) and
-- one draft webinar.
-- ============================================================================

do $$
declare
  v_user uuid;
  v_email text;
  v_name text;
  v_org uuid;
  v_wb1 uuid;
  v_wb2 uuid;
  v_tt1 uuid;
  v_tt2 uuid;
begin
  select id, email, name into v_user, v_email, v_name
  from auth.users order by created_at limit 1;

  if v_user is null then
    raise exception 'No user found. Register an account in the app first, then run this seed.';
  end if;

  -- Demo org (skip if it already exists)
  insert into public.orgs (name, slug, owner_id)
  values ('Chigozie Labs', 'chigozie-labs', v_user)
  on conflict (slug) do nothing;

  select id into v_org from public.orgs where slug = 'chigozie-labs';

  -- Published webinar: starts in 3 days at 17:00 local-ish (server time)
  insert into public.webinars (org_id, title, slug, description, starts_at, duration_min, status)
  values (
    v_org,
    'Building Free-Tier SaaS That Scales',
    'free-tier-saas-' || substr(replace(md5(random()::text), '-', ''), 1, 4),
    'A practical walkthrough of architecting and running a production SaaS entirely on free tiers — Supabase, Vercel, YouTube Live and more. Learn the limits, the failure modes, and the upgrade paths.',
    date_trunc('day', now()) + interval '3 days' + interval '17 hours',
    90,
    'published'
  )
  returning id into v_wb1;

  insert into public.speakers (webinar_id, name, title, bio, position)
  values (v_wb1, 'Chigozie Okafor', 'Founder, Chigozie Labs', 'Builds products on $0 infrastructure budgets.', 0);

  insert into public.ticket_types (webinar_id, name, price, capacity, sold)
  values (v_wb1, 'General Admission', 0, 500, 0)
  returning id into v_tt1;

  insert into public.ticket_types (webinar_id, name, price, capacity, sold)
  values (v_wb1, 'VIP Front Row', 19.00, 50, 0)
  returning id into v_tt2;

  -- One demo ticket for the seeded user (idempotent)
  insert into public.tickets (webinar_id, ticket_type_id, buyer_name, buyer_email, code)
  select v_wb1, v_tt1,
         coalesce(nullif(v_name, ''), split_part(v_email, '@', 1)),
         v_email,
         upper(substr(replace(md5(random()::text), '-', ''), 1, 6))
  where not exists (
    select 1 from public.tickets t
    where t.webinar_id = v_wb1 and lower(t.buyer_email) = lower(v_email)
  );

  update public.ticket_types
     set sold = (
       select count(*) from public.tickets t
       where t.webinar_id = v_wb1 and t.ticket_type_id = v_tt1 and t.status <> 'refunded'
     )
   where id = v_tt1;

  -- Draft webinar: starts in 10 days at 14:00
  insert into public.webinars (org_id, title, slug, description, starts_at, duration_min, status)
  values (
    v_org,
    'Live Q&A: Ticketing Systems Deep Dive',
    'ticketing-deep-dive-' || substr(replace(md5(random()::text), '-', ''), 1, 4),
    'An interactive session covering payment webhooks, ticket gates, reconciliation crons and refund flows — with live Q&A.',
    date_trunc('day', now()) + interval '10 days' + interval '14 hours',
    60,
    'draft'
  )
  returning id into v_wb2;

  insert into public.ticket_types (webinar_id, name, price, capacity, sold)
  values (v_wb2, 'Free Entry', 0, 1000, 0);

  raise notice 'Seed complete. Org: %, published webinar: %, draft webinar: %', v_org, v_wb1, v_wb2;
end;
$$;