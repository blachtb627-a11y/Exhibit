// Declines the extra heart: the case goes cold.
import { giveUp } from "@/lib/game";
import { commit, json, loadCtx, readBody, route, unwrap } from "@/lib/server/actions";

export const POST = route(async (req: Request) => {
  const { caseId } = await readBody(req);
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;
  const next = unwrap(giveUp(ctx.play));
  if (next instanceof Response) return next;
  const view = await commit(ctx, next, { type: "give_up", value: "" });
  return view instanceof Response ? view : json(view);
});
