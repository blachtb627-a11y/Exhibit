// Pure game rules. No I/O: route handlers load state, call these, save the result.

import type { CaseData, ExhibitLabel, Play, QuestionProgress } from "./types";

export const START_HEARTS = 3;
export const MAX_EXTRA_HEARTS = 2;
export const FULL_POINTS = 1000;
export const REDUCED_POINTS = 600;
export const WRONG_PENALTY = 100;
/** Lifelines a hunch costs. Lifelines are what players buy, so this is the paid shortcut. */
export const HUNCH_COST = 2;
export const OPTION_COUNT = 6;

/** The rounds of every case, in order. Case JSON may hold others; only these are played. */
export const ROUND_KEYS = ["what", "who", "how", "caught"] as const;
export const QUESTION_COUNT = ROUND_KEYS.length;
/** Each round's clock. Running out costs a heart (and points, like a wrong answer) and restarts it. */
export const ROUND_MS = 30_000;
/** Opening an exhibit adds this much time. */
export const EXHIBIT_BONUS_MS = 15_000;
/** The pause between a correct answer and the next round appearing (the SOLVED flash). */
export const NEXT_ROUND_DELAY_MS = 1_500;
/** Allowance for network lag before the server counts a round as out of time. */
export const TIME_GRACE_MS = 1_000;

export type GameError =
  | "finished"
  | "no_hearts"
  | "already_open"
  | "open_c_first"
  | "already_answered"
  | "bad_option"
  | "already_used"
  | "not_needed"
  | "limit_reached";

export type Result<T> = { ok: true; value: T } | { ok: false; error: GameError };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(error: GameError): Result<T> => ({ ok: false, error });

function emptyProgress(deadline: number): QuestionProgress {
  return { opened: ["A"], wrong: [], hunchRemoved: [], solved: false, points: 0, deadline, timeouts: 0 };
}

export function newPlay(id: string, playerId: string, caseId: string, isArchive: boolean, now: number): Play {
  return {
    id,
    playerId,
    caseId,
    isArchive,
    startedAt: now,
    finishedAt: null,
    status: "in_progress",
    hearts: START_HEARTS,
    extraHearts: 0,
    current: 0,
    questions: [emptyProgress(now + ROUND_MS)],
    lifelinesUsed: 0,
    score: 0,
    version: 0,
  };
}

const clone = (p: Play): Play => structuredClone(p);

export function maxPoints(q: QuestionProgress): number {
  return q.opened.includes("B") ? REDUCED_POINTS : FULL_POINTS;
}

/** Wrong answers plus times the clock ran out: each costs WRONG_PENALTY points. */
export function mistakes(q: QuestionProgress): number {
  return q.wrong.length + (q.timeouts ?? 0);
}

export function pointsIfCorrect(q: QuestionProgress): number {
  return Math.max(0, maxPoints(q) - WRONG_PENALTY * mistakes(q));
}

/**
 * Applies the round clock. Every time it ran out (allowing TIME_GRACE_MS for
 * lag) costs a heart and restarts the clock from that moment. The clock stops
 * at 0 hearts, while the player decides on an extra heart. Plays saved before
 * the clock existed get a fresh one. `changed` says whether to save.
 */
export function tick(play: Play, now: number): { play: Play; timeouts: number; changed: boolean } {
  if (play.status !== "in_progress" || play.hearts <= 0) return { play, timeouts: 0, changed: false };
  const q = play.questions[play.current];
  if (q.deadline == null) {
    const next = clone(play);
    next.questions[next.current].deadline = now + ROUND_MS;
    return { play: next, timeouts: 0, changed: true };
  }
  if (now <= q.deadline + TIME_GRACE_MS) return { play, timeouts: 0, changed: false };
  const next = clone(play);
  const nq = next.questions[next.current];
  let deadline = q.deadline;
  let n = 0;
  while (next.hearts > 0 && now > deadline + TIME_GRACE_MS) {
    next.hearts -= 1;
    n += 1;
    deadline += ROUND_MS;
  }
  nq.timeouts = (nq.timeouts ?? 0) + n;
  nq.deadline = deadline;
  return { play: next, timeouts: n, changed: true };
}

/** Milliseconds left on the current round's clock, or null when it isn't running. */
export function msLeft(play: Play, now: number): number | null {
  const q = play.questions[play.current];
  if (play.status !== "in_progress" || play.hearts <= 0 || q?.deadline == null) return null;
  return q.deadline - now;
}

export function usedPaidExhibit(q: QuestionProgress): boolean {
  return q.opened.includes("C") || q.opened.includes("D");
}

export function isPaid(label: ExhibitLabel): boolean {
  return label === "C" || label === "D";
}

function guard(play: Play): GameError | null {
  if (play.status !== "in_progress") return "finished";
  if (play.hearts <= 0) return "no_hearts";
  return null;
}

/** Opens an exhibit on the current question. Caller charges a lifeline when `lifelineCost` is 1. */
export function openExhibit(play: Play, label: ExhibitLabel): Result<{ play: Play; lifelineCost: number }> {
  const g = guard(play);
  if (g) return err(g);
  const q = play.questions[play.current];
  if (q.opened.includes(label)) return err("already_open");
  if (label === "D" && !q.opened.includes("C")) return err("open_c_first");
  const next = clone(play);
  const nq = next.questions[next.current];
  nq.opened.push(label);
  if (nq.deadline != null) nq.deadline += EXHIBIT_BONUS_MS;
  const lifelineCost = isPaid(label) ? 1 : 0;
  next.lifelinesUsed += lifelineCost;
  return ok({ play: next, lifelineCost });
}

export function answer(
  play: Play,
  c: CaseData,
  option: number,
  now = Date.now(),
): Result<{ play: Play; correct: boolean; points: number }> {
  const g = guard(play);
  if (g) return err(g);
  const qd = c.questions[play.current];
  const q = play.questions[play.current];
  if (!Number.isInteger(option) || option < 0 || option >= qd.options.length) return err("bad_option");
  if (q.wrong.includes(option) || q.hunchRemoved.includes(option)) return err("already_answered");

  const next = clone(play);
  const nq = next.questions[next.current];

  if (option !== qd.correct_index) {
    nq.wrong.push(option);
    next.hearts -= 1;
    // At 0 hearts the play stays open so the player can be offered an extra heart.
    // `giveUp` (or declining) ends it as "cold".
    return ok({ play: next, correct: false, points: 0 });
  }

  const points = pointsIfCorrect(nq);
  nq.solved = true;
  nq.points = points;
  next.score += points;

  if (next.current === c.questions.length - 1) {
    next.status = "closed";
  } else {
    next.current += 1;
    next.questions.push(emptyProgress(now + NEXT_ROUND_DELAY_MS + ROUND_MS));
  }
  return ok({ play: next, correct: true, points });
}

/** Removes two wrong, still-available answers. Caller charges HUNCH_COST lifelines. `pick` chooses randomly (injectable for tests). */
export function hunch(
  play: Play,
  c: CaseData,
  pick: (n: number) => number = (n) => Math.floor(Math.random() * n),
): Result<{ play: Play; removed: number[] }> {
  const g = guard(play);
  if (g) return err(g);
  const q = play.questions[play.current];
  if (q.hunchRemoved.length) return err("already_used");
  const qd = c.questions[play.current];
  const candidates = qd.options
    .map((_, i) => i)
    .filter((i) => i !== qd.correct_index && !q.wrong.includes(i));
  if (candidates.length === 0) return err("not_needed");
  const removed: number[] = [];
  while (removed.length < 2 && candidates.length) {
    removed.push(candidates.splice(pick(candidates.length), 1)[0]);
  }
  const next = clone(play);
  next.questions[next.current].hunchRemoved = removed.sort((a, b) => a - b);
  next.lifelinesUsed += HUNCH_COST;
  return ok({ play: next, removed });
}

/** Only offered once the last heart is gone. Comes with a fresh clock. */
export function extraHeart(play: Play, now = Date.now()): Result<Play> {
  if (play.status !== "in_progress") return err("finished");
  if (play.hearts > 0) return err("not_needed");
  if (play.extraHearts >= MAX_EXTRA_HEARTS) return err("limit_reached");
  const next = clone(play);
  next.hearts = 1;
  next.extraHearts += 1;
  next.questions[next.current].deadline = now + ROUND_MS;
  next.lifelinesUsed += 1;
  return ok(next);
}

export function giveUp(play: Play): Result<Play> {
  if (play.status !== "in_progress") return err("finished");
  if (play.hearts > 0) return err("not_needed");
  const next = clone(play);
  next.status = "cold";
  return ok(next);
}

export function solvedCount(play: Play): number {
  return play.questions.filter((q) => q.solved).length;
}

export function isCleanSolve(play: Play): boolean {
  return play.status === "closed" && play.lifelinesUsed === 0;
}

export type Marker = "A" | "B" | "paid" | "failed" | "unreached";

export function questionMarkers(play: Play, total = QUESTION_COUNT): Marker[] {
  return Array.from({ length: total }, (_, i) => {
    const q = play.questions[i];
    if (!q) return "unreached";
    if (!q.solved) return play.status === "in_progress" ? "unreached" : "failed";
    if (usedPaidExhibit(q)) return "paid";
    if (q.opened.includes("B")) return "B";
    return "A";
  });
}
