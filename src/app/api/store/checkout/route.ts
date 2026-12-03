// Buying needs a real account, so purchases can be restored on any device.
// Stripe Checkout itself is not wired up yet.
import { apiError, json, route } from "@/lib/server/actions";
import { getSession } from "@/lib/server/session";

export const POST = route(async () => {
  const { account } = await getSession();
  if (account.enabled && account.anonymous) return apiError("account_required");
  return json({ error: "payments_not_configured" }, 501);
});
