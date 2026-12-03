// The Case Files section: each pack, whether this player has it, and how far
// they got in each of its cases. Titles only appear once a case is finished.
import { PACKS } from "@/content/packs";
import { json, route } from "@/lib/server/actions";
import { fakePayments, stripeConfigured } from "@/lib/server/payments";
import { getSession } from "@/lib/server/session";
import { store } from "@/lib/server/store";
import { PRODUCTS } from "@/lib/products";

export const GET = route(async () => {
  const session = await getSession();
  const { player, account } = session;
  const needsAccount = account.enabled && account.anonymous;
  const owned = needsAccount ? [] : await store.ownedProducts(player.id);
  const plays = needsAccount ? [] : (await store.playsForPlayer(player.id)).filter((p) => p.isArchive);

  return json({
    account,
    paymentsEnabled: stripeConfigured() || fakePayments(),
    packs: PACKS.map((pack) => ({
      id: pack.id,
      product: pack.product,
      name: pack.name,
      subtitle: pack.subtitle,
      priceCents: PRODUCTS[pack.product].priceCents,
      caseCount: pack.cases.length,
      owned: owned.includes(pack.product),
      cases: owned.includes(pack.product)
        ? pack.cases.map((c) => {
            const play = plays.find((p) => p.caseId === c.id);
            const finished = play && play.status !== "in_progress";
            return {
              id: c.id,
              number: c.number,
              status: play?.status ?? "new",
              score: play?.score ?? 0,
              title: finished ? c.title : null,
            };
          })
        : [],
    })),
  });
});
