// Checks an answer on the server and returns the live "got this far" stat.
import { answer, solvedCount } from "@/lib/game";
import { commit, gameError, json, loadCtx, readBody, unwrap } from "@/lib/server/actions";
import { store } from "@/lib/server/store";
import { computeCaseStats, gotThisFarPct } from "@/lib/stats";

export async function POST(req: Request) {
  const { option } = await readBody(req);
  if (typeof option !== "number") return gameError("bad_request");
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;

  const r = unwrap(answer(ctx.play, ctx.c, option));
  if (r instanceof Response) return r;
  const view = await commit(ctx, r.play, { type: "answer", value: String(option), correct: r.correct });

  let gotThisFar: number | null = null;
  if (r.correct) {
    const stats = computeCaseStats(await store.playsForCase(ctx.c.id));
    gotThisFar = gotThisFarPct(stats, solvedCount(r.play));
  }
  return json({ view, correct: r.correct, points: r.points, gotThisFar });
}
