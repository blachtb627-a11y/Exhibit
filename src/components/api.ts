import type { PlayView } from "@/lib/server/view";
import type { CaseFile } from "@/lib/types";
import type { FunnelRow } from "@/lib/stats";

export type { PlayView };

export interface TodayResponse {
  date: string;
  msUntilNext: number;
  lifelineBalance: number;
  streak: number;
  caseNumber: number | null;
  play: PlayView | null;
}

export interface AnswerResponse {
  view: PlayView;
  correct: boolean;
  points: number;
  gotThisFar: number | null;
}

export interface ResultResponse {
  view: PlayView;
  closed: boolean;
  reachedQuestion: number;
  score: number;
  gotThisFar: number | null;
  percentile: number | null;
  title: string;
  funnel: FunnelRow[] | null;
  youStage: number;
  share: string;
  caseFile: CaseFile;
  msUntilNext: number;
}

export interface MyStats {
  played: number;
  closedPct: number;
  currentStreak: number;
  bestStreak: number;
  averageScore: number;
  lifelineBalance: number;
}

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "error", res.status);
  return data as T;
}
