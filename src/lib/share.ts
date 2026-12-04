// Spoiler-free share text: never names the crime or any answer.

import { QUESTION_COUNT, questionMarkers, solvedCount, START_HEARTS, type Marker } from "./game";
import type { Play } from "./types";

const MARKER_EMOJI: Record<Marker, string> = {
  A: "🟢",
  B: "🟡",
  paid: "🟠",
  failed: "❌",
  unreached: "⬜",
};

export function shareText(opts: {
  /** "Case #12" for the daily case, "Case File #3" for Case Files. */
  label: string;
  play: Play;
  title: string;
  gotThisFar: number | null;
  siteUrl: string;
}): string {
  const { label, play, title, gotThisFar, siteUrl } = opts;
  const markers = questionMarkers(play).map((m) => MARKER_EMOJI[m]).join("");
  const reached = play.status === "closed" ? "Case closed" : `Reached round ${Math.min(QUESTION_COUNT, solvedCount(play) + 1)}`;
  const total = START_HEARTS + play.extraHearts;
  const hearts = "❤️".repeat(Math.max(0, play.hearts)) + "🖤".repeat(Math.max(0, total - play.hearts));
  const lines = [
    `EXHIBIT ${label} 🕵️ ${title}`,
    `${markers}  ${reached}  ${play.score.toLocaleString("en-US")}`,
    hearts + (play.lifelinesUsed ? `  💡${play.lifelinesUsed}` : ""),
  ];
  if (gotThisFar !== null) {
    lines.push(play.status === "closed" ? `Only ${gotThisFar}% closed it` : `Only ${gotThisFar}% got this far`);
  }
  lines.push(siteUrl.replace(/^https?:\/\//, ""));
  return lines.join("\n");
}
