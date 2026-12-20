#!/usr/bin/env node
// Simulate a Paystack webhook locally (no tunnel/ngrok needed).
//
// Usage:
//   node scripts/simulate-webhook.mjs <reference> [amountKobo] [baseUrl]
//
// Example (after a checkout attempt creates a pending payment):
//   node scripts/simulate-webhook.mjs WBH-ABC123XYZ9 500000
//
// Reads PAYSTACK_SECRET_KEY from webinar-app/.env.local to sign the payload
// exactly like real Paystack (HMAC-SHA512 hex of the raw body).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [reference, amountKobo = "500000", baseUrl = "http://localhost:3000"] = process.argv.slice(2);

if (!reference) {
  console.error("Usage: node scripts/simulate-webhook.mjs <reference> [amountKobo] [baseUrl]");
  process.exit(1);
}

const envPath = path.join(__dirname, "..", "webinar-app", ".env.local");
if (!fs.existsSync(envPath)) {
  console.error(`Cannot find ${envPath}`);
  process.exit(1);
}
const env = fs.readFileSync(envPath, "utf8");
const m = env.match(/^PAYSTACK_SECRET_KEY=(.+)$/m);
if (!m || m[1].includes("REPLACE")) {
  console.error("PAYSTACK_SECRET_KEY is not set (or still a placeholder) in webinar-app/.env.local");
  process.exit(1);
}
const secret = m[1].trim();

const payload = JSON.stringify({
  event: "charge.success",
  data: {
    id: Date.now(),
    domain: "test",
    status: "success",
    reference,
    amount: Number(amountKobo),
    currency: "NGN",
    gateway_response: "Successful",
    channel: "card",
    paid_at: new Date().toISOString(),
    metadata: {},
  },
});

const signature = crypto.createHmac("sha512", secret).update(payload, "utf8").digest("hex");

try {
  const res = await fetch(`${baseUrl}/api/paystack/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-paystack-signature": signature },
    body: payload,
  });
  const text = await res.text();
  console.log(`Webhook simulated → HTTP ${res.status} ${text}`);
  if (res.ok) console.log(`Payment ${reference} should now be PAID (check the app / Supabase table editor).`);
} catch (e) {
  console.error("Request failed — is the dev server running?", e.message);
  process.exit(1);
}