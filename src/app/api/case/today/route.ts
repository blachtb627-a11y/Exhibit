// Today's case number, the player's play (if any), their account state and
// the free practice case. Never the title, answers or case file.
import { PRACTICE_PACK } from "@/content/packs";
import { json, route } from "@/lib/server/actions";
import { dailyNeedsAccount, getSession, getTodaysCase } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { playView } from "@/lib/server/view";
import { gameDate, msUntilNextCase } from "@/lib/time";

export const GET = route(async () => {
  const session = await getSession();
  const { player, account } = session;
  const c = getTodaysCase();
  const practiceCase = PRACTICE_PACK.cases[0];
  const practicePlay = await store.getPlay(player.id, practiceCase.id, true);
  const needsAccount = dailyNeedsAccount(session);
  const base = {
    date: gameDate(),
    msUntilNext: msUntilNextCase(),
    lifelineBalance: player.lifelineBalance,
    streak: player.currentStreak,
    account,
    dailyNeedsAccount: needsAccount,
    practice: {
      id: practiceCase.id,
      status: practicePlay?.status ?? "new",
      score: practicePlay?.score ?? 0,
    },
  };
  if (!c) return json({ ...base, caseNumber: null, play: null });
  const play = needsAccount ? null : await store.getPlay(player.id, c.id);
  return json({ ...base, caseNumber: c.number, play: play ? playView(c, play, player) : null });
});
