-- ============================================================================
-- WebinarHub — 0001_init.sql
-- Schema: profiles, orgs, webinars, speakers, ticket_types, tickets + RLS + RPCs
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- ============ PROFILES ============
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  role text not null default 'organizer' check (role in ('organizer', 'attendee')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Auto-create a profile row whenever a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ ORGS ============
create table if not exists public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.orgs enable row level security;

drop policy if exists "orgs_owner_all" on public.orgs;
create policy "orgs_owner_all" on public.orgs
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- ============ WEBINARS ============
create table if not exists public.webinars (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  title text not null,
  slug text not null unique,
  description text not null default '',
  starts_at timestamptz not null,
  duration_min int not null default 60 check (duration_min between 15 and 720),
  status text not null default 'draft' check (status in ('draft', 'published', 'live', 'ended')),
  cover_image text,
  youtube_video_id text,
  created_at timestamptz not null default now()
);

create index if not exists webinars_org_idx on public.webinars (org_id);
create index if not exists webinars_slug_idx on public.webinars (slug);

alter table public.webinars enable row level security;

-- Anyone (including logged-out visitors) can read published webinars
drop policy if exists "webinars_public_read_published" on public.webinars;
create policy "webinars_public_read_published" on public.webinars
  for select using (status = 'published');

-- Organizers have full access to webinars in their own orgs
drop policy if exists "webinars_owner_select" on public.webinars;
create policy "webinars_owner_select" on public.webinars
  for select using (
    exists (select 1 from public.orgs o where o.id = webinars.org_id and o.owner_id = auth.uid())
  );

drop policy if exists "webinars_owner_insert" on public.webinars;
create policy "webinars_owner_insert" on public.webinars
  for insert with check (
    exists (select 1 from public.orgs o where o.id = webinars.org_id and o.owner_id = auth.uid())
  );

drop policy if exists "webinars_owner_update" on public.webinars;
create policy "webinars_owner_update" on public.webinars
  for update using (
    exists (select 1 from public.orgs o where o.id = webinars.org_id and o.owner_id = auth.uid())
  );

drop policy if exists "webinars_owner_delete" on public.webinars;
create policy "webinars_owner_delete" on public.webinars
  for delete using (
    exists (select 1 from public.orgs o where o.id = webinars.org_id and o.owner_id = auth.uid())
  );

-- ============ SPEAKERS ============
create table if not exists public.speakers (
  id uuid primary key default gen_random_uuid(),
  webinar_id uuid not null references public.webinars (id) on delete cascade,
  name text not null,
  title text not null default '',
  bio text not null default '',
  position int not null default 0
);

create index if not exists speakers_webinar_idx on public.speakers (webinar_id);

alter table public.speakers enable row level security;

drop policy if exists "speakers_public_read" on public.speakers;
create policy "speakers_public_read" on public.speakers
  for select using (
    exists (select 1 from public.webinars w where w.id = speakers.webinar_id and w.status = 'published')
  );

drop policy if exists "speakers_owner_all" on public.speakers;
create policy "speakers_owner_all" on public.speakers
  for all
  using (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = speakers.webinar_id and o.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = speakers.webinar_id and o.owner_id = auth.uid()
    )
  );

-- ============ TICKET TYPES ============
create table if not exists public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  webinar_id uuid not null references public.webinars (id) on delete cascade,
  name text not null,
  price numeric(10,2) not null default 0 check (price >= 0),
  capacity int not null check (capacity > 0),
  sold int not null default 0 check (sold >= 0)
);

create index if not exists ticket_types_webinar_idx on public.ticket_types (webinar_id);

alter table public.ticket_types enable row level security;

drop policy if exists "ticket_types_public_read" on public.ticket_types;
create policy "ticket_types_public_read" on public.ticket_types
  for select using (
    exists (select 1 from public.webinars w where w.id = ticket_types.webinar_id and w.status = 'published')
  );

drop policy if exists "ticket_types_owner_all" on public.ticket_types;
create policy "ticket_types_owner_all" on public.ticket_types
  for all
  using (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = ticket_types.webinar_id and o.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = ticket_types.webinar_id and o.owner_id = auth.uid()
    )
  );

-- ============ TICKETS ============
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  webinar_id uuid not null references public.webinars (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id),
  buyer_name text not null,
  buyer_email text not null,
  code text not null unique,
  status text not null default 'valid' check (status in ('valid', 'used', 'refunded')),
  claimed_at timestamptz not null default now()
);

create index if not exists tickets_webinar_idx on public.tickets (webinar_id);
create index if not exists tickets_email_idx on public.tickets (lower(buyer_email));

alter table public.tickets enable row level security;

-- Only the owning organizer can list tickets (dashboard).
-- Anon users never read/write tickets directly — claiming and lookup go
-- through the security-definer RPCs below (atomic capacity + dup checks).
drop policy if exists "tickets_owner_read" on public.tickets;
create policy "tickets_owner_read" on public.tickets
  for select using (
    exists (
      select 1 from public.webinars w
      join public.orgs o on o.id = w.org_id
      where w.id = tickets.webinar_id and o.owner_id = auth.uid()
    )
  );

-- ============ RPCs ============

-- Claim a ticket atomically: checks published status, capacity and
-- duplicate email, increments sold, inserts the ticket. Returns the row.
create or replace function public.claim_ticket(
  p_webinar_id uuid,
  p_ticket_type_id uuid,
  p_name text,
  p_email text
) returns public.tickets
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.webinars;
  tt public.ticket_types;
  t public.tickets;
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

  update public.ticket_types set sold = sold + 1 where id = p_ticket_type_id;

  insert into public.tickets (webinar_id, ticket_type_id, buyer_name, buyer_email, code)
  values (
    p_webinar_id, p_ticket_type_id, p_name, p_email,
    upper(substr(replace(md5(random()::text), '-', ''), 1, 6))
  )
  returning * into t;

  return t;
end;
$$;

-- Ticket lookup by id. The ticket link itself is the secret for now;
-- Phase 4 tightens this with short-lived signed tokens.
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
  where id = p_ticket_id and status = 'valid';
$$;