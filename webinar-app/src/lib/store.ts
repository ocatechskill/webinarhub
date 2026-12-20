// Mock data layer backed by localStorage.
// Phase 2 replaces every function here with Supabase queries — the UI does not change.

import type {
  Organization,
  Speaker,
  Ticket,
  TicketType,
  User,
  Webinar,
} from "./types";

const STORE_KEY = "webinar_store_v1";
const SESSION_KEY = "webinar_session_v1";

interface Store {
  orgs: Organization[];
  users: User[];
  webinars: Webinar[];
  tickets: Ticket[];
}

const uid = () => Math.random().toString(36).slice(2, 10);
const code = () =>
  Array.from({ length: 6 }, () =>
    "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".charAt(Math.floor(Math.random() * 32))
  ).join("");

function daysFromNow(days: number, hour = 17): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function seed(): Store {
  const org: Organization = {
    id: "org_demo",
    name: "Chigozie Labs",
    slug: "chigozie-labs",
    ownerId: "user_demo",
  };
  const user: User = {
    id: "user_demo",
    name: "Demo Organizer",
    email: "demo@webinar.app",
    role: "organizer",
  };
  const tt = (name: string, price: number, capacity: number): TicketType => ({
    id: uid(),
    name,
    price,
    capacity,
    sold: 0,
  });
  const webinar1: Webinar = {
    id: "wb_demo1",
    orgId: org.id,
    title: "Building Free-Tier SaaS That Scales",
    slug: "free-tier-saas",
    description:
      "A practical walkthrough of architecting and running a production SaaS entirely on free tiers — Supabase, Vercel, YouTube Live and more. Learn the limits, the failure modes, and the upgrade paths.",
    startsAt: daysFromNow(3, 17),
    durationMin: 90,
    status: "published",
    speakers: [
      {
        id: uid(),
        name: "Chigozie Okafor",
        title: "Founder, Chigozie Labs",
        bio: "Builds products on $0 infrastructure budgets.",
      },
    ],
    ticketTypes: [
      { ...tt("General Admission", 0, 500), sold: 12 },
      { ...tt("VIP Front Row", 19, 50), sold: 3 },
    ],
    coverImage: null,
    youtubeVideoId: null,
  };
  const webinar2: Webinar = {
    id: "wb_demo2",
    orgId: org.id,
    title: "Live Q&A: Ticketing Systems Deep Dive",
    slug: "ticketing-deep-dive",
    description:
      "An interactive session covering payment webhooks, ticket gates, reconciliation crons and refund flows — with live Q&A.",
    startsAt: daysFromNow(10, 14),
    durationMin: 60,
    status: "draft",
    speakers: [],
    ticketTypes: [{ ...tt("Free Entry", 0, 1000), sold: 0 }],
    coverImage: null,
    youtubeVideoId: null,
  };
  return { orgs: [org], users: [user], webinars: [webinar1, webinar2], tickets: [] };
}

export function loadStore(): Store {
  if (typeof window === "undefined") return seed();
  const raw = window.localStorage.getItem(STORE_KEY);
  if (!raw) {
    const s = seed();
    window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
    return s;
  }
  try {
    return JSON.parse(raw) as Store;
  } catch {
    const s = seed();
    window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
    return s;
  }
}

export function saveStore(s: Store) {
  window.localStorage.setItem(STORE_KEY, JSON.stringify(s));
}

export function resetStore() {
  window.localStorage.removeItem(STORE_KEY);
  window.localStorage.removeItem(SESSION_KEY);
}

// ---- Webinars ----

export function listWebinars(orgId?: string): Webinar[] {
  const s = loadStore();
  return orgId ? s.webinars.filter((w) => w.orgId === orgId) : s.webinars;
}

export function getWebinar(id: string): Webinar | undefined {
  return loadStore().webinars.find((w) => w.id === id);
}

export function getWebinarBySlug(slug: string): Webinar | undefined {
  return loadStore().webinars.find((w) => w.slug === slug);
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

export function createWebinar(input: {
  orgId: string;
  title: string;
  description: string;
  startsAt: string;
  durationMin: number;
  speakers: Speaker[];
  ticketTypes: TicketType[];
}): Webinar {
  const s = loadStore();
  const webinar: Webinar = {
    id: "wb_" + uid(),
    orgId: input.orgId,
    title: input.title,
    slug: slugify(input.title) + "-" + uid().slice(0, 4),
    description: input.description,
    startsAt: input.startsAt,
    durationMin: input.durationMin,
    status: "draft",
    speakers: input.speakers,
    ticketTypes: input.ticketTypes,
    coverImage: null,
    youtubeVideoId: null,
  };
  s.webinars.push(webinar);
  saveStore(s);
  return webinar;
}

export function updateWebinar(id: string, patch: Partial<Webinar>): Webinar | undefined {
  const s = loadStore();
  const w = s.webinars.find((x) => x.id === id);
  if (!w) return undefined;
  Object.assign(w, patch);
  saveStore(s);
  return w;
}

export function publishWebinar(id: string): Webinar | undefined {
  return updateWebinar(id, { status: "published" });
}

export function unpublishWebinar(id: string): Webinar | undefined {
  return updateWebinar(id, { status: "draft" });
}

// ---- Tickets ----

export function listTickets(webinarId?: string): Ticket[] {
  const s = loadStore();
  return webinarId ? s.tickets.filter((t) => t.webinarId === webinarId) : s.tickets;
}

export function getTicket(id: string): Ticket | undefined {
  return loadStore().tickets.find((t) => t.id === id);
}

export function claimTicket(input: {
  webinarId: string;
  ticketTypeId: string;
  buyerName: string;
  buyerEmail: string;
}): { ok: true; ticket: Ticket } | { ok: false; error: string } {
  const s = loadStore();
  const w = s.webinars.find((x) => x.id === input.webinarId);
  if (!w) return { ok: false, error: "Webinar not found." };
  const tt = w.ticketTypes.find((t) => t.id === input.ticketTypeId);
  if (!tt) return { ok: false, error: "Ticket type not found." };
  if (tt.sold >= tt.capacity) return { ok: false, error: "This ticket type is sold out." };
  const duplicate = s.tickets.find(
    (t) => t.webinarId === input.webinarId && t.buyerEmail.toLowerCase() === input.buyerEmail.toLowerCase()
  );
  if (duplicate) return { ok: false, error: "This email already has a ticket for this webinar." };
  const ticket: Ticket = {
    id: "tk_" + uid(),
    webinarId: input.webinarId,
    ticketTypeId: input.ticketTypeId,
    buyerName: input.buyerName,
    buyerEmail: input.buyerEmail,
    code: code(),
    claimedAt: new Date().toISOString(),
    status: "valid",
  };
  tt.sold += 1;
  s.tickets.push(ticket);
  saveStore(s);
  return { ok: true, ticket };
}

// ---- Auth (mock — Phase 2 swaps for Supabase Auth) ----

export function registerUser(name: string, email: string): { ok: true; user: User } | { ok: false; error: string } {
  const s = loadStore();
  if (s.users.some((u) => u.email.toLowerCase() === email.toLowerCase()))
    return { ok: false, error: "An account with this email already exists." };
  const user: User = { id: "user_" + uid(), name, email, role: "organizer" };
  s.users.push(user);
  saveStore(s);
  window.localStorage.setItem(SESSION_KEY, user.id);
  return { ok: true, user };
}

export function loginUser(email: string): { ok: true; user: User } | { ok: false; error: string } {
  const s = loadStore();
  const user = s.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return { ok: false, error: "No account found with this email. Try registering instead." };
  window.localStorage.setItem(SESSION_KEY, user.id);
  return { ok: true, user };
}

export function currentUser(): User | null {
  if (typeof window === "undefined") return null;
  const id = window.localStorage.getItem(SESSION_KEY);
  if (!id) return null;
  return loadStore().users.find((u) => u.id === id) ?? null;
}

export function logout() {
  window.localStorage.removeItem(SESSION_KEY);
}

// ---- Demo org helper ----

export function demoOrg(): Organization {
  return loadStore().orgs[0];
}