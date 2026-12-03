import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ALL_CASES } from "@/content/cases";
import type { Pack } from "@/content/packs";
import { addDays, gameDate } from "@/lib/time";
import type { CaseData, Player } from "@/lib/types";
import { store } from "./store";
import { supabaseConfigured } from "./supabaseStore";

const LOCAL_COOKIE = "exhibit_pid";
const FREE_DAILY = 2;
const FREE_DAILY_SUBSCRIBER = 5;
const FREE_STACK_LIMIT = 4;

export interface Account {
  /** False when Supabase isn't configured: accounts can't be created. */
  enabled: boolean;
  anonymous: boolean;
  email: string | null;
}

export interface Session {
  player: Player;
  account: Account;
}

export class NoSessionError extends Error {
  constructor() {
    super("no_session");
  }
}

/** Supabase client acting as the signed-in user (reads/refreshes the auth cookies). */
export async function supabaseForRequest() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) jar.set(name, value, options);
      },
    },
  });
}

async function identify(): Promise<{ id: string; account: Account }> {
  if (supabaseConfigured()) {
    // getUser() checks the token with Supabase Auth; never trust the cookie alone.
    const { data } = await (await supabaseForRequest()).auth.getUser();
    // The browser signs in anonymously before calling the API (see AuthProvider).
    // Doing it here would put every player behind the server's IP address and
    // hit Supabase's per-IP limit on anonymous sign-ins.
    if (!data.user) throw new NoSessionError();
    return {
      id: data.user.id,
      account: { enabled: true, anonymous: data.user.is_anonymous ?? false, email: data.user.email || null },
    };
  }

  const jar = await cookies();
  let id = jar.get(LOCAL_COOKIE)?.value;
  if (!id) {
    id = crypto.randomUUID();
    jar.set(LOCAL_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 400,
      path: "/",
    });
  }
  return { id, account: { enabled: false, anonymous: true, email: null } };
}

/** The current player, with today's free lifelines granted. */
export async function getSession(): Promise<Session> {
  const { id, account } = await identify();
  const existing = await store.getOrCreatePlayer(id);
  const grant = existing.isSubscriber ? FREE_DAILY_SUBSCRIBER : FREE_DAILY;
  const player = await store.grantDaily(id, gameDate(), grant, Math.max(FREE_STACK_LIMIT, grant));
  return { player, account };
}

export async function getPlayer(): Promise<Player> {
  return (await getSession()).player;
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

/**
 * Case Files need a real account (so a purchase follows the player to any
 * device) and the pack's product. Without Supabase (local testing) there are
 * no accounts, so only the purchase is checked.
 */
export async function packAccess(s: Session, pack: Pack): Promise<"ok" | "account_required" | "not_owned"> {
  if (!pack.product) return "ok";
  if (s.account.enabled && s.account.anonymous) return "account_required";
  const owned = await store.ownedProducts(s.player.id);
  return owned.includes(pack.product) ? "ok" : "not_owned";
}

/** Updates the streak for a play finished today. Saves it and pays the 7-day bonus. */
export async function recordFinish(player: Player): Promise<void> {
  const today = gameDate();
  if (player.lastPlayedDate === today) return;
  player.currentStreak = player.lastPlayedDate === addDays(today, -1) ? player.currentStreak + 1 : 1;
  player.bestStreak = Math.max(player.bestStreak, player.currentStreak);
  player.lastPlayedDate = today;
  await store.saveStreak(player);
  if (player.currentStreak % 7 === 0) {
    player.lifelineBalance = (await store.adjustLifelines(player.id, 2)) ?? player.lifelineBalance;
  }
}

/**
 * The daily case needs a real account, so lifelines, streaks and past results
 * are kept and compared fairly. Without Supabase (local testing, or before
 * accounts are switched on) there are no accounts, so anyone can play it.
 */
export function dailyNeedsAccount(s: Session): boolean {
  return s.account.enabled && s.account.anonymous;
}
