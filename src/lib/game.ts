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

function emptyProgress(): QuestionProgress {
  return { opened: ["A"], wrong: [], hunchRemoved: [], solved: false, points: 0 };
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
    questions: [emptyProgress()],
    lifelinesUsed: 0,
    score: 0,
    version: 0,
  };
}

const clone = (p: Play): Play => structuredClone(p);

export function maxPoints(q: QuestionProgress): number {
  return q.opened.includes("B") ? REDUCED_POINTS : FULL_POINTS;
}

export function pointsIfCorrect(q: QuestionProgress): number {
  return Math.max(0, maxPoints(q) - WRONG_PENALTY * q.wrong.length);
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
  next.questions[next.current].opened.push(label);
  const lifelineCost = isPaid(label) ? 1 : 0;
  next.lifelinesUsed += lifelineCost;
  return ok({ play: next, lifelineCost });
}

export function answer(play: Play, c: CaseData, option: number): Result<{ play: Play; correct: boolean; points: number }> {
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
    next.questions.push(emptyProgress());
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

/** Only offered once the last heart is gone. */
export function extraHeart(play: Play): Result<Play> {
  if (play.status !== "in_progress") return err("finished");
  if (play.hearts > 0) return err("not_needed");
  if (play.extraHearts >= MAX_EXTRA_HEARTS) return err("limit_reached");
  const next = clone(play);
  next.hearts = 1;
  next.extraHearts += 1;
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

export function questionMarkers(play: Play, total = 6): Marker[] {
  return Array.from({ length: total }, (_, i) => {
    const q = play.questions[i];
    if (!q) return "unreached";
    if (!q.solved) return play.status === "in_progress" ? "unreached" : "failed";
    if (usedPaidExhibit(q)) return "paid";
    if (q.opened.includes("B")) return "B";
    return "A";
  });
}
