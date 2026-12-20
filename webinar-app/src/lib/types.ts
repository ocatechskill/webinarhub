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
  viewCount: number;
}

export interface WebinarAnalyticsData {
  views: number;
  claims_by_day: { date: string; count: number }[];
  revenue_by_day: { date: string; kobo: number }[];
  tickets_by_type: { name: string; sold: number; capacity: number; price_kobo: number }[];
  totals: {
    tickets: number;
    paid: number;
    refunded: number;
    pending: number;
    revenue_kobo: number;
    conversion_pct: number;
  };
}

export interface Ticket {
  id: string;
  webinarId: string;
  ticketTypeId: string;
  buyerName: string;
  buyerEmail: string;
  code: string; // short access code shown in UI
  claimedAt: string; // ISO datetime
  status: "valid" | "pending" | "used" | "refunded";
  attendedAt: string | null;
  attendedSource: "attendee" | "organizer" | null;
}

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded" | "abandoned";
export type PaymentChannel =
  | "card"
  | "bank"
  | "ussd"
  | "apple_pay"
  | "google_pay"
  | "mobile_money"
  | "unknown";

export interface Payment {
  id: string;
  reference: string; // WBH-XXXXXXXXXX — our join key with Paystack
  paystackId: number | null;
  webinarId: string;
  ticketTypeId: string;
  ticketId: string | null;
  buyerName: string;
  buyerEmail: string;
  amountKobo: number; // ₦ × 100
  currency: string; // always 'NGN' for now
  channel: PaymentChannel | null;
  status: PaymentStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface TicketPaymentInfo {
  reference: string;
  status: PaymentStatus;
  amountKobo: number;
  channel: PaymentChannel | null;
  paidAt: string | null;
}

// ---- Phase 5: organizer payouts ----

export type PayoutStatus = "pending" | "processing" | "paid" | "failed";

export interface OrganizerRecipient {
  id: string;
  orgId: string;
  recipientCode: string;
  bankName: string | null;
  accountLast4: string | null;
  accountName: string | null;
  verified: boolean;
}

export interface Payout {
  id: string;
  orgId: string;
  amountKobo: number;
  status: PayoutStatus;
  reference: string | null;
  paystackTransferCode: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  requestedAt: string;
  executedAt: string | null;
  paidAt: string | null;
  failureReason: string | null;
  orgName?: string; // admin view only
}

export interface WebinarEarnings {
  webinarId: string;
  title: string;
  tickets: number;
  paidKobo: number;
  refundedKobo: number;
  feeKobo: number;
  netKobo: number;
}

export interface OrganizerEarnings {
  byWebinar: WebinarEarnings[];
  pendingPayoutKobo: number;
  paidOutKobo: number;
  availableKobo: number;
}

export interface EmailEvent {
  id: string;
  ticketId: string;
  type: "confirmation" | "reminder" | "replay";
  sentAt: string;
  provider: "resend" | "ses"; // mocked for now
}