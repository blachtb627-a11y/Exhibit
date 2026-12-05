// Runs the same storage contract against the in-memory store and, when
// Supabase keys are set (e.g. `npx supabase start` + .env.local), the real database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { answer, newPlay, openExhibit } from "../src/lib/game";
import { MemoryStore, type Store } from "../src/lib/server/store";
import { SupabaseStore } from "../src/lib/server/supabaseStore";
import { makeMergeToken, readMergeToken } from "../src/lib/server/mergeToken";
import { verifyWebhook } from "../src/lib/server/payments";
import type { CaseData } from "../src/lib/types";

const c: CaseData = JSON.parse(readFileSync(new URL("../src/content/cases/daily-001.json", import.meta.url), "utf8"));
const caseId = `test-${crypto.randomUUID()}`; // isolates stats from other runs

const haveSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
const admin = haveSupabase
  ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
  : null;

/** Supabase players must be real auth users. */
async function newUserId(kind: "memory" | "supabase"): Promise<string> {
  if (kind === "memory") return crypto.randomUUID();
  const { data, error } = await admin!.auth.admin.createUser({ email: `${crypto.randomUUID()}@test.local`, email_confirm: true });
  if (error) throw error;
  return data.user.id;
}

const stores: [string, () => Store][] = [["memory", () => new MemoryStore()]];
if (haveSupabase) stores.push(["supabase", () => new SupabaseStore()]);
else test("supabase store", { skip: "Supabase env not set" }, () => {});

for (const [kind, make] of stores) {
  const k = kind as "memory" | "supabase";

  test(`${kind}: daily lifelines top up once a day and never stack past the cap`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    assert.equal((await s.grantDaily(id, "2026-12-01", 2, 4)).lifelineBalance, 2);
    assert.equal((await s.grantDaily(id, "2026-12-01", 2, 4)).lifelineBalance, 2, "same day: no second grant");
    assert.equal((await s.grantDaily(id, "2026-12-02", 2, 4)).lifelineBalance, 4);
    assert.equal((await s.grantDaily(id, "2026-12-03", 2, 4)).lifelineBalance, 4, "free ones stop at the cap");
    await s.adjustLifelines(id, 15); // a purchase
    assert.equal((await s.grantDaily(id, "2026-12-04", 2, 4)).lifelineBalance, 19, "bought ones are never reduced");
  });

  test(`${kind}: lifelines can't go below zero`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    assert.equal(await s.adjustLifelines(id, -1), null);
    assert.equal(await s.adjustLifelines(id, 1), 1);
    assert.equal(await s.adjustLifelines(id, -1), 0);
  });

  test(`${kind}: one daily play per player; concurrent saves can't both win`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    const a = await s.createPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
    const b = await s.createPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
    assert.equal(b.id, a.id, "second create returns the existing play");

    // Two requests read the same version (a double tap) and both try to save.
    const first = openExhibit(a, "C");
    const second = openExhibit(a, "C");
    assert.ok(first.ok && second.ok);
    assert.equal(await s.updatePlay(first.value.play), true);
    assert.equal(await s.updatePlay(second.value.play), false, "stale write rejected");
    const saved = (await s.getPlay(id, caseId))!;
    assert.deepEqual(saved.questions[0].opened, ["A", "C"]);
    assert.equal(saved.version, 1);
  });

  test(`${kind}: case stats count real plays`, async () => {
    const s = make();
    for (const solve of [0, 2, 4]) {
      const id = await newUserId(k);
      await s.getOrCreatePlayer(id);
      let p = await s.createPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
      for (let i = 0; i < solve; i++) {
        const r = answer(p, c, c.questions[p.current].correct_index);
        assert.ok(r.ok);
        assert.ok(await s.updatePlay(r.value.play));
        p = (await s.getPlay(id, caseId))!;
      }
      if (p.status === "in_progress" && solve > 0) {
        assert.ok(await s.updatePlay({ ...p, status: "cold", finishedAt: Date.now() }));
      }
    }
    const stats = await s.caseStats(caseId);
    // The supabase case is shared with the concurrency test above (1 extra started play).
    const extra = kind === "supabase" ? 1 : 0;
    assert.equal(stats.started, 3 + extra);
    assert.deepEqual(stats.solved, [2, 2, 1]);
    assert.equal(stats.closed, 1);
    assert.equal(stats.clean, 1);
    assert.equal(stats.finished, 2);
    assert.deepEqual(stats.histogram, { "2000": 1, "4000": 1 });
  });

  test(`${kind}: merging moves anonymous plays, keeping the account's own`, async () => {
    const s = make();
    const anon = await newUserId(k);
    const acct = await newUserId(k);
    await s.getOrCreatePlayer(anon);
    await s.getOrCreatePlayer(acct);
    const caseA = `${caseId}-a`;
    const caseB = `${caseId}-b`;
    await s.createPlay(newPlay(crypto.randomUUID(), anon, caseA, false, Date.now()));
    const anonB = await s.createPlay(newPlay(crypto.randomUUID(), anon, caseB, false, Date.now()));
    const acctB = await s.createPlay(newPlay(crypto.randomUUID(), acct, caseB, false, Date.now()));
    assert.equal(await s.mergePlayers(anon, acct), 1);
    assert.ok(await s.getPlay(acct, caseA), "case A moved");
    assert.equal((await s.getPlay(acct, caseB))!.id, acctB.id, "account's case B kept");
    assert.equal((await s.getPlay(anon, caseB))!.id, anonB.id, "anonymous case B left behind");
  });

  test(`${kind}: Case Files plays are separate from daily plays and stay out of daily stats`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    const fileCase = `${caseId}-file`;
    const daily = await s.createPlay(newPlay(crypto.randomUUID(), id, fileCase, false, Date.now()));
    const file = await s.createPlay(newPlay(crypto.randomUUID(), id, fileCase, true, Date.now()));
    assert.notEqual(file.id, daily.id);
    assert.equal((await s.getPlay(id, fileCase, true))!.id, file.id);
    assert.equal((await s.getPlay(id, fileCase))!.id, daily.id);
    const again = await s.createPlay(newPlay(crypto.randomUUID(), id, fileCase, true, Date.now()));
    assert.equal(again.id, file.id, "one Case Files play per case");
    assert.equal((await s.caseStats(fileCase)).started, 1, "only the daily play counts");
  });

  test(`${kind}: a payment is recorded once and adds lifelines once`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    assert.deepEqual(await s.ownedProducts(id), []);
    const paymentId = `cs_test_${crypto.randomUUID()}`;
    const buy = { playerId: id, paymentId, product: "lifelines_small", amountCents: 99, lifelines: 5 };
    assert.equal(await s.recordPurchase(buy), true);
    assert.equal(await s.recordPurchase(buy), false, "webhook and return page both report it");
    assert.equal(await s.adjustLifelines(id, 0), 5);
    await s.recordPurchase({ ...buy, paymentId: `${paymentId}-pack`, product: "case_files_1", lifelines: 0 });
    assert.deepEqual((await s.ownedProducts(id)).sort(), ["case_files_1", "lifelines_small"]);
  });

  test(`${kind}: a refund or chargeback takes the purchase back`, async () => {
    const s = make();
    const id = await newUserId(k);
    await s.getOrCreatePlayer(id);
    const pi = `pi_test_${crypto.randomUUID()}`;
    await s.recordPurchase({ playerId: id, paymentId: `cs_${pi}`, product: "case_files_1", amountCents: 499, lifelines: 0, paymentIntent: pi });
    const pi2 = `pi_test_${crypto.randomUUID()}`;
    await s.recordPurchase({ playerId: id, paymentId: `cs_${pi2}`, product: "lifelines_small", amountCents: 99, lifelines: 5, paymentIntent: pi2 });
    assert.equal(await s.adjustLifelines(id, -3), 2, "spent 3 of the 5");

    assert.equal(await s.revokePurchase(pi), 1);
    assert.deepEqual(await s.ownedProducts(id), ["lifelines_small"], "Case Files no longer owned");
    assert.equal(await s.revokePurchase(pi), 0, "a repeat event does nothing");

    assert.equal(await s.revokePurchase(pi2), 1);
    assert.equal(await s.adjustLifelines(id, 0), 0, "takes back what's left, never below zero");
  });
}

test("fulfil only grants paid, full-price sessions for the right player", async () => {
  const { fulfil } = await import("../src/lib/server/payments");
  const base = {
    id: "cs_test_fulfil",
    url: null,
    payment_status: "paid" as const,
    amount_total: 499,
    currency: "usd",
    payment_intent: "pi_test_fulfil",
    client_reference_id: "p1",
    metadata: { player_id: "p1", product: "case_files_1" },
  };
  assert.equal(await fulfil({ ...base, id: "cs_a", payment_status: "unpaid" }), null, "unpaid");
  assert.equal(await fulfil({ ...base, id: "cs_b", amount_total: 1 }), null, "underpaid");
  assert.equal(await fulfil({ ...base, id: "cs_c", currency: "eur" }), null, "wrong currency");
  assert.equal(await fulfil({ ...base, id: "cs_d", client_reference_id: "p2" }), null, "player mismatch");
  assert.equal(await fulfil({ ...base, id: "cs_e", metadata: { player_id: "p1", product: "free_stuff" } }), null, "unknown product");
});

test("fake payments are never on in the live deployment", async () => {
  const { fakePayments } = await import("../src/lib/server/payments");
  const saved = { ...process.env };
  try {
    delete process.env.STRIPE_SECRET_KEY;
    process.env.EXHIBIT_FAKE_PAYMENTS = "1";
    process.env.VERCEL_ENV = "production";
    assert.equal(fakePayments(), false);
    delete process.env.VERCEL_ENV;
    assert.equal(fakePayments(), true);
  } finally {
    process.env = saved;
  }
});

test("real payments stay closed until accounts are switched on", async () => {
  const { paymentsOpen } = await import("../src/lib/server/payments");
  const saved = { ...process.env };
  try {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    delete process.env.EXHIBIT_FAKE_PAYMENTS;
    assert.equal(paymentsOpen(false), false, "Stripe key but no accounts");
    assert.equal(paymentsOpen(true), true, "Stripe key and accounts");
    delete process.env.STRIPE_SECRET_KEY;
    assert.equal(paymentsOpen(true), false, "accounts but no Stripe key");
  } finally {
    process.env = saved;
  }
});

test("stripe webhook signatures: genuine, tampered, stale", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "checkout.session.completed" });
  const t = 1_800_000_000;
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  const header = `t=${t},v1=${sig}`;
  assert.equal(verifyWebhook(body, header, secret, t * 1000), true);
  assert.equal(verifyWebhook(body + " ", header, secret, t * 1000), false, "body changed");
  assert.equal(verifyWebhook(body, header, "whsec_other", t * 1000), false, "wrong secret");
  assert.equal(verifyWebhook(body, header, secret, (t + 600) * 1000), false, "too old");
  assert.equal(verifyWebhook(body, null, secret, t * 1000), false);
});

test("merge token: genuine, tamper-proof, expires", () => {
  process.env.EXHIBIT_SECRET ??= "x".repeat(32);
  const t = makeMergeToken("player-1", 1_000);
  assert.equal(readMergeToken(t, 2_000), "player-1");
  assert.equal(readMergeToken(t.replace("player-1", "player-2"), 2_000), null);
  assert.equal(readMergeToken(t, 1_000 + 31 * 60 * 1000), null);
  assert.equal(readMergeToken(undefined), null);
  assert.equal(readMergeToken("garbage"), null);
});
