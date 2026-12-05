// Who may play what: the daily case is open to everyone, guests included;
// Case Files need an account and the purchase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_CASES } from "../src/content/cases";
import { PACKS } from "../src/content/packs";
import { resolveCase } from "../src/lib/server/actions";
import { getTodaysCase, packAccess, type Session } from "../src/lib/server/session";
import { store } from "../src/lib/server/store";

function session(id: string, account: Session["account"]): Session {
  return {
    player: { id, lifelineBalance: 0, currentStreak: 0, bestStreak: 0, isSubscriber: false } as Session["player"],
    account,
  };
}
const anon = (id: string) => session(id, { enabled: true, anonymous: true, email: null });
const signedIn = (id: string) => session(id, { enabled: true, anonymous: false, email: "a@test.local" });
const noAccounts = (id: string) => session(id, { enabled: false, anonymous: true, email: null });

test("the daily case is open to guests, signed-in players and no-accounts mode alike", async () => {
  const today = getTodaysCase();
  for (const s of [anon("p3"), signedIn("p4"), noAccounts("p5")]) {
    const got = await resolveCase(s, undefined);
    if (today) assert.equal((got as { id: string }).id, today.id);
    else assert.equal((got as Response).status, 404, "no case scheduled is the only reason to refuse");
  }
});

test("Case Files still need an account and the purchase", async () => {
  if (process.env.SUPABASE_SECRET_KEY) return; // ownership lives in the database there
  const pack = PACKS[0];
  assert.equal(await packAccess(anon("p6"), pack), "account_required");
  assert.equal(await packAccess(signedIn("p7"), pack), "not_owned");
  await store.recordPurchase({ playerId: "p7", paymentId: "pay_p7", product: pack.product, amountCents: 499, lifelines: 0 });
  assert.equal(await packAccess(signedIn("p7"), pack), "ok");
});

test("daily dates are unique and every daily case is live", () => {
  const dates = ALL_CASES.map((c) => c.publish_date);
  assert.equal(new Set(dates).size, dates.length);
  for (const c of ALL_CASES) assert.equal(c.status, "live");
});
