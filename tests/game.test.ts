import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { answer, extraHeart, giveUp, hunch, newPlay, openExhibit, questionMarkers, type Result } from "../src/lib/game";
import { computeCaseStats, gotThisFarPct, percentile, titleFor } from "../src/lib/stats";
import { shareText } from "../src/lib/share";
import type { CaseData, Play } from "../src/lib/types";

const c: CaseData = JSON.parse(readFileSync(new URL("../src/content/packs/practice/practice-1.json", import.meta.url), "utf8"));

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
const start = () => newPlay("p", "player", c.id, false, 0);
const right = (p: Play) => c.questions[p.current].correct_index;
const wrong = (p: Play) => (right(p) + 1) % c.questions[p.current].options.length;

test("A only, correct first time = 1000", () => {
  const r = must(answer(start(), c, right(start())));
  assert.equal(r.correct, true);
  assert.equal(r.points, 1000);
  assert.equal(r.play.current, 1);
});

test("opening B drops max to 600; C and D keep 1000 and cost a lifeline each", () => {
  let p = must(openExhibit(start(), "B")).play;
  assert.equal(must(answer(p, c, right(p))).points, 600);

  const oc = must(openExhibit(start(), "C"));
  assert.equal(oc.lifelineCost, 1);
  const od = must(openExhibit(oc.play, "D"));
  assert.equal(od.lifelineCost, 1);
  p = od.play;
  assert.equal(must(answer(p, c, right(p))).points, 1000);
  assert.equal(p.lifelinesUsed, 2);
});

test("D needs C first", () => {
  const r = openExhibit(start(), "D");
  assert.deepEqual(r, { ok: false, error: "open_c_first" });
});

test("wrong pick costs a heart and 100 points, never below 0", () => {
  let p = start();
  p = must(answer(p, c, wrong(p))).play;
  assert.equal(p.hearts, 2);
  assert.equal(must(answer(p, c, right(p))).points, 900);
  // can't pick the same wrong option twice
  assert.equal(answer(must(answer(start(), c, wrong(start()))).play, c, wrong(start())).ok, false);
});

test("out of hearts: extra heart (max 2) or give up -> cold", () => {
  let p = start();
  const opts = c.questions[0].options.map((_, i) => i).filter((i) => i !== right(p));
  for (const o of opts.slice(0, 3)) p = must(answer(p, c, o)).play;
  assert.equal(p.hearts, 0);
  assert.equal(answer(p, c, right(p)).ok, false);
  p = must(extraHeart(p));
  assert.equal(p.hearts, 1);
  assert.equal(p.lifelinesUsed, 1);
  const cold = must(giveUp({ ...p, hearts: 0 }));
  assert.equal(cold.status, "cold");
  assert.deepEqual(questionMarkers(cold), ["failed", "unreached", "unreached", "unreached", "unreached", "unreached"]);
});

test("hunch removes 2 wrong answers, never the right one, for 2 lifelines", () => {
  for (let seed = 0; seed < 5; seed++) {
    const r = must(hunch(start(), c, (n) => seed % n));
    assert.equal(r.removed.length, 2);
    assert.ok(!r.removed.includes(right(start())));
    assert.equal(r.play.lifelinesUsed, 2, "a hunch costs 2 lifelines");
  }
});

test("full clean solve closes the case with 6000", () => {
  let p = start();
  for (let i = 0; i < 6; i++) p = must(answer(p, c, right(p))).play;
  assert.equal(p.status, "closed");
  assert.equal(p.score, 6000);
  const text = shareText({ label: "Case #1", play: p, title: "Lead Detective", gotThisFar: null, siteUrl: "https://exhibit.game" });
  assert.match(text, /🟢🟢🟢🟢🟢🟢  Case closed  6,000/);
  assert.doesNotMatch(text, /💡/);
  // The share text must never contain the crime or any answer.
  for (const q of c.questions) for (const o of q.options) assert.ok(!text.includes(o), o);
});

test("stats stay hidden until the minimum sample, then are real counts", () => {
  const few = computeCaseStats([start()]);
  assert.equal(gotThisFarPct(few, 1), null);
  assert.equal(percentile(few, 1000), null);
  assert.equal(titleFor(true, null), "Case Closed");

  const plays: Play[] = [];
  for (let i = 0; i < 50; i++) {
    let p = newPlay(String(i), String(i), c.id, false, 0);
    const solve = i % 7; // 0..6 questions solved
    for (let k = 0; k < solve; k++) p = must(answer(p, c, right(p))).play;
    if (p.status === "in_progress") p = { ...p, status: "cold" };
    plays.push(p);
  }
  const s = computeCaseStats(plays);
  assert.equal(s.started, 50);
  assert.equal(gotThisFarPct(s, 6), Math.round((100 * s.closed) / 50));
  assert.ok(percentile(s, 6000)! > 80);
  assert.equal(titleFor(false, 99), "Case Gone Cold");
  assert.equal(titleFor(true, 99), "Chief Inspector");
  assert.equal(titleFor(true, 92), "Lead Detective");
  assert.equal(titleFor(true, 10), "Rookie");
});
