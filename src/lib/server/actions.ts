// Shared plumbing for the API route handlers.
import "server-only";
import { tick, type GameError, type Result } from "@/lib/game";
import { findPackCase } from "@/content/packs";
import type { CaseData, Play, Player } from "@/lib/types";
import { dailyNeedsAccount, getSession, getTodaysCase, NoSessionError, packAccess, recordFinish, type Account, type Session } from "./session";
import { store, type PlayEvent } from "./store";
import { playView, type PlayView } from "./view";

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

type ApiError =
  | GameError
  | "no_case"
  | "no_play"
  | "no_lifelines"
  | "bad_request"
  | "not_finished"
  | "conflict"
  | "no_session"
  | "account_required"
  | "not_owned"
  | "already_owned"
  | "unknown_product"
  | "payments_not_configured";

const STATUS: Partial<Record<ApiError, number>> = {
  no_case: 404,
  no_play: 404,
  no_lifelines: 402,
  bad_request: 400,
  no_session: 401,
  account_required: 401,
  not_owned: 403,
  unknown_product: 400,
  payments_not_configured: 501,
};

export function apiError(error: ApiError) {
  return json({ error }, STATUS[error] ?? 409);
}

/** Wraps a route handler: a missing session becomes a 401 the client can recover from. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof NoSessionError) return apiError("no_session");
      throw e;
    }
  };
}

export interface Ctx {
  player: Player;
  account: Account;
  c: CaseData;
  play: Play;
}

/**
 * Finds the case a request is about: today's case, or with a `caseId` a Case
 * Files case the player has unlocked. Returns an error response otherwise.
 */
export async function resolveCase(session: Session, caseId: unknown): Promise<CaseData | Response> {
  if (caseId === undefined || caseId === null || caseId === "") {
    if (dailyNeedsAccount(session)) return apiError("account_required");
    return getTodaysCase() ?? apiError("no_case");
  }
  const found = typeof caseId === "string" ? findPackCase(caseId) : null;
  if (!found) return apiError("no_case");
  const access = await packAccess(session, found.pack);
  return access === "ok" ? found.c : apiError(access);
}

/** Loads player, the case (today's, or a Case Files one) and their play, or returns an error response. */
export async function loadCtx(caseId?: unknown): Promise<Ctx | Response> {
  const session = await getSession();
  const c = await resolveCase(session, caseId);
  if (c instanceof Response) return c;
  const play = await store.getPlay(session.player.id, c.id, Boolean(c.pack));
  if (!play) return apiError("no_play");
  return { player: session.player, account: session.account, c, play: await syncClock(play) };
}

/**
 * Applies the round clock before anything else happens, so a late answer
 * still costs the heart the clock already took. The server's clock is the
 * only one that counts.
 */
export async function syncClock(play: Play): Promise<Play> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = Date.now();
    const t = tick(play, now);
    if (!t.changed) return play;
    if (await store.updatePlay(t.play)) {
      t.play.version += 1;
      if (t.timeouts > 0) {
        await store.logEvent({ playId: play.id, type: "timeout", value: String(t.timeouts), question: play.current, at: now });
      }
      return t.play;
    }
    // Another request saved first: reload and try again.
    const fresh = await store.getPlay(play.playerId, play.caseId, play.isArchive);
    if (!fresh) return play;
    play = fresh;
  }
  return play;
}

/**
 * Applies a move: spends lifelines (atomically), saves the play only if no
 * other request changed it first (refunding on conflict), records a finish
 * and logs the event.
 */
export async function commit(
  ctx: Ctx,
  next: Play,
  event: Omit<PlayEvent, "playId" | "at" | "question">,
  lifelineCost = 0,
): Promise<PlayView | Response> {
  const { player } = ctx;
  if (lifelineCost > 0) {
    const balance = await store.adjustLifelines(player.id, -lifelineCost);
    if (balance === null) return apiError("no_lifelines");
    player.lifelineBalance = balance;
  }

  const finishing = ctx.play.status === "in_progress" && next.status !== "in_progress";
  if (finishing) next.finishedAt = Date.now();

  if (!(await store.updatePlay(next))) {
    if (lifelineCost > 0) await store.adjustLifelines(player.id, lifelineCost);
    return apiError("conflict");
  }
  next.version += 1;

  if (finishing && !next.isArchive) await recordFinish(player);
  await store.logEvent({ ...event, playId: next.id, question: ctx.play.current, at: Date.now() });
  return playView(ctx.c, next, player);
}

export function unwrap<T>(r: Result<T>): T | Response {
  return r.ok ? r.value : apiError(r.error);
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
