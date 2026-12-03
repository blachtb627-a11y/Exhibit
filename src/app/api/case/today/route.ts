// Today's case number and the player's play, if any. No title, answers or case file.
import { json } from "@/lib/server/actions";
import { getPlayer, getTodaysCase } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";
import { gameDate, msUntilNextCase } from "@/lib/time";

export async function GET() {
  const player = await getPlayer();
  const c = getTodaysCase();
  const base = {
    date: gameDate(),
    msUntilNext: msUntilNextCase(),
    lifelineBalance: player.lifelineBalance,
    streak: player.currentStreak,
  };
  if (!c) return json({ ...base, caseNumber: null, play: null });
  const play = await store.getDailyPlay(player.id, c.id);
  return json({ ...base, caseNumber: c.number, play: play ? playView(c, play, player) : null });
}
