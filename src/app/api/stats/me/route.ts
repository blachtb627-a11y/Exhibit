// The player's own stats, plus their past daily cases next to how everyone did.
import { ALL_CASES } from "@/content/cases";
import { json, route } from "@/lib/server/actions";
import { getSession } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { percentile, type CaseStats } from "@/lib/stats";

const HISTORY = 14;
// Below this many finished players an average says little, so it isn't shown.
const MIN_FOR_AVERAGE = 5;

function averageScore(s: CaseStats): number | null {
  if (s.finished < MIN_FOR_AVERAGE) return null;
  let total = 0;
  for (const [score, n] of Object.entries(s.histogram)) total += Number(score) * n;
  return Math.round(total / s.finished);
}

export const GET = route(async () => {
  const { player } = await getSession();
  const plays = (await store.playsForPlayer(player.id)).filter((p) => !p.isArchive && p.status !== "in_progress");
  const closed = plays.filter((p) => p.status === "closed").length;

  const recent = plays
    .map((p) => ({ p, c: ALL_CASES.find((c) => c.id === p.caseId) }))
    .filter((x) => x.c)
    .sort((a, b) => b.c!.publish_date.localeCompare(a.c!.publish_date))
    .slice(0, HISTORY);
  const history = await Promise.all(
    recent.map(async ({ p, c }) => {
      const s = await store.caseStats(c!.id);
      return {
        caseNumber: c!.number,
        date: c!.publish_date,
        // Titles are fine here: the player has finished these cases.
        title: c!.title,
        closed: p.status === "closed",
        score: p.score,
        worldAverage: averageScore(s),
        beats: percentile(s, p.score),
        players: s.finished,
      };
    }),
  );

  return json({
    played: plays.length,
    closedPct: plays.length ? Math.round((100 * closed) / plays.length) : 0,
    currentStreak: player.currentStreak,
    bestStreak: player.bestStreak,
    averageScore: plays.length ? Math.round(plays.reduce((s, p) => s + p.score, 0) / plays.length) : 0,
    lifelineBalance: player.lifelineBalance,
    history,
  });
});
