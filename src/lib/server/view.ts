// Builds what the browser is allowed to see. Correct answers, unopened
// exhibits, future questions, the case title and the case file never leave
// the server before they are earned.
import "server-only";
import { msLeft, START_HEARTS } from "@/lib/game";
import type { CaseData, ExhibitLabel, ExhibitType, Play, Player } from "@/lib/types";

export interface QuestionView {
  prompt: string;
  options: string[];
  opened: { label: ExhibitLabel; type: ExhibitType; text: string }[];
  wrong: number[];
  hunchRemoved: number[];
  solved: boolean;
  points: number;
  /** Times the clock ran out on this round. */
  timeouts: number;
  correctIndex: number | null; // only once solved or the case is over
}

export interface PlayView {
  caseNumber: number;
  /** Case Files case id, or null for the daily case. */
  caseId: string | null;
  status: Play["status"];
  hearts: number;
  totalHearts: number;
  extraHeartsUsed: number;
  score: number;
  current: number;
  lifelinesUsed: number;
  lifelineBalance: number;
  needsRevive: boolean;
  /** Milliseconds left on this round's clock, or null when it isn't running. */
  msLeft: number | null;
  questions: QuestionView[];
}

export function playView(c: CaseData, play: Play, player: Player): PlayView {
  const over = play.status !== "in_progress";
  const count = over ? c.questions.length : play.questions.length;
  const questions: QuestionView[] = [];
  for (let i = 0; i < count; i++) {
    const qd = c.questions[i];
    const qp = play.questions[i];
    questions.push({
      prompt: qd.prompt,
      options: qd.options,
      opened: (qp?.opened ?? []).map((label) => {
        const ex = qd.exhibits.find((e) => e.label === label)!;
        return { label, type: ex.type, text: ex.text };
      }),
      wrong: qp?.wrong ?? [],
      hunchRemoved: qp?.hunchRemoved ?? [],
      solved: qp?.solved ?? false,
      points: qp?.points ?? 0,
      timeouts: qp?.timeouts ?? 0,
      correctIndex: over || qp?.solved ? qd.correct_index : null,
    });
  }
  return {
    caseNumber: c.number,
    caseId: c.pack ? c.id : null,
    status: play.status,
    hearts: play.hearts,
    totalHearts: START_HEARTS + play.extraHearts,
    extraHeartsUsed: play.extraHearts,
    score: play.score,
    current: play.current,
    lifelinesUsed: play.lifelinesUsed,
    lifelineBalance: player.lifelineBalance,
    needsRevive: play.status === "in_progress" && play.hearts <= 0,
    msLeft: msLeft(play, Date.now()),
    questions,
  };
}
