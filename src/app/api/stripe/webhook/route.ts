// Stripe calls this when a checkout completes, and when a payment is refunded
// or disputed. In the Stripe dashboard, add an endpoint for
// https://<your-domain>/api/stripe/webhook with the events
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   charge.refunded, charge.dispute.created
// and put its signing secret in STRIPE_WEBHOOK_SECRET.
import { fulfil, revoke, verifyWebhook, type ChargeOrDispute, type CheckoutSession } from "@/lib/server/payments";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook not configured", { status: 501 });
  const body = await req.text();
  if (!verifyWebhook(body, req.headers.get("stripe-signature"), secret)) {
    return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(body) as { type: string; data: { object: unknown } };
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await fulfil(event.data.object as CheckoutSession);
      break;
    case "charge.refunded":
    case "charge.dispute.created":
      await revoke(event.data.object as ChargeOrDispute);
      break;
  }
  return new Response("ok");
}
