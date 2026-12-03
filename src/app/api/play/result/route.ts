// Final result, stats and the case file. Only once the play is finished.
import { solvedCount } from "@/lib/game";
import { gameError, json, loadCtx } from "@/lib/server/actions";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";
import { shareText } from "@/lib/share";
import { computeCaseStats, funnel, gotThisFarPct, percentile, titleFor } from "@/lib/stats";
import { msUntilNextCase } from "@/lib/time";

export async function GET(req: Request) {
  const ctx = await loadCtx();
  if (ctx instanceof Response) return ctx;
  const { c, play, player } = ctx;
  if (play.status === "in_progress") return gameError("not_finished");

  const stats = computeCaseStats(await store.playsForCase(c.id));
  const closed = play.status === "closed";
  const solved = solvedCount(play);
  const gotThisFar = gotThisFarPct(stats, closed ? 6 : solved);
  const beats = percentile(stats, play.score);
  const title = titleFor(closed, beats);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;

  return json({
    view: playView(c, play, player),
    closed,
    reachedQuestion: closed ? 6 : Math.min(6, solved + 1),
    score: play.score,
    gotThisFar,
    percentile: beats,
    title,
    funnel: funnel(stats),
    youStage: closed ? 6 : solved,
    share: shareText({ caseNumber: c.number, play, title, gotThisFar, siteUrl }),
    caseFile: c.case_file,
    msUntilNext: msUntilNextCase(),
  });
}
