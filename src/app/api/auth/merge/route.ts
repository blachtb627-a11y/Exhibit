// Called after signing in to an existing account: moves this device's
// anonymous plays into it (cases the account already played are skipped).
import { cookies } from "next/headers";
import { json, route } from "@/lib/server/actions";
import { MERGE_COOKIE, readMergeToken } from "@/lib/server/mergeToken";
import { getSession, recordFinish } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { gameDate } from "@/lib/time";

export const POST = route(async () => {
  const jar = await cookies();
  const fromId = readMergeToken(jar.get(MERGE_COOKIE)?.value);
  jar.delete(MERGE_COOKIE);
  const { player, account } = await getSession();
  if (!fromId || account.anonymous || fromId === player.id) return json({ moved: 0 });

  const moved = await store.mergePlayers(fromId, player.id);
  if (moved > 0) {
    // A case finished today on this device counts toward the account's streak.
    const today = gameDate();
    const plays = await store.playsForPlayer(player.id);
    const finishedToday = plays.some(
      (p) => !p.isArchive && p.finishedAt && gameDate(new Date(p.finishedAt)) === today,
    );
    if (finishedToday) await recordFinish(player);
  }
  return json({ moved });
});
