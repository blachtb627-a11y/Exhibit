import "server-only";
import { cookies } from "next/headers";
import { ALL_CASES } from "@/content/cases";
import { addDays, gameDate } from "@/lib/time";
import type { CaseData, Player } from "@/lib/types";
import { store } from "./store";

const COOKIE = "exhibit_pid";
const FREE_DAILY = 2;
const FREE_DAILY_SUBSCRIBER = 5;
const FREE_STACK_LIMIT = 4;

/** Anonymous player identified by an httpOnly cookie. Creates one if needed. */
export async function getPlayer(): Promise<Player> {
  const jar = await cookies();
  let id = jar.get(COOKIE)?.value;
  let player = id ? await store.getPlayer(id) : null;
  if (!player) {
    id = crypto.randomUUID();
    player = {
      id,
      createdAt: Date.now(),
      lifelineBalance: 0,
      lastFreeGrantDate: null,
      isSubscriber: false,
      currentStreak: 0,
      bestStreak: 0,
      lastPlayedDate: null,
    };
    jar.set(COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 400,
      path: "/",
    });
  }
  // Free daily lifelines: top up, but free ones never stack past the limit.
  const today = gameDate();
  if (player.lastFreeGrantDate !== today) {
    const grant = player.isSubscriber ? FREE_DAILY_SUBSCRIBER : FREE_DAILY;
    const cap = Math.max(FREE_STACK_LIMIT, grant);
    if (player.lifelineBalance < cap) {
      player.lifelineBalance = Math.min(cap, player.lifelineBalance + grant);
    }
    player.lastFreeGrantDate = today;
  }
  await store.savePlayer(player);
  return player;
}

/**
 * The server alone decides today's case. In development, if nothing is
 * scheduled for today, fall back to the most recent case so there is
 * something to play.
 */
export function getTodaysCase(): CaseData | null {
  const today = gameDate();
  const testing = process.env.NODE_ENV !== "production" || process.env.EXHIBIT_ALLOW_DRAFTS === "1";
  const playable = ALL_CASES.filter((c) => testing || c.status !== "draft");
  const exact = playable.find((c) => c.publish_date === today);
  if (exact) return exact;
  if (!testing) return null;
  const past = playable
    .filter((c) => c.publish_date <= today)
    .sort((a, b) => b.publish_date.localeCompare(a.publish_date));
  return past[0] ?? playable[0] ?? null;
}

export function updateStreak(player: Player): number {
  const today = gameDate();
  if (player.lastPlayedDate === today) return 0;
  player.currentStreak = player.lastPlayedDate === addDays(today, -1) ? player.currentStreak + 1 : 1;
  player.bestStreak = Math.max(player.bestStreak, player.currentStreak);
  player.lastPlayedDate = today;
  // +2 lifelines every 7 days in a row
  const bonus = player.currentStreak % 7 === 0 ? 2 : 0;
  player.lifelineBalance += bonus;
  return bonus;
}
