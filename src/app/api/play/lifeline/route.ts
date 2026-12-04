// Spends lifelines: "hunch" (HUNCH_COST) removes two wrong answers, "heart" (1) adds a heart after the last one is lost.
import { extraHeart, hunch, HUNCH_COST } from "@/lib/game";
import { apiError, commit, json, loadCtx, readBody, route, unwrap } from "@/lib/server/actions";

export const POST = route(async (req: Request) => {
  const { type, caseId } = await readBody(req);
  if (type !== "hunch" && type !== "heart") return apiError("bad_request");
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;

  const next = type === "hunch" ? unwrap(hunch(ctx.play, ctx.c)) : unwrap(extraHeart(ctx.play, Date.now()));
  if (next instanceof Response) return next;
  const play = "play" in next ? next.play : next;
  const view = await commit(ctx, play, { type: "lifeline", value: type }, type === "hunch" ? HUNCH_COST : 1);
  return view instanceof Response ? view : json(view);
});
