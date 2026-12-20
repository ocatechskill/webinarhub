// Data layer — Supabase-backed (Phase 2).
// Replaces the Phase 1 localStorage mock. All functions are async; the UI
// calls these same names, so page code stays nearly identical.

import { supabase } from "./supabase";
import { uidSafe } from "./ids";
import type {
  Organization,
  OrganizerEarnings,
  OrganizerRecipient,
  Payout,
  PayoutStatus,
  Payment,
  PaymentChannel,
  PaymentStatus,
  Speaker,
  Ticket,
  TicketPaymentInfo,
  TicketType,
  User,
  Webinar,
  WebinarAnalyticsData,
  WebinarStatus,
} from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: string) => UUID_RE.test(s);

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

// ---- Row mappers (snake_case DB → camelCase app) ----

/* eslint-disable @typescript-eslint/no-explicit-any */

function mapOrg(r: any): Organization {
  return { id: r.id, name: r.name, slug: r.slug, ownerId: r.owner_id };
}

function mapWebinar(r: any): Webinar {
  return {
    id: r.id,
    orgId: r.org_id,
    title: r.title,
    slug: r.slug,
    description: r.description,
    startsAt: r.starts_at,
    durationMin: r.duration_min,
    status: r.status,
    speakers: [],
    ticketTypes: [],
    coverImage: r.cover_image ?? null,
    youtubeVideoId: r.youtube_video_id ?? null,
    viewCount: r.view_count ?? 0,
  };
}

function mapSpeaker(r: any): Speaker {
  return { id: r.id, name: r.name, title: r.title, bio: r.bio };
}

function mapTicketType(r: any): TicketType {
  return { id: r.id, name: r.name, price: Number(r.price), capacity: r.capacity, sold: r.sold };
}

function mapTicket(r: any): Ticket {
  return {
    id: r.id,
    webinarId: r.webinar_id,
    ticketTypeId: r.ticket_type_id,
    buyerName: r.buyer_name,
    buyerEmail: r.buyer_email,
    code: r.code,
    claimedAt: r.claimed_at,
    status: r.status,
    attendedAt: r.attended_at ?? null,
    attendedSource: r.attended_source ?? null,
  };
}

function mapPayment(r: any): Payment {
  return {
    id: r.id,
    reference: r.reference,
    paystackId: r.paystack_id ?? null,
    webinarId: r.webinar_id,
    ticketTypeId: r.ticket_type_id,
    ticketId: r.ticket_id ?? null,
    buyerName: r.buyer_name,
    buyerEmail: r.buyer_email,
    amountKobo: Number(r.amount_kobo),
    currency: r.currency,
    channel: (r.channel ?? null) as PaymentChannel | null,
    status: r.status as PaymentStatus,
    paidAt: r.paid_at ?? null,
    createdAt: r.created_at,
  };
}

function mapTicketPaymentInfo(r: any): TicketPaymentInfo {
  return {
    reference: r.reference,
    status: r.status as PaymentStatus,
    amountKobo: Number(r.amount_kobo),
    channel: (r.channel ?? null) as PaymentChannel | null,
    paidAt: r.paid_at ?? null,
  };
}

async function attachChildren(webinars: Webinar[]): Promise<Webinar[]> {
  if (webinars.length === 0) return webinars;
  const ids = webinars.map((w) => w.id);
  const [{ data: spk }, { data: tts }] = await Promise.all([
    supabase.from("speakers").select("*").in("webinar_id", ids).order("position"),
    supabase.from("ticket_types").select("*").in("webinar_id", ids),
  ]);
  const byWebinar = new Map<string, Webinar>(webinars.map((w) => [w.id, w]));
  for (const s of spk ?? []) {
    const w = byWebinar.get(s.webinar_id);
    if (w) w.speakers.push(mapSpeaker(s));
  }
  for (const t of tts ?? []) {
    const w = byWebinar.get(t.webinar_id);
    if (w) w.ticketTypes.push(mapTicketType(t));
  }
  return webinars;
}

// ---- Webinars ----

export async function listWebinars(orgId?: string): Promise<Webinar[]> {
  let q = supabase.from("webinars").select("*").order("starts_at", { ascending: true });
  if (orgId) q = q.eq("org_id", orgId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return attachChildren((data ?? []).map(mapWebinar));
}

export async function getWebinar(id: string): Promise<Webinar | undefined> {
  const { data, error } = await supabase.from("webinars").select("*").eq("id", id).maybeSingle();
  if (error || !data) return undefined;
  const [w] = await attachChildren([mapWebinar(data)]);
  return w;
}

export async function getWebinarBySlug(slug: string): Promise<Webinar | undefined> {
  const { data, error } = await supabase.from("webinars").select("*").eq("slug", slug).maybeSingle();
  if (error || !data) return undefined;
  const [w] = await attachChildren([mapWebinar(data)]);
  return w;
}

// Free-tier soft cap (see /limits): max 10 published webinars per org per month.
const MONTHLY_PUBLISH_LIMIT = 10;

export async function createWebinar(input: {
  orgId: string;
  title: string;
  description: string;
  startsAt: string;
  durationMin: number;
  speakers: Speaker[];
  ticketTypes: TicketType[];
  youtubeVideoId?: string | null;
  coverImage?: string | null;
}): Promise<Webinar> {
  // Enforce the monthly publishing cap before creating anything
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const { count } = await supabase
    .from("webinars")
    .select("id", { count: "exact", head: true })
    .eq("org_id", input.orgId)
    .eq("status", "published")
    .gte("created_at", monthStart.toISOString());
  if ((count ?? 0) >= MONTHLY_PUBLISH_LIMIT) {
    throw new Error(
      `Free-tier limit reached: ${MONTHLY_PUBLISH_LIMIT} published webinars per month. ` +
        "Unpublish or delete one, or upgrade — see /limits."
    );
  }

  const slug = slugify(input.title) + "-" + uidSafe().slice(0, 4);
  const { data: wb, error } = await supabase
    .from("webinars")
    .insert({
      org_id: input.orgId,
      title: input.title,
      slug,
      description: input.description,
      starts_at: input.startsAt,
      duration_min: input.durationMin,
      status: "draft",
      youtube_video_id: input.youtubeVideoId ?? null,
      cover_image: input.coverImage ?? null,
    })
    .select("*")
    .single();
  if (error || !wb) throw new Error(error?.message ?? "Failed to create webinar");

  if (input.speakers.length > 0) {
    const { error: e2 } = await supabase.from("speakers").insert(
      input.speakers.map((s, i) => ({
        webinar_id: wb.id,
        name: s.name,
        title: s.title,
        bio: s.bio,
        position: i,
      }))
    );
    if (e2) throw new Error(e2.message);
  }
  if (input.ticketTypes.length > 0) {
    const { error: e3 } = await supabase.from("ticket_types").insert(
      input.ticketTypes.map((t) => ({
        webinar_id: wb.id,
        name: t.name,
        price: t.price,
        capacity: t.capacity,
        sold: 0,
      }))
    );
    if (e3) throw new Error(e3.message);
  }
  return (await getWebinar(wb.id))!;
}

export async function updateWebinar(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    startsAt: string;
    durationMin: number;
    speakers: Speaker[];
    ticketTypes: TicketType[];
    youtubeVideoId: string | null;
    coverImage: string | null;
  }>
): Promise<Webinar | undefined> {
  const webinarPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) webinarPatch.title = patch.title;
  if (patch.description !== undefined) webinarPatch.description = patch.description;
  if (patch.startsAt !== undefined) webinarPatch.starts_at = patch.startsAt;
  if (patch.durationMin !== undefined) webinarPatch.duration_min = patch.durationMin;
  if (patch.youtubeVideoId !== undefined) webinarPatch.youtube_video_id = patch.youtubeVideoId;
  if (patch.coverImage !== undefined) webinarPatch.cover_image = patch.coverImage;

  const { error } = await supabase.from("webinars").update(webinarPatch).eq("id", id);
  if (error) throw new Error(error.message);

  // Speakers: replace wholesale (no sales data attached)
  if (patch.speakers !== undefined) {
    const { error: e1 } = await supabase.from("speakers").delete().eq("webinar_id", id);
    if (e1) throw new Error(e1.message);
    if (patch.speakers.length > 0) {
      const { error: e2 } = await supabase.from("speakers").insert(
        patch.speakers.map((s, i) => ({
          webinar_id: id,
          name: s.name,
          title: s.title,
          bio: s.bio,
          position: i,
        }))
      );
      if (e2) throw new Error(e2.message);
    }
  }

  // Ticket types: update existing (preserve sold), insert new, delete unused
  if (patch.ticketTypes !== undefined) {
    const { data: existing, error: e0 } = await supabase
      .from("ticket_types")
      .select("id, sold")
      .eq("webinar_id", id);
    if (e0) throw new Error(e0.message);

    const keep: string[] = [];
    for (const t of patch.ticketTypes) {
      if (isUuid(t.id)) {
        const { error: e1 } = await supabase
          .from("ticket_types")
          .update({ name: t.name, price: t.price, capacity: t.capacity })
          .eq("id", t.id);
        if (e1) throw new Error(e1.message);
        keep.push(t.id);
      } else {
        const { error: e2 } = await supabase.from("ticket_types").insert({
          webinar_id: id,
          name: t.name,
          price: t.price,
          capacity: t.capacity,
          sold: 0,
        });
        if (e2) throw new Error(e2.message);
      }
    }
    for (const row of existing ?? []) {
      if (!keep.includes(row.id) && row.sold === 0) {
        const { error: e3 } = await supabase.from("ticket_types").delete().eq("id", row.id);
        if (e3) throw new Error(e3.message);
      }
    }
  }

  return getWebinar(id);
}

export async function publishWebinar(id: string): Promise<void> {
  const { error } = await supabase.from("webinars").update({ status: "published" }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function unpublishWebinar(id: string): Promise<void> {
  const { error } = await supabase.from("webinars").update({ status: "draft" }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteWebinar(id: string): Promise<void> {
  const { error } = await supabase.from("webinars").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Manual status override (organizer). The lifecycle cron never flips a
 *  manually-set status back — it only advances published/live rows. */
export async function setWebinarStatus(id: string, status: WebinarStatus): Promise<void> {
  const { error } = await supabase.from("webinars").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
}

// ---- Tickets ----

export async function listTickets(webinarId?: string): Promise<Ticket[]> {
  let q = supabase.from("tickets").select("*").order("claimed_at", { ascending: false });
  if (webinarId) q = q.eq("webinar_id", webinarId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapTicket);
}

export async function getTicket(id: string): Promise<Ticket | undefined> {
  const { data, error } = await supabase.rpc("get_ticket", { p_ticket_id: id });
  if (error || !data || data.length === 0) return undefined;
  return mapTicket(data[0]);
}

const CLAIM_ERRORS: Record<string, string> = {
  SOLD_OUT: "This ticket type is sold out.",
  DUPLICATE_EMAIL: "This email already has a ticket for this webinar.",
  WEBINAR_UNAVAILABLE: "This webinar isn't accepting tickets.",
  TICKET_TYPE_NOT_FOUND: "That ticket type no longer exists.",
};

export async function claimTicket(input: {
  webinarId: string;
  ticketTypeId: string;
  buyerName: string;
  buyerEmail: string;
}): Promise<{ ok: true; ticket: Ticket } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc("claim_ticket", {
    p_webinar_id: input.webinarId,
    p_ticket_type_id: input.ticketTypeId,
    p_name: input.buyerName,
    p_email: input.buyerEmail,
  });
  if (error) {
    const code = error.message.replace(/"/g, "").trim();
    return { ok: false, error: CLAIM_ERRORS[code] ?? error.message };
  }
  return { ok: true, ticket: mapTicket(data) };
}

// ---- Auth (Supabase Auth) ----

async function fetchProfile(userId: string, email: string): Promise<User> {
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (data) {
    return {
      id: data.id,
      name: data.name || (email ? email.split("@")[0] : ""),
      email: data.email || email,
      role: data.role,
    };
  }
  return { id: userId, name: email.split("@")[0], email, role: "organizer" };
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<
  | { ok: true; user: User | null; needsConfirmation?: boolean }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });
  if (error) return { ok: false, error: error.message };
  if (!data.session) {
    // Email confirmation is enabled on the project
    return { ok: true, user: null, needsConfirmation: true };
  }
  return { ok: true, user: await fetchProfile(data.user!.id, email) };
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    const msg =
      error?.message === "Invalid login credentials"
        ? "Invalid email or password."
        : error?.message ?? "Login failed.";
    return { ok: false, error: msg };
  }
  return { ok: true, user: await fetchProfile(data.user.id, data.user.email ?? email) };
}

export async function logoutUser(): Promise<void> {
  await supabase.auth.signOut();
}

export async function currentUser(): Promise<User | null> {
  const { data } = await supabase.auth.getSession();
  const u = data.session?.user;
  if (!u) return null;
  return fetchProfile(u.id, u.email ?? "");
}

// ---- Payments (Paystack, NGN) ----

const INIT_ERRORS: Record<string, string> = {
  SOLD_OUT: "This ticket type is sold out.",
  DUPLICATE_EMAIL: "This email already has a ticket for this webinar.",
  WEBINAR_UNAVAILABLE: "This webinar isn't accepting tickets.",
  TICKET_TYPE_NOT_FOUND: "That ticket type no longer exists.",
  TICKET_IS_FREE: "This ticket is free — use the free claim form instead.",
};

export async function initializeTicketPayment(input: {
  webinarId: string;
  ticketTypeId: string;
  buyerName: string;
  buyerEmail: string;
}): Promise<
  | { ok: true; data: { reference: string; amountKobo: number; ticketId: string } }
  | { ok: false; error: string }
> {
  const { data, error } = await supabase.rpc("initialize_ticket_payment", {
    p_webinar_id: input.webinarId,
    p_ticket_type_id: input.ticketTypeId,
    p_name: input.buyerName,
    p_email: input.buyerEmail,
  });
  if (error) {
    const code = error.message.replace(/"/g, "").trim();
    return { ok: false, error: INIT_ERRORS[code] ?? error.message };
  }
  return {
    ok: true,
    data: {
      reference: data.reference,
      amountKobo: Number(data.amount_kobo),
      ticketId: data.ticket_id,
    },
  };
}

export async function getPaymentForTicket(ticketId: string): Promise<TicketPaymentInfo | null> {
  const { data, error } = await supabase.rpc("get_payment_for_ticket", { p_ticket_id: ticketId });
  if (error || !data || data.length === 0) return null;
  return mapTicketPaymentInfo(data[0]);
}

export async function listPayments(webinarId?: string): Promise<Payment[]> {
  let q = supabase.from("payments").select("*").order("created_at", { ascending: false });
  if (webinarId) q = q.eq("webinar_id", webinarId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapPayment);
}

// ---- Analytics (Phase 3A) ----

/** Fire-and-forget page-view counter. Never throws. */
export async function recordWebinarView(webinarId: string): Promise<void> {
  try {
    await supabase.rpc("record_webinar_view", { p_webinar_id: webinarId });
  } catch {
    // analytics must never break the page
  }
}

export async function getWebinarAnalytics(webinarId: string): Promise<WebinarAnalyticsData | null> {
  const { data, error } = await supabase.rpc("get_webinar_analytics", { p_webinar_id: webinarId });
  if (error || !data) return null;
  return data as WebinarAnalyticsData;
}

// ---- Payouts (Phase 5A) ----

function mapPayout(r: any): Payout {
  return {
    id: r.id,
    orgId: r.org_id,
    amountKobo: Number(r.amount_kobo),
    status: r.status as PayoutStatus,
    reference: r.reference ?? null,
    paystackTransferCode: r.paystack_transfer_code ?? null,
    periodStart: r.period_start ?? null,
    periodEnd: r.period_end ?? null,
    requestedAt: r.requested_at,
    executedAt: r.executed_at ?? null,
    paidAt: r.paid_at ?? null,
    failureReason: r.failure_reason ?? null,
    orgName: r.orgs?.name,
  };
}

export async function getOrganizerEarnings(orgId: string): Promise<OrganizerEarnings> {
  const { data, error } = await supabase.rpc("get_organizer_earnings", { p_org_id: orgId });
  if (error) throw new Error(error.message);
  const raw = data as {
    by_webinar: {
      webinar_id: string;
      title: string;
      tickets: number;
      paid_kobo: number;
      refunded_kobo: number;
      fee_kobo: number;
      net_kobo: number;
    }[];
    pending_payout_kobo: number;
    paid_out_kobo: number;
  };
  const byWebinar = (raw?.by_webinar ?? []).map((w) => ({
    webinarId: w.webinar_id,
    title: w.title,
    tickets: Number(w.tickets),
    paidKobo: Number(w.paid_kobo),
    refundedKobo: Number(w.refunded_kobo),
    feeKobo: Number(w.fee_kobo),
    netKobo: Number(w.net_kobo),
  }));
  const pendingPayoutKobo = Number(raw?.pending_payout_kobo ?? 0);
  const paidOutKobo = Number(raw?.paid_out_kobo ?? 0);
  const net = byWebinar.reduce((sum, w) => sum + w.netKobo, 0);
  return {
    byWebinar,
    pendingPayoutKobo,
    paidOutKobo,
    availableKobo: Math.max(0, net - pendingPayoutKobo - paidOutKobo),
  };
}

export async function listMyPayouts(): Promise<Payout[]> {
  const { data, error } = await supabase
    .from("payouts")
    .select("*")
    .order("requested_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapPayout);
}

export async function getMyRecipient(orgId: string): Promise<OrganizerRecipient | null> {
  const { data, error } = await supabase
    .from("organizer_recipients")
    .select("*")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id,
    orgId: data.org_id,
    recipientCode: data.recipient_code,
    bankName: data.bank_name,
    accountLast4: data.account_last4,
    accountName: data.account_name,
    verified: data.verified,
  };
}

const PAYOUT_ERRORS: Record<string, string> = {
  BELOW_MINIMUM: "Minimum payout is ₦5,000.",
  NO_RECIPIENT: "Add and verify your bank account first.",
  NO_BALANCE: "No available balance to pay out.",
  EXCEEDS_BALANCE: "Amount exceeds your available balance.",
  NOT_AUTHORIZED: "Not authorized for this organization.",
};

export async function requestPayout(
  orgId: string,
  amountKobo: number
): Promise<{ ok: true; payout: Payout } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc("request_payout", {
    p_org_id: orgId,
    p_amount_kobo: amountKobo,
  });
  if (error) {
    const code = error.message.replace(/"/g, "").trim();
    return { ok: false, error: PAYOUT_ERRORS[code] ?? error.message };
  }
  return { ok: true, payout: mapPayout(data) };
}

// ---- Org helper ----

export async function ensureOrg(): Promise<Organization> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) throw new Error("Not logged in.");

  const { data: orgs, error: e1 } = await supabase
    .from("orgs")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(1);
  if (e1) throw new Error(e1.message);
  if (orgs && orgs.length > 0) return mapOrg(orgs[0]);

  const name = "My Organization";
  const { data: created, error: e2 } = await supabase
    .from("orgs")
    .insert({ name, slug: slugify(name) + "-" + uidSafe().slice(0, 4), owner_id: userId })
    .select("*")
    .single();
  if (e2 || !created) throw new Error(e2?.message ?? "Failed to create organization");
  return mapOrg(created);
}