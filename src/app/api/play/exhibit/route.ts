// Opens exhibit B, C or D on the current question.
// B is free but drops the max to 600; C and D cost one lifeline each.
import { isPaid, openExhibit } from "@/lib/game";
import { commit, gameError, json, loadCtx, readBody, unwrap } from "@/lib/server/actions";
import type { ExhibitLabel } from "@/lib/types";

export async function POST(req: Request) {
  const { label } = await readBody(req);
  if (label !== "B" && label !== "C" && label !== "D") return gameError("bad_request");
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;
  if (isPaid(label) && ctx.player.lifelineBalance < 1) return gameError("no_lifelines");

  const r = unwrap(openExhibit(ctx.play, label as ExhibitLabel));
  if (r instanceof Response) return r;
  ctx.player.lifelineBalance -= r.lifelineCost;
  const view = await commit(ctx, r.play, { type: "open_exhibit", value: label });
  return json(view);
}
