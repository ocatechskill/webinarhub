-- ============================================================================
-- WebinarHub — 0006_covers_attendance.sql
-- Cover images (Supabase Storage bucket) + attendance tracking + RPC.
-- Run in: Supabase Dashboard → SQL Editor → New query → paste → Run
-- Safe to re-run (idempotent).
-- ============================================================================

-- ============ COVER IMAGES: storage bucket ============
insert into storage.buckets (id, name, public)
values ('covers', 'covers', true)
on conflict (id) do nothing;

-- Public read (webinar pages are public)
drop policy if exists "covers_public_read" on storage.objects;
create policy "covers_public_read" on storage.objects
  for select using (bucket_id = 'covers');

-- Any authenticated user may upload (paths are namespaced by orgId in the app)
drop policy if exists "covers_auth_upload" on storage.objects;
create policy "covers_auth_upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'covers');

-- Owners may delete their own uploads
drop policy if exists "covers_owner_delete" on storage.objects;
create policy "covers_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'covers' and owner = auth.uid());

-- ============ ATTENDANCE on tickets ============
alter table public.tickets add column if not exists attended_at timestamptz;
alter table public.tickets add column if not exists attended_source text
  check (attended_source in ('attendee', 'organizer'));

create index if not exists tickets_attended_idx on public.tickets (attended_at)
  where attended_at is not null;

-- ============ RPC: mark attendance ============
-- One function, two paths:
--   • Organizer (authenticated, owns the webinar's org) → can mark anytime
--   • Attendee (anonymous, ticket link is the secret)   → only with a valid
--     ticket inside the joinable window (lobby open → stream end)
-- Idempotent: first mark wins; repeat calls return true without changes.
create or replace function public.mark_attendance(p_ticket_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.tickets;
  w public.webinars;
  v_is_owner boolean;
begin
  select * into t from public.tickets where id = p_ticket_id;
  if not found then
    return false;
  end if;
  if t.attended_at is not null then
    return true; -- already marked; idempotent
  end if;

  -- Organizer path
  select exists (
    select 1
    from public.webinars w2
    join public.orgs o on o.id = w2.org_id
    where w2.id = t.webinar_id
      and o.owner_id = auth.uid()
  ) into v_is_owner;

  if v_is_owner then
    update public.tickets
       set attended_at = now(), attended_source = 'organizer'
     where id = p_ticket_id and attended_at is null;
    return true;
  end if;

  -- Attendee path (anonymous): valid ticket within the joinable window
  select * into w from public.webinars where id = t.webinar_id;
  if t.status <> 'valid' then
    return false;
  end if;
  if now() < w.starts_at - interval '15 minutes'
     or now() > w.starts_at + (w.duration_min || ' minutes')::interval then
    return false;
  end if;

  update public.tickets
     set attended_at = now(), attended_source = 'attendee'
   where id = p_ticket_id and attended_at is null;
  return true;
end;
$$;