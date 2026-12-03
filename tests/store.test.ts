// Runs the same storage contract against the in-memory store and, when
// Supabase keys are set (e.g. `npx supabase start` + .env.local), the real database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { answer, newPlay, openExhibit } from "../src/lib/game";
import { MemoryStore, type Store } from "../src/lib/server/store";
import { SupabaseStore } from "../src/lib/server/supabaseStore";
import { makeMergeToken, readMergeToken } from "../src/lib/server/mergeToken";
import type { CaseData } from "../src/lib/types";

const c: CaseData = JSON.parse(readFileSync(new URL("../src/content/cases/case-0001.json", import.meta.url), "utf8"));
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
    const a = await s.createDailyPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
    const b = await s.createDailyPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
    assert.equal(b.id, a.id, "second create returns the existing play");

    // Two requests read the same version (a double tap) and both try to save.
    const first = openExhibit(a, "C");
    const second = openExhibit(a, "C");
    assert.ok(first.ok && second.ok);
    assert.equal(await s.updatePlay(first.value.play), true);
    assert.equal(await s.updatePlay(second.value.play), false, "stale write rejected");
    const saved = (await s.getDailyPlay(id, caseId))!;
    assert.deepEqual(saved.questions[0].opened, ["A", "C"]);
    assert.equal(saved.version, 1);
  });

  test(`${kind}: case stats count real plays`, async () => {
    const s = make();
    for (const solve of [0, 2, 6]) {
      const id = await newUserId(k);
      await s.getOrCreatePlayer(id);
      let p = await s.createDailyPlay(newPlay(crypto.randomUUID(), id, caseId, false, Date.now()));
      for (let i = 0; i < solve; i++) {
        const r = answer(p, c, c.questions[p.current].correct_index);
        assert.ok(r.ok);
        assert.ok(await s.updatePlay(r.value.play));
        p = (await s.getDailyPlay(id, caseId))!;
      }
      if (p.status === "in_progress" && solve > 0) {
        assert.ok(await s.updatePlay({ ...p, status: "cold", finishedAt: Date.now() }));
      }
    }
    const stats = await s.caseStats(caseId);
    // The supabase case is shared with the concurrency test above (1 extra started play).
    const extra = kind === "supabase" ? 1 : 0;
    assert.equal(stats.started, 3 + extra);
    assert.deepEqual(stats.solved, [2, 2, 1, 1, 1]);
    assert.equal(stats.closed, 1);
    assert.equal(stats.clean, 1);
    assert.equal(stats.finished, 2);
    assert.deepEqual(stats.histogram, { "2000": 1, "6000": 1 });
  });

  test(`${kind}: merging moves anonymous plays, keeping the account's own`, async () => {
    const s = make();
    const anon = await newUserId(k);
    const acct = await newUserId(k);
    await s.getOrCreatePlayer(anon);
    await s.getOrCreatePlayer(acct);
    const caseA = `${caseId}-a`;
    const caseB = `${caseId}-b`;
    await s.createDailyPlay(newPlay(crypto.randomUUID(), anon, caseA, false, Date.now()));
    const anonB = await s.createDailyPlay(newPlay(crypto.randomUUID(), anon, caseB, false, Date.now()));
    const acctB = await s.createDailyPlay(newPlay(crypto.randomUUID(), acct, caseB, false, Date.now()));
    assert.equal(await s.mergePlayers(anon, acct), 1);
    assert.ok(await s.getDailyPlay(acct, caseA), "case A moved");
    assert.equal((await s.getDailyPlay(acct, caseB))!.id, acctB.id, "account's case B kept");
    assert.equal((await s.getDailyPlay(anon, caseB))!.id, anonB.id, "anonymous case B left behind");
  });
}

test("merge token: genuine, tamper-proof, expires", () => {
  process.env.EXHIBIT_SECRET ??= "x".repeat(32);
  const t = makeMergeToken("player-1", 1_000);
  assert.equal(readMergeToken(t, 2_000), "player-1");
  assert.equal(readMergeToken(t.replace("player-1", "player-2"), 2_000), null);
  assert.equal(readMergeToken(t, 1_000 + 31 * 60 * 1000), null);
  assert.equal(readMergeToken(undefined), null);
  assert.equal(readMergeToken("garbage"), null);
});
