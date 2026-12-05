// Spends a lifeline on an extra heart, offered once the last heart is lost.
import { extraHeart } from "@/lib/game";
import { apiError, commit, json, loadCtx, readBody, route, unwrap } from "@/lib/server/actions";

export const POST = route(async (req: Request) => {
  const { type, caseId } = await readBody(req);
  if (type !== "heart") return apiError("bad_request");
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;

  const play = unwrap(extraHeart(ctx.play, Date.now()));
  if (play instanceof Response) return play;
  const view = await commit(ctx, play, { type: "lifeline", value: type }, 1);
  return view instanceof Response ? view : json(view);
});
