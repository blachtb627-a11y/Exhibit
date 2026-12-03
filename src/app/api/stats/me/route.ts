import { json, route } from "@/lib/server/actions";
import { getSession } from "@/lib/server/session";
import { store } from "@/lib/server/store";

export const GET = route(async () => {
  const { player } = await getSession();
  const plays = (await store.playsForPlayer(player.id)).filter((p) => !p.isArchive && p.status !== "in_progress");
  const closed = plays.filter((p) => p.status === "closed").length;
  return json({
    played: plays.length,
    closedPct: plays.length ? Math.round((100 * closed) / plays.length) : 0,
    currentStreak: player.currentStreak,
    bestStreak: player.bestStreak,
    averageScore: plays.length ? Math.round(plays.reduce((s, p) => s + p.score, 0) / plays.length) : 0,
    lifelineBalance: player.lifelineBalance,
  });
});
