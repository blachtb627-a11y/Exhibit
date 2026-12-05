// Starts a purchase. Buying needs a real account, so purchases can be
// restored on any device. Returns a Stripe Checkout URL to send the player to.
import { apiError, json, readBody, route } from "@/lib/server/actions";
import { createCheckout, fakePayments, paymentsOpen, stripeConfigured } from "@/lib/server/payments";
import { getSession } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { getProduct } from "@/lib/products";

export const POST = route(async (req: Request) => {
  const { product: id } = await readBody(req);
  const product = getProduct(id);
  if (!product) return apiError("unknown_product");

  const { player, account } = await getSession();
  if (!paymentsOpen(account.enabled)) return apiError("payments_not_configured");
  if (account.enabled && account.anonymous) return apiError("account_required");
  if (product.packId && (await store.ownedProducts(player.id)).includes(product.id)) return apiError("already_owned");

  if (stripeConfigured()) {
    const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
    const url = await createCheckout({ product, playerId: player.id, email: account.email, origin });
    return json({ url });
  }
  if (fakePayments()) {
    await store.recordPurchase({
      playerId: player.id,
      paymentId: `fake_${crypto.randomUUID()}`,
      product: product.id,
      amountCents: 0,
      lifelines: product.lifelines,
    });
    return json({ granted: product.id });
  }
  return apiError("payments_not_configured");
});
