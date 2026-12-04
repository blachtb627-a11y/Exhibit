// Shared types for case content and play state.

export type ExhibitLabel = "A" | "B" | "C" | "D";
export const EXHIBIT_LABELS: ExhibitLabel[] = ["A", "B", "C", "D"];

export type ExhibitType =
  | "report"
  | "detail"
  | "witness"
  | "observation"
  | "place"
  | "headline"
  | "photo";

export interface Exhibit {
  label: ExhibitLabel;
  type: ExhibitType;
  text: string;
}

export type QuestionKey = "what" | "who" | "how" | "why" | "caught" | "ending";

export interface Question {
  key: QuestionKey;
  prompt: string;
  options: string[];
  correct_index: number;
  exhibits: Exhibit[]; // exactly A, B, C, D in order
}

export interface CaseFile {
  headline: string;
  story: string;
  what_next: string;
  image_url?: string;
  image_credit?: string;
  sources: { title: string; url: string }[];
}

export interface CaseData {
  id: string;
  number: number;
  publish_date: string; // YYYY-MM-DD, US Eastern day ("" for Case Files cases, which aren't scheduled)
  title: string; // never sent to the browser before the case ends
  difficulty: number;
  status: "draft" | "scheduled" | "live";
  /**
   * Words a player could type into a search engine to find this case:
   * names, places, years, nicknames, famous quotes. The checker makes sure
   * none of them appear in anything a free player can see.
   */
  search_terms: string[];
  questions: Question[];
  case_file: CaseFile;
  /** Set by the pack registry for Case Files cases; never in the JSON. */
  pack?: string;
}

export type PlayStatus = "in_progress" | "closed" | "cold";

export interface QuestionProgress {
  opened: ExhibitLabel[];
  wrong: number[];
  hunchRemoved: number[];
  solved: boolean;
  points: number;
  /** When this round's clock runs out (ms since epoch). Opening an exhibit pushes it back. */
  deadline?: number | null;
  /** Times the clock ran out on this round (each cost a heart, like a wrong answer). */
  timeouts?: number;
}

export interface Play {
  id: string;
  playerId: string;
  caseId: string;
  isArchive: boolean;
  startedAt: number;
  finishedAt: number | null;
  status: PlayStatus;
  hearts: number;
  extraHearts: number;
  current: number; // index of the round being worked on (0-3)
  questions: QuestionProgress[];
  lifelinesUsed: number;
  score: number;
  version: number; // optimistic lock: bumped on every save
}

export interface Player {
  id: string;
  createdAt: number;
  lifelineBalance: number;
  lastFreeGrantDate: string | null;
  isSubscriber: boolean;
  currentStreak: number;
  bestStreak: number;
  lastPlayedDate: string | null;
}
