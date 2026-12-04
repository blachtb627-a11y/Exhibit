// Competitive stats, computed from real plays only. Never seeded.

import { isCleanSolve, QUESTION_COUNT, solvedCount } from "./game";
import type { Play } from "./types";

export const MIN_SAMPLE = Number(process.env.EXHIBIT_MIN_SAMPLE ?? 50);

export interface CaseStats {
  started: number;
  solved: number[]; // solved[i] = players who solved at least i+1 rounds (the database may send extra zeros)
  closed: number;
  clean: number;
  finished: number;
  histogram: Record<string, number>; // finished plays: score -> count
}

export function computeCaseStats(plays: Play[]): CaseStats {
  const counted = plays.filter((p) => !p.isArchive);
  const solved = Array.from({ length: QUESTION_COUNT - 1 }, () => 0);
  for (const p of counted) {
    const n = solvedCount(p);
    for (let i = 0; i < solved.length; i++) if (n >= i + 1) solved[i]++;
  }
  const finishedPlays = counted.filter((p) => p.status !== "in_progress");
  const histogram: Record<string, number> = {};
  for (const p of finishedPlays) histogram[p.score] = (histogram[p.score] ?? 0) + 1;
  return {
    started: counted.length,
    solved,
    closed: counted.filter((p) => p.status === "closed").length,
    clean: counted.filter(isCleanSolve).length,
    finished: finishedPlays.length,
    histogram,
  };
}

export function hasEnoughData(s: CaseStats): boolean {
  return s.finished >= MIN_SAMPLE;
}

const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((100 * n) / d));

/** Share of starters who solved at least `n` rounds. n = QUESTION_COUNT means closed. Null below the minimum sample. */
export function gotThisFarPct(s: CaseStats, n: number): number | null {
  if (!hasEnoughData(s)) return null;
  if (n <= 0) return 100;
  const count = n >= QUESTION_COUNT ? s.closed : s.solved[n - 1];
  return pct(count, s.started);
}

/** Share of finished players with a strictly lower score. */
export function percentile(s: CaseStats, score: number): number | null {
  if (!hasEnoughData(s)) return null;
  let lower = 0;
  for (const [k, n] of Object.entries(s.histogram)) if (Number(k) < score) lower += n;
  return pct(lower, s.finished);
}

export function titleFor(closed: boolean, pctBeaten: number | null): string {
  if (!closed) return "Case Gone Cold";
  if (pctBeaten === null) return "Case Closed";
  if (pctBeaten >= 99) return "Chief Inspector";
  if (pctBeaten >= 90) return "Lead Detective";
  if (pctBeaten >= 50) return "Detective";
  return "Rookie";
}

export interface FunnelRow {
  label: string;
  pct: number;
}

export function funnel(s: CaseStats): FunnelRow[] | null {
  if (!hasEnoughData(s)) return null;
  return [
    { label: "Started the case", pct: 100 },
    ...s.solved.slice(0, QUESTION_COUNT - 1).map((n, i) => ({ label: `Solved round ${i + 1}`, pct: pct(n, s.started) })),
    { label: "Closed the case", pct: pct(s.closed, s.started) },
    { label: "Clean solve", pct: pct(s.clean, s.started) },
  ];
}
