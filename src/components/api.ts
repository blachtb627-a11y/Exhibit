import type { PlayView } from "@/lib/server/view";
import type { CaseFile } from "@/lib/types";
import type { FunnelRow } from "@/lib/stats";
import type { Account } from "@/lib/server/session";
import { ensureSession } from "./supabase";

export type { PlayView, Account };

export interface TodayResponse {
  date: string;
  msUntilNext: number;
  lifelineBalance: number;
  streak: number;
  account: Account;
  caseNumber: number | null;
  play: PlayView | null;
  /** The daily case needs a free account (accounts are on and this player is anonymous). */
  dailyNeedsAccount: boolean;
  practice: { id: string; status: "new" | "in_progress" | "closed" | "cold"; score: number };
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
  /** Past daily cases, newest first, with how everyone else did. */
  history: {
    caseNumber: number;
    date: string;
    title: string;
    closed: boolean;
    score: number;
    /** Null until enough players have finished. */
    worldAverage: number | null;
    beats: number | null;
    players: number;
  }[];
}

export interface PackCase {
  id: string;
  number: number;
  status: "new" | "in_progress" | "closed" | "cold";
  score: number;
  title: string | null;
}

export interface PackInfo {
  id: string;
  product: string;
  name: string;
  subtitle: string;
  priceCents: number;
  caseCount: number;
  owned: boolean;
  cases: PackCase[];
}

export interface PacksResponse {
  account: Account;
  paymentsEnabled: boolean;
  packs: PackInfo[];
}

/** Starts a purchase: sends the player to Stripe, or (testing) grants it at once. */
export async function checkout(product: string): Promise<"redirected" | "granted"> {
  const r = await api<{ url?: string; granted?: string }>("/api/store/checkout", { product });
  if (r.url) {
    location.href = r.url;
    return "redirected";
  }
  return "granted";
}

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export async function api<T>(path: string, body?: unknown, retried = false): Promise<T> {
  await ensureSession();
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  // Session expired or was cleared: get a fresh one and try once more.
  if (res.status === 401 && data.error === "no_session" && !retried) return api<T>(path, body, true);
  if (!res.ok) throw new ApiError(data.error ?? "error", res.status);
  return data as T;
}
