// Creates or resumes a play: today's case, or with `caseId` an unlocked Case Files case.
// One play per player per case.
import { newPlay } from "@/lib/game";
import { json, readBody, resolveCase, route, syncClock } from "@/lib/server/actions";
import { getSession } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";

export const POST = route(async (req: Request) => {
  const { caseId } = await readBody(req);
  const session = await getSession();
  const { player } = session;
  const c = await resolveCase(session, caseId);
  if (c instanceof Response) return c;
  const archive = Boolean(c.pack);
  let play = await store.getPlay(player.id, c.id, archive);
  if (!play) play = await store.createPlay(newPlay(crypto.randomUUID(), player.id, c.id, archive, Date.now()));
  else play = await syncClock(play);
  return json(playView(c, play, player));
});
