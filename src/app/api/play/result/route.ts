// Final result, stats and the case file. Only once the play is finished.
import { QUESTION_COUNT, solvedCount } from "@/lib/game";
import { apiError, json, loadCtx, route } from "@/lib/server/actions";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";
import { shareText } from "@/lib/share";
import { computeCaseStats, funnel, gotThisFarPct, percentile, titleFor } from "@/lib/stats";
import { msUntilNextCase } from "@/lib/time";

export const GET = route(async (req: Request) => {
  const ctx = await loadCtx(new URL(req.url).searchParams.get("case"));
  if (ctx instanceof Response) return ctx;
  const { c, play, player } = ctx;
  if (play.status === "in_progress") return apiError("not_finished");

  // Case Files plays have no crowd stats: everyone plays them on different days.
  const daily = !c.pack;
  const stats = daily ? await store.caseStats(c.id) : computeCaseStats([]);
  const closed = play.status === "closed";
  const solved = solvedCount(play);
  const gotThisFar = gotThisFarPct(stats, closed ? QUESTION_COUNT : solved);
  const beats = percentile(stats, play.score);
  const title = titleFor(closed, beats);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;

  return json({
    view: playView(c, play, player),
    closed,
    reachedQuestion: closed ? QUESTION_COUNT : Math.min(QUESTION_COUNT, solved + 1),
    score: play.score,
    gotThisFar,
    percentile: beats,
    title,
    funnel: daily ? funnel(stats) : null,
    youStage: closed ? QUESTION_COUNT : solved,
    share: shareText({ label: daily ? `Case #${c.number}` : c.pack === "practice" ? "Practice case" : `Case File #${c.number}`, play, title, gotThisFar, siteUrl }),
    caseFile: c.case_file,
    msUntilNext: msUntilNextCase(),
  });
});
