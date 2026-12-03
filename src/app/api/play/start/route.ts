// Creates or resumes today's play. One counted play per player per case.
import { newPlay } from "@/lib/game";
import { apiError, json, route } from "@/lib/server/actions";
import { getSession, getTodaysCase } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";

export const POST = route(async () => {
  const { player } = await getSession();
  const c = getTodaysCase();
  if (!c) return apiError("no_case");
  let play = await store.getDailyPlay(player.id, c.id);
  if (!play) play = await store.createDailyPlay(newPlay(crypto.randomUUID(), player.id, c.id, false, Date.now()));
  return json(playView(c, play, player));
});
