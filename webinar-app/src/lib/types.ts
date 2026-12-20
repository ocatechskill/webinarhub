// Domain types — mirrors the planned Supabase schema (Phase 2 will migrate these to Postgres tables)

export type WebinarStatus = "draft" | "published" | "live" | "ended";
export type Role = "organizer" | "attendee";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface Speaker {
  id: string;
  name: string;
  title: string;
  bio: string;
}

export interface TicketType {
  id: string;
  name: string; // e.g. "General Admission", "VIP"
  price: number; // in USD, 0 = free
  capacity: number;
  sold: number;
}

export interface Webinar {
  id: string;
  orgId: string;
  title: string;
  slug: string;
  description: string;
  startsAt: string; // ISO datetime
  durationMin: number;
  status: WebinarStatus;
  speakers: Speaker[];
  ticketTypes: TicketType[];
  coverImage: string | null; // later: Cloudflare R2 URL
  youtubeVideoId: string | null; // set when stream starts (Phase 2)
}

export interface Ticket {
  id: string;
  webinarId: string;
  ticketTypeId: string;
  buyerName: string;
  buyerEmail: string;
  code: string; // short access code shown in UI
  claimedAt: string; // ISO datetime
  status: "valid" | "used" | "refunded";
}

export interface EmailEvent {
  id: string;
  ticketId: string;
  type: "confirmation" | "reminder" | "replay";
  sentAt: string;
  provider: "resend" | "ses"; // mocked for now
}