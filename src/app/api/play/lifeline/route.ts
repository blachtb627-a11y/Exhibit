// Spends a lifeline: "hunch" removes two wrong answers, "heart" adds a heart after the last one is lost.
import { extraHeart, hunch } from "@/lib/game";
import { commit, gameError, json, loadCtx, readBody, unwrap } from "@/lib/server/actions";

export async function POST(req: Request) {
  const { type } = await readBody(req);
  if (type !== "hunch" && type !== "heart") return gameError("bad_request");
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;
  if (ctx.player.lifelineBalance < 1) return gameError("no_lifelines");

  const next = type === "hunch" ? unwrap(hunch(ctx.play, ctx.c)) : unwrap(extraHeart(ctx.play));
  if (next instanceof Response) return next;
  const play = "play" in next ? next.play : next;
  ctx.player.lifelineBalance -= 1;
  return json(await commit(ctx, play, { type: "lifeline", value: type }));
}
