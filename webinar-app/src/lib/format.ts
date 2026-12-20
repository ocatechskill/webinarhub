// Currency helpers — default currency is NGN (Naira).
// Paystack speaks kobo (₦ × 100); the DB stores amount_kobo; the UI shows ₦.

const ngn = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

/** Format a Naira amount, e.g. formatNaira(5000) → "₦5,000" */
export function formatNaira(naira: number): string {
  return ngn.format(naira);
}

/** Format a kobo amount from Paystack/the DB, e.g. formatKobo(500000) → "₦5,000" */
export function formatKobo(kobo: number): string {
  return ngn.format(kobo / 100);
}

export const koboToNaira = (kobo: number) => kobo / 100;
export const nairaToKobo = (naira: number) => Math.round(naira * 100);