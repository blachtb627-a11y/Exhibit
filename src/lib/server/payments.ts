// Stripe Checkout over its REST API (no SDK needed).
//
// Flow: /api/store/checkout creates a Checkout Session for one product and
// sends the player to Stripe. When they pay, Stripe calls /api/stripe/webhook,
// and the player comes back to /?checkout=done&session_id=..., which calls
// /api/store/confirm. Both record the purchase; recordPurchase only counts a
// payment once, so whichever arrives first wins and the other is a no-op.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getProduct, type Product } from "@/lib/products";
import { store } from "./store";

const API = "https://api.stripe.com/v1";

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/** Testing only: with no Stripe key, purchases are granted without paying. Never set in production. */
export function fakePayments(): boolean {
  return !stripeConfigured() && process.env.EXHIBIT_FAKE_PAYMENTS === "1";
}

async function stripe<T>(path: string, form?: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form) : undefined,
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path}: ${data?.error?.message ?? res.status}`);
  return data as T;
}

export interface CheckoutSession {
  id: string;
  url: string | null;
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  client_reference_id: string | null;
  metadata: Record<string, string>;
}

export async function createCheckout(opts: {
  product: Product;
  playerId: string;
  email: string | null;
  origin: string;
}): Promise<string> {
  const { product, playerId, email, origin } = opts;
  const form: Record<string, string> = {
    mode: "payment",
    success_url: `${origin}/?checkout=done&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?checkout=cancelled`,
    client_reference_id: playerId,
    "metadata[player_id]": playerId,
    "metadata[product]": product.id,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(product.priceCents),
    "line_items[0][price_data][product_data][name]": product.name,
  };
  if (email) form.customer_email = email;
  const s = await stripe<CheckoutSession>("/checkout/sessions", form);
  if (!s.url) throw new Error("Stripe returned no checkout URL");
  return s.url;
}

export async function getCheckout(id: string): Promise<CheckoutSession> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) throw new Error("bad session id");
  return stripe<CheckoutSession>(`/checkout/sessions/${id}`);
}

/** Records a paid session. Returns the product, or null if it isn't paid or isn't ours. */
export async function fulfil(s: CheckoutSession): Promise<Product | null> {
  if (s.payment_status !== "paid") return null;
  const product = getProduct(s.metadata?.product);
  const playerId = s.metadata?.player_id;
  if (!product || !playerId || playerId !== s.client_reference_id) return null;
  await store.recordPurchase({
    playerId,
    paymentId: s.id,
    product: product.id,
    amountCents: s.amount_total ?? product.priceCents,
    lifelines: product.lifelines,
  });
  return product;
}

/**
 * Checks the Stripe-Signature header: an HMAC of "timestamp.body" with the
 * webhook secret, no older than 5 minutes.
 */
export function verifyWebhook(body: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`).digest("hex"));
  return sigs.some((s) => {
    const got = Buffer.from(s);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
