// The browser's round clock reached zero. The server checks its own clock
// (loadCtx applies any time that has run out) and returns the play as it now
// stands. Calling it early does nothing.
import { json, loadCtx, readBody, route } from "@/lib/server/actions";
import { playView } from "@/lib/server/view";

export const POST = route(async (req: Request) => {
  const { caseId } = await readBody(req);
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;
  return json(playView(ctx.c, ctx.play, ctx.player));
});
