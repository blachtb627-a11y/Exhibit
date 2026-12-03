// Declines the extra heart: the case goes cold.
import { giveUp } from "@/lib/game";
import { commit, json, loadCtx, unwrap } from "@/lib/server/actions";

export async function POST() {
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;
  const next = unwrap(giveUp(ctx.play));
  if (next instanceof Response) return next;
  return json(await commit(ctx, next, { type: "give_up", value: "" }));
}
