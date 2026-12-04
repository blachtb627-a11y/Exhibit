// Checks an answer on the server and returns the live "got this far" stat.
import { answer, solvedCount } from "@/lib/game";
import { apiError, commit, json, loadCtx, readBody, route, unwrap } from "@/lib/server/actions";
import { store } from "@/lib/server/store";
import { gotThisFarPct } from "@/lib/stats";

export const POST = route(async (req: Request) => {
  const { option, caseId } = await readBody(req);
  if (typeof option !== "number") return apiError("bad_request");
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;

  const r = unwrap(answer(ctx.play, ctx.c, option, Date.now()));
  if (r instanceof Response) return r;
  const view = await commit(ctx, r.play, { type: "answer", value: String(option), correct: r.correct });
  if (view instanceof Response) return view;

  // Case Files plays have no live stats: players reach them on different days.
  const gotThisFar = r.correct && !ctx.c.pack ? gotThisFarPct(await store.caseStats(ctx.c.id), solvedCount(r.play)) : null;
  return json({ view, correct: r.correct, points: r.points, gotThisFar });
});
