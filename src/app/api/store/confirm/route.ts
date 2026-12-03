// The player is back from Stripe: record the purchase now instead of waiting
// for the webhook. Safe to call more than once.
import { apiError, json, route } from "@/lib/server/actions";
import { fulfil, getCheckout, stripeConfigured } from "@/lib/server/payments";
import { getSession } from "@/lib/server/session";

export const GET = route(async (req: Request) => {
  if (!stripeConfigured()) return apiError("payments_not_configured");
  const id = new URL(req.url).searchParams.get("session_id") ?? "";
  const { player } = await getSession();
  let session;
  try {
    session = await getCheckout(id);
  } catch {
    return apiError("bad_request");
  }
  // Only the player who started the checkout can confirm it.
  if (session.metadata?.player_id !== player.id) return apiError("bad_request");
  const product = await fulfil(session);
  return json({ paid: Boolean(product), product: product?.id ?? null });
});
