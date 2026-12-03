// Called by an anonymous player just before signing in to an existing account.
import { cookies } from "next/headers";
import { json, route } from "@/lib/server/actions";
import { MERGE_COOKIE, MERGE_MAX_AGE, makeMergeToken } from "@/lib/server/mergeToken";
import { getSession } from "@/lib/server/session";

export const POST = route(async () => {
  const { player, account } = await getSession();
  if (!account.enabled || !account.anonymous) return json({ ok: false });
  (await cookies()).set(MERGE_COOKIE, makeMergeToken(player.id), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MERGE_MAX_AGE,
    path: "/",
  });
  return json({ ok: true });
});
