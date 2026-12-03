// Who may play what: the practice case is open to all, the daily case needs an
// account (when accounts are on), and Case Files need an account and the purchase.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_CASES } from "../src/content/cases";
import { findPackCase, PACKS, PRACTICE_PACK } from "../src/content/packs";
import { PRACTICE_CASE_ID } from "../src/lib/practice";
import { dailyNeedsAccount, packAccess, type Session } from "../src/lib/server/session";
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

test("practice case is free for everyone, including anonymous players", async () => {
  assert.equal(findPackCase(PRACTICE_CASE_ID)?.pack, PRACTICE_PACK);
  assert.equal(await packAccess(anon("p1"), PRACTICE_PACK), "ok");
  assert.equal(await packAccess(signedIn("p2"), PRACTICE_PACK), "ok");
});

test("daily case needs an account only when accounts are switched on", () => {
  assert.equal(dailyNeedsAccount(anon("p3")), true);
  assert.equal(dailyNeedsAccount(signedIn("p4")), false);
  assert.equal(dailyNeedsAccount(noAccounts("p5")), false);
});

test("Case Files still need an account and the purchase", async () => {
  if (process.env.SUPABASE_SECRET_KEY) return; // ownership lives in the database there
  const pack = PACKS[0];
  assert.equal(await packAccess(anon("p6"), pack), "account_required");
  assert.equal(await packAccess(signedIn("p7"), pack), "not_owned");
  await store.recordPurchase({ playerId: "p7", paymentId: "pay_p7", product: pack.product, amountCents: 499, lifelines: 0 });
  assert.equal(await packAccess(signedIn("p7"), pack), "ok");
});

test("the practice case is never a daily case, and daily dates are unique", () => {
  const ids = ALL_CASES.map((c) => c.id);
  assert.ok(!ids.includes(PRACTICE_CASE_ID));
  const practiceTitle = PRACTICE_PACK.cases[0].title;
  assert.ok(!ALL_CASES.some((c) => c.title === practiceTitle));
  const dates = ALL_CASES.map((c) => c.publish_date);
  assert.equal(new Set(dates).size, dates.length);
  for (const c of ALL_CASES) assert.equal(c.status, "live");
});
