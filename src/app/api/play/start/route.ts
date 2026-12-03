// Creates or resumes today's play. One counted play per player per case.
import { newPlay } from "@/lib/game";
import { gameError, json } from "@/lib/server/actions";
import { getPlayer, getTodaysCase } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";

export async function POST() {
  const player = await getPlayer();
  const c = getTodaysCase();
  if (!c) return gameError("no_case");
  let play = await store.getDailyPlay(player.id, c.id);
  if (!play) {
    play = newPlay(crypto.randomUUID(), player.id, c.id, false, Date.now());
    await store.savePlay(play);
  }
  return json(playView(c, play, player));
}
