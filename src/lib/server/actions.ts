// Shared plumbing for the /api/play/* route handlers.
import "server-only";
import type { GameError, Result } from "@/lib/game";
import type { CaseData, Play, Player } from "@/lib/types";
import { getPlayer, getTodaysCase, updateStreak } from "./session";
import { store, type PlayEvent } from "./store";
import { playView } from "./view";

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function gameError(error: GameError | "no_case" | "no_play" | "no_lifelines" | "bad_request" | "not_finished") {
  const status = error === "no_case" || error === "no_play" ? 404 : error === "no_lifelines" ? 402 : 409;
  return json({ error }, status);
}

export interface Ctx {
  player: Player;
  c: CaseData;
  play: Play;
}

/** Loads player, today's case and their play, or returns an error response. */
export async function loadCtx(): Promise<Ctx | Response> {
  const player = await getPlayer();
  const c = getTodaysCase();
  if (!c) return gameError("no_case");
  const play = await store.getDailyPlay(player.id, c.id);
  if (!play) return gameError("no_play");
  return { player, c, play };
}

/** Saves the play (and player), stamps the finish and streak, logs the event. */
export async function commit(ctx: Ctx, next: Play, event: Omit<PlayEvent, "playId" | "at" | "question">) {
  const question = ctx.play.current;
  if (ctx.play.status === "in_progress" && next.status !== "in_progress") {
    next.finishedAt = Date.now();
    if (!next.isArchive) updateStreak(ctx.player);
  }
  await store.savePlay(next);
  await store.savePlayer(ctx.player);
  await store.logEvent({ ...event, playId: next.id, question, at: Date.now() });
  return playView(ctx.c, next, ctx.player);
}

export function unwrap<T>(r: Result<T>): T | Response {
  return r.ok ? r.value : gameError(r.error);
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
