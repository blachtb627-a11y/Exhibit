// Storage. This in-memory version is for local development: data is lost on
// restart and is not shared between serverless instances. Swap for Supabase
// (tables in the spec: players, plays, play_events, purchases, case_stats)
// before launch; the interface below is all the routes use.
import "server-only";
import type { Play, Player } from "@/lib/types";

export interface PlayEvent {
  playId: string;
  type: "open_exhibit" | "answer" | "lifeline" | "give_up";
  question: number;
  value: string;
  correct?: boolean;
  at: number;
}

export interface Store {
  getPlayer(id: string): Promise<Player | null>;
  savePlayer(p: Player): Promise<void>;
  getDailyPlay(playerId: string, caseId: string): Promise<Play | null>;
  savePlay(p: Play): Promise<void>;
  playsForCase(caseId: string): Promise<Play[]>;
  playsForPlayer(playerId: string): Promise<Play[]>;
  logEvent(e: PlayEvent): Promise<void>;
}

class MemoryStore implements Store {
  players = new Map<string, Player>();
  plays = new Map<string, Play>(); // key: playerId|caseId|archive
  events: PlayEvent[] = [];

  private key(playerId: string, caseId: string, archive: boolean) {
    return `${playerId}|${caseId}|${archive ? 1 : 0}`;
  }
  async getPlayer(id: string) {
    return structuredClone(this.players.get(id) ?? null);
  }
  async savePlayer(p: Player) {
    this.players.set(p.id, structuredClone(p));
  }
  async getDailyPlay(playerId: string, caseId: string) {
    return structuredClone(this.plays.get(this.key(playerId, caseId, false)) ?? null);
  }
  async savePlay(p: Play) {
    this.plays.set(this.key(p.playerId, p.caseId, p.isArchive), structuredClone(p));
  }
  async playsForCase(caseId: string) {
    return [...this.plays.values()].filter((p) => p.caseId === caseId).map((p) => structuredClone(p));
  }
  async playsForPlayer(playerId: string) {
    return [...this.plays.values()].filter((p) => p.playerId === playerId).map((p) => structuredClone(p));
  }
  async logEvent(e: PlayEvent) {
    this.events.push(e);
  }
}

// Keep one instance across dev hot reloads.
const g = globalThis as unknown as { __exhibitStore?: Store };
export const store: Store = (g.__exhibitStore ??= new MemoryStore());
