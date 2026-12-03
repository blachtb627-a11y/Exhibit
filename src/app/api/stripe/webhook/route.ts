// Stripe calls this when a checkout completes. In the Stripe dashboard, add an
// endpoint for https://<your-domain>/api/stripe/webhook with the events
// checkout.session.completed and checkout.session.async_payment_succeeded,
// and put its signing secret in STRIPE_WEBHOOK_SECRET.
import { fulfil, verifyWebhook, type CheckoutSession } from "@/lib/server/payments";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("webhook not configured", { status: 501 });
  const body = await req.text();
  if (!verifyWebhook(body, req.headers.get("stripe-signature"), secret)) {
    return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(body) as { type: string; data: { object: CheckoutSession } };
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    await fulfil(event.data.object);
  }
  return new Response("ok");
}
