// Storage. Supabase is used when its keys are set; otherwise an in-memory
// store (data lost on restart) so the game runs with no setup.
//
// Lifeline balances only change through atomic operations (grantDaily,
// adjustLifelines), never by saving a whole player row, so a double tap or a
// purchase arriving mid-game can't lose or duplicate lifelines.
import "server-only";
import { computeCaseStats, type CaseStats } from "@/lib/stats";
import type { Play, Player } from "@/lib/types";
import { supabaseConfigured, SupabaseStore } from "./supabaseStore";

export interface PlayEvent {
  playId: string;
  type: "open_exhibit" | "answer" | "lifeline" | "give_up";
  question: number;
  value: string;
  correct?: boolean;
  at: number;
}

export interface Store {
  getOrCreatePlayer(id: string): Promise<Player>;
  /** Tops up free lifelines once per game day. Returns the player after any grant. */
  grantDaily(id: string, today: string, grant: number, cap: number): Promise<Player>;
  /** Adds (or with a negative delta, spends) lifelines. Returns the new balance, or null if too few. */
  adjustLifelines(id: string, delta: number): Promise<number | null>;
  /** Saves streak fields only. */
  saveStreak(p: Player): Promise<void>;
  getDailyPlay(playerId: string, caseId: string): Promise<Play | null>;
  /** Inserts a new daily play, or returns the existing one if another request won the race. */
  createDailyPlay(p: Play): Promise<Play>;
  /** Saves if nobody saved since `p.version` was read. Returns false on conflict. */
  updatePlay(p: Play): Promise<boolean>;
  caseStats(caseId: string): Promise<CaseStats>;
  playsForPlayer(playerId: string): Promise<Play[]>;
  logEvent(e: PlayEvent): Promise<void>;
  /** Moves an anonymous player's plays to an account (skipping cases the account played). */
  mergePlayers(fromId: string, toId: string): Promise<number>;
}

export class MemoryStore implements Store {
  players = new Map<string, Player>();
  plays = new Map<string, Play>();
  events: PlayEvent[] = [];

  private key(playerId: string, caseId: string) {
    return `${playerId}|${caseId}`;
  }
  async getOrCreatePlayer(id: string) {
    let p = this.players.get(id);
    if (!p) {
      p = {
        id,
        createdAt: Date.now(),
        lifelineBalance: 0,
        lastFreeGrantDate: null,
        isSubscriber: false,
        currentStreak: 0,
        bestStreak: 0,
        lastPlayedDate: null,
      };
      this.players.set(id, p);
    }
    return structuredClone(p);
  }
  async grantDaily(id: string, today: string, grant: number, cap: number) {
    const p = this.players.get(id)!;
    if (p.lastFreeGrantDate !== today) {
      if (p.lifelineBalance < cap) p.lifelineBalance = Math.min(cap, p.lifelineBalance + grant);
      p.lastFreeGrantDate = today;
    }
    return structuredClone(p);
  }
  async adjustLifelines(id: string, delta: number) {
    const p = this.players.get(id)!;
    if (p.lifelineBalance + delta < 0) return null;
    p.lifelineBalance += delta;
    return p.lifelineBalance;
  }
  async saveStreak(p: Player) {
    const cur = this.players.get(p.id)!;
    cur.currentStreak = p.currentStreak;
    cur.bestStreak = p.bestStreak;
    cur.lastPlayedDate = p.lastPlayedDate;
  }
  async getDailyPlay(playerId: string, caseId: string) {
    return structuredClone(this.plays.get(this.key(playerId, caseId)) ?? null);
  }
  async createDailyPlay(p: Play) {
    const k = this.key(p.playerId, p.caseId);
    if (!this.plays.has(k)) this.plays.set(k, structuredClone(p));
    return structuredClone(this.plays.get(k)!);
  }
  async updatePlay(p: Play) {
    const k = this.key(p.playerId, p.caseId);
    const cur = this.plays.get(k);
    if (!cur || cur.version !== p.version) return false;
    this.plays.set(k, { ...structuredClone(p), version: p.version + 1 });
    return true;
  }
  async caseStats(caseId: string) {
    return computeCaseStats([...this.plays.values()].filter((p) => p.caseId === caseId));
  }
  async playsForPlayer(playerId: string) {
    return [...this.plays.values()].filter((p) => p.playerId === playerId).map((p) => structuredClone(p));
  }
  async logEvent(e: PlayEvent) {
    this.events.push(e);
  }
  async mergePlayers(fromId: string, toId: string) {
    if (fromId === toId) return 0;
    let moved = 0;
    for (const [k, p] of [...this.plays]) {
      if (p.playerId !== fromId || this.plays.has(this.key(toId, p.caseId))) continue;
      this.plays.delete(k);
      this.plays.set(this.key(toId, p.caseId), { ...p, playerId: toId });
      moved++;
    }
    return moved;
  }
}


const g = globalThis as unknown as { __exhibitStore?: Store };
export const store: Store = (g.__exhibitStore ??= supabaseConfigured() ? new SupabaseStore() : new MemoryStore());
