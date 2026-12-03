// Stripe Checkout is not wired up yet. See README "Next steps".
import { json } from "@/lib/server/actions";

export async function POST() {
  return json({ error: "payments_not_configured" }, 501);
}
