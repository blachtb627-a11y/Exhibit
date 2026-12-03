// Declines the extra heart: the case goes cold.
import { giveUp } from "@/lib/game";
import { commit, json, loadCtx, route, unwrap } from "@/lib/server/actions";

export const POST = route(async () => {
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;
  const next = unwrap(giveUp(ctx.play));
  if (next instanceof Response) return next;
  const view = await commit(ctx, next, { type: "give_up", value: "" });
  return view instanceof Response ? view : json(view);
});
