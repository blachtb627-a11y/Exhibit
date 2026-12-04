"use client";

import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/products";
import { api, ApiError, checkout, type PackCase, type PackInfo, type PacksResponse } from "./api";

const STATUS: Record<PackCase["status"], string> = {
  new: "Unopened",
  in_progress: "In progress",
  closed: "Closed",
  cold: "Gone cold",
};

/**
 * Case Files: a one-time purchase unlocks a pack of cases to play any time.
 * Needs an account, so the purchase and progress follow the player.
 */
export default function CaseFiles(props: {
  onOpen: (caseId: string) => void;
  onHome: () => void;
  onNeedAccount: (reason: string) => void;
  notice?: string | null;
}) {
  const [data, setData] = useState<PacksResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const shown = msg ?? props.notice ?? null;
  const [loadError, setLoadError] = useState(false);

  async function load() {
    try {
      setData(await api<PacksResponse>("/api/packs"));
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => {
    api<PacksResponse>("/api/packs")
      .then(setData)
      .catch(() => setLoadError(true));
  }, []);

  const needsAccount = data ? data.account.enabled && data.account.anonymous : false;
  const accountReason = "Case Files need a free account, so your cases and progress are saved on any device.";

  async function buy(pack: PackInfo) {
    if (needsAccount) return props.onNeedAccount(accountReason);
    setBusy(true);
    setMsg(null);
    try {
      if ((await checkout(pack.product)) === "granted") await load();
    } catch (e) {
      if (e instanceof ApiError && e.code === "account_required") props.onNeedAccount(accountReason);
      else if (e instanceof ApiError && e.code === "already_owned") await load();
      else if (e instanceof ApiError && e.code === "payments_not_configured") setMsg("Payments aren't switched on yet. Check back soon.");
      else setMsg("Couldn't start the payment. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="flex items-center justify-between">
        <button onClick={props.onHome} className="min-h-10 rounded bg-board-2 px-3 text-sm">
          ← Today
        </button>
        <span className="font-type text-sm text-muted">CASE FILES</span>
      </div>

      {shown && <p role="status" className="rounded-md bg-board-2 p-3 text-sm">{shown}</p>}
      {loadError && <p className="text-muted">Couldn&apos;t load Case Files. Check your connection and try again.</p>}
      {!data && !loadError && <p className="font-type mt-10 text-center text-muted">Opening the cabinet…</p>}

      {data?.packs.map((pack) =>
        pack.owned ? (
          <section key={pack.id}>
            <h1 className="font-type text-2xl font-bold">{pack.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {pack.cases.filter((c) => c.status === "closed" || c.status === "cold").length} of {pack.caseCount} finished
            </p>
            <ul className="mt-3 grid grid-cols-3 gap-2">
              {pack.cases.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => props.onOpen(c.id)}
                    className={`flex h-full min-h-28 w-full flex-col justify-between rounded-sm p-2 text-left ${
                      c.status === "new" ? "card-paper" : "card-back"
                    }`}
                  >
                    <span className="font-type text-xs font-bold">FILE #{c.number}</span>
                    {c.title && <span className="text-xs leading-tight">{c.title}</span>}
                    <span className="text-xs">
                      {c.status === "closed" ? "✅ " : c.status === "cold" ? "❄️ " : ""}
                      {STATUS[c.status]}
                      {c.status === "closed" || c.status === "cold" ? ` · ${c.score.toLocaleString("en-US")}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section key={pack.id} className="card-paper rounded-md p-5">
            <p className="font-type text-xs font-bold opacity-70">CASE FILES</p>
            <h1 className="font-type mt-1 text-2xl font-bold">{pack.caseCount} cases. Yours to keep.</h1>
            <p className="mt-2">{pack.subtitle}</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              <li>Real cases, separate from the daily one</li>
              <li>Same rules: four rounds against the clock, exhibits, three hearts</li>
              <li>Your progress is saved to your account</li>
            </ul>
            <button
              disabled={busy}
              onClick={() => buy(pack)}
              className="mt-4 w-full rounded bg-ink py-3 font-semibold text-manila disabled:opacity-60"
            >
              {busy ? "Opening checkout…" : `Unlock ${pack.caseCount} cases · ${formatPrice(pack.priceCents)}`}
            </button>
            <p className="mt-2 text-center text-xs opacity-70">
              {needsAccount ? "You'll create a free account first." : "One-time payment. Secure checkout by Stripe."}
            </p>
          </section>
        ),
      )}
    </div>
  );
}
