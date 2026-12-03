// Opens exhibit B, C or D on the current question.
// B is free but drops the max to 600; C and D cost one lifeline each.
import { openExhibit } from "@/lib/game";
import { apiError, commit, json, loadCtx, readBody, route, unwrap } from "@/lib/server/actions";

export const POST = route(async (req: Request) => {
  const { label, caseId } = await readBody(req);
  if (label !== "B" && label !== "C" && label !== "D") return apiError("bad_request");
  const ctx = await loadCtx(caseId);
  if (ctx instanceof Response) return ctx;

  const r = unwrap(openExhibit(ctx.play, label));
  if (r instanceof Response) return r;
  const view = await commit(ctx, r.play, { type: "open_exhibit", value: label }, r.lifelineCost);
  return view instanceof Response ? view : json(view);
});
