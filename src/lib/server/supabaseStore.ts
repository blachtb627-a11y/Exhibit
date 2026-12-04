// Supabase (Postgres) storage. Uses the secret key, so it bypasses RLS:
// it must only ever run on the server.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { QUESTION_COUNT, solvedCount } from "@/lib/game";
import type { CaseStats } from "@/lib/stats";
import type { Play, Player, PlayStatus, QuestionProgress } from "@/lib/types";
import type { PlayEvent, Purchase, Store } from "./store";

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

interface PlayerRow {
  id: string;
  created_at: string;
  lifeline_balance: number;
  last_free_grant_date: string | null;
  is_subscriber: boolean;
  current_streak: number;
  best_streak: number;
  last_played_date: string | null;
}

interface PlayRow {
  id: string;
  player_id: string;
  case_id: string;
  is_archive: boolean;
  started_at: string;
  finished_at: string | null;
  status: PlayStatus;
  hearts: number;
  extra_hearts: number;
  current: number;
  questions: QuestionProgress[];
  lifelines_used: number;
  score: number;
  solved_count: number;
  version: number;
}

const toPlayer = (r: PlayerRow): Player => ({
  id: r.id,
  createdAt: Date.parse(r.created_at),
  lifelineBalance: r.lifeline_balance,
  lastFreeGrantDate: r.last_free_grant_date,
  isSubscriber: r.is_subscriber,
  currentStreak: r.current_streak,
  bestStreak: r.best_streak,
  lastPlayedDate: r.last_played_date,
});

const toPlay = (r: PlayRow): Play => ({
  id: r.id,
  playerId: r.player_id,
  caseId: r.case_id,
  isArchive: r.is_archive,
  startedAt: Date.parse(r.started_at),
  finishedAt: r.finished_at ? Date.parse(r.finished_at) : null,
  status: r.status,
  hearts: r.hearts,
  extraHearts: r.extra_hearts,
  current: r.current,
  questions: r.questions,
  lifelinesUsed: r.lifelines_used,
  score: r.score,
  version: r.version,
});

const playFields = (p: Play) => ({
  finished_at: p.finishedAt ? new Date(p.finishedAt).toISOString() : null,
  status: p.status,
  hearts: p.hearts,
  extra_hearts: p.extraHearts,
  current: p.current,
  questions: p.questions,
  lifelines_used: p.lifelinesUsed,
  score: p.score,
  solved_count: solvedCount(p),
});

function check<T>(res: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export class SupabaseStore implements Store {
  private db: SupabaseClient;

  constructor() {
    this.db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async getOrCreatePlayer(id: string) {
    // Insert-if-missing, then read. Safe under concurrent first requests.
    check(await this.db.from("players").upsert({ id }, { onConflict: "id", ignoreDuplicates: true }), "create player");
    const row = check(await this.db.from("players").select("*").eq("id", id).single<PlayerRow>(), "get player");
    return toPlayer(row!);
  }

  async grantDaily(id: string, today: string, grant: number, cap: number) {
    check(
      await this.db.rpc("grant_daily_lifelines", { p_player: id, p_today: today, p_grant: grant, p_cap: cap }),
      "grant daily",
    );
    const row = check(await this.db.from("players").select("*").eq("id", id).single<PlayerRow>(), "get player");
    return toPlayer(row!);
  }

  async adjustLifelines(id: string, delta: number) {
    const balance = check(await this.db.rpc("adjust_lifelines", { p_player: id, p_delta: delta }), "adjust lifelines");
    return typeof balance === "number" ? balance : null;
  }

  async saveStreak(p: Player) {
    check(
      await this.db
        .from("players")
        .update({ current_streak: p.currentStreak, best_streak: p.bestStreak, last_played_date: p.lastPlayedDate })
        .eq("id", p.id),
      "save streak",
    );
  }

  async getPlay(playerId: string, caseId: string, archive = false) {
    const row = check(
      await this.db
        .from("plays")
        .select("*")
        .eq("player_id", playerId)
        .eq("case_id", caseId)
        .eq("is_archive", archive)
        .maybeSingle<PlayRow>(),
      "get play",
    );
    return row ? toPlay(row) : null;
  }

  async createPlay(p: Play) {
    const res = await this.db.from("plays").insert({
      id: p.id,
      player_id: p.playerId,
      case_id: p.caseId,
      is_archive: p.isArchive,
      started_at: new Date(p.startedAt).toISOString(),
      ...playFields(p),
      version: 0,
    });
    // 23505 = unique violation: another request created it first.
    if (res.error && res.error.code !== "23505") throw new Error(`create play: ${res.error.message}`);
    return (await this.getPlay(p.playerId, p.caseId, p.isArchive))!;
  }

  async updatePlay(p: Play) {
    const rows = check(
      await this.db
        .from("plays")
        .update({ ...playFields(p), version: p.version + 1 })
        .eq("id", p.id)
        .eq("version", p.version)
        .select("id"),
      "update play",
    );
    return (rows?.length ?? 0) === 1;
  }

  async caseStats(caseId: string): Promise<CaseStats> {
    const s = check(await this.db.rpc("case_stats", { p_case_id: caseId }), "case stats") as CaseStats;
    // The database counts up to five solved rounds; cases now have QUESTION_COUNT.
    return { ...s, solved: s.solved.slice(0, QUESTION_COUNT - 1) };
  }

  async playsForPlayer(playerId: string) {
    const rows = check(await this.db.from("plays").select("*").eq("player_id", playerId).returns<PlayRow[]>(), "plays");
    return (rows ?? []).map(toPlay);
  }

  async logEvent(e: PlayEvent) {
    check(
      await this.db.from("play_events").insert({
        play_id: e.playId,
        type: e.type,
        question: e.question,
        value: e.value,
        correct: e.correct ?? null,
        created_at: new Date(e.at).toISOString(),
      }),
      "log event",
    );
  }

  async mergePlayers(fromId: string, toId: string) {
    return check(await this.db.rpc("merge_players", { p_from: fromId, p_to: toId }), "merge") as number;
  }

  async ownedProducts(playerId: string) {
    const rows = check(
      await this.db
        .from("purchases")
        .select("product")
        .eq("player_id", playerId)
        .is("revoked_at", null)
        .returns<{ product: string }[]>(),
      "purchases",
    );
    return (rows ?? []).map((r) => r.product);
  }

  async recordPurchase(x: Purchase) {
    return check(
      await this.db.rpc("record_purchase", {
        p_player: x.playerId,
        p_payment_id: x.paymentId,
        p_product: x.product,
        p_amount_cents: x.amountCents,
        p_lifelines: x.lifelines,
        p_payment_intent: x.paymentIntent ?? null,
      }),
      "record purchase",
    ) as boolean;
  }

  async revokePurchase(paymentIntent: string) {
    return check(
      await this.db.rpc("revoke_purchase", { p_payment_intent: paymentIntent }),
      "revoke purchase",
    ) as number;
  }
}
