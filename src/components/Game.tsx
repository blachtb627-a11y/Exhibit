"use client";

import { ArrowIcon, BulbIcon, ChartIcon, FlameIcon, FolderIcon, HelpIcon, UserIcon } from "./Icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { EXHIBIT_BONUS_MS, HUNCH_COST, OPTION_COUNT, QUESTION_COUNT, ROUND_MS, START_HEARTS, TIME_GRACE_MS } from "@/lib/game";
import { formatPrice, PRODUCTS } from "@/lib/products";
import AccountModal from "./AccountModal";
import CaseFiles from "./CaseFiles";
import { api, ApiError, checkout, type Account, type AnswerResponse, type MyStats, type PlayView, type ResultResponse, type TodayResponse } from "./api";

type Screen = "loading" | "home" | "howto" | "case" | "results" | "files";

const SEEN_HOWTO = "exhibit_seen_howto";

export default function Game() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [view, setView] = useState<PlayView | null>(null);
  const [result, setResult] = useState<ResultResponse | null>(null);
  const [storeOpen, setStoreOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [accountModal, setAccountModal] = useState<{
    reason?: string;
    error?: string | null;
    start?: "create" | "signin";
    // What to open once the account is ready: the lifeline store or today's case.
    then?: "store" | "daily";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // null = today's case; otherwise the Case Files case being played.
  const [activeCase, setActiveCase] = useState<string | null>(null);
  const [filesNotice, setFilesNotice] = useState<string | null>(null);
  // A case waiting to start once a first-time player has read How to play, so
  // the round clock doesn't run while they read. undefined = none waiting.
  const [pendingCase, setPendingCase] = useState<string | null | undefined>(undefined);
  const [howtoReturn, setHowtoReturn] = useState<"home" | "case">("home");

  const loadResult = useCallback(async (caseId: string | null = null) => {
    const r = await api<ResultResponse>(caseId ? `/api/play/result?case=${encodeURIComponent(caseId)}` : "/api/play/result");
    setResult(r);
    setView(r.view);
  }, []);

  const refresh = useCallback(async () => {
    const t = await api<TodayResponse>("/api/case/today");
    setToday(t);
    setView(t.play);
    setResult(null);
    if (t.play && t.play.status !== "in_progress") await loadResult();
    return t;
  }, [loadResult]);

  useEffect(() => {
    (async () => {
      try {
        // Back from Google sign-in: move this device's anonymous plays into the account.
        const params = new URLSearchParams(location.search);
        const authDone = params.get("auth") === "done";
        const authError = params.get("auth_error");
        // Back from Stripe Checkout.
        const checkoutState = params.get("checkout");
        const checkoutSession = params.get("session_id");
        if (authDone || authError || checkoutState) history.replaceState(null, "", location.pathname);
        if (authDone) await api("/api/auth/merge", {});
        await refresh();
        setScreen("home");
        if (checkoutState === "done" && checkoutSession) {
          const r = await api<{ paid: boolean; product: string | null }>(
            `/api/store/confirm?session_id=${encodeURIComponent(checkoutSession)}`,
          ).catch(() => null);
          setFilesNotice(
            r?.paid
              ? "Payment received. Thank you!"
              : "We're still confirming your payment. It can take a minute; refresh if it doesn't appear.",
          );
          if (!r?.product || r.product.startsWith("case_files")) setScreen("files");
          else await refresh();
        } else if (checkoutState === "cancelled") {
          setFilesNotice("Payment cancelled. You weren't charged.");
          setScreen("files");
        }
        if (authError) {
          setAccountModal({
            error:
              authError === "identity_already_exists"
                ? "That Google account already has an Exhibit account. Use \"Sign in with Google\" instead."
                : "Sign-in didn't finish. Please try again.",
          });
        }
      } catch {
        setError("Could not load today's case. Check your connection and try again.");
      }
    })();
  }, [refresh]);

  const dailyAccountReason =
    "The daily case needs a free account. Your lifelines, streak and past results are saved, and you can see how you compare with everyone else.";

  async function openCase() {
    if (!localStorage.getItem(SEEN_HOWTO)) {
      setPendingCase(null);
      setScreen("howto");
      return;
    }
    await startDaily();
  }

  async function startDaily() {
    let v: PlayView;
    try {
      v = await api<PlayView>("/api/play/start", {});
    } catch (e) {
      if (e instanceof ApiError && e.code === "account_required") {
        setAccountModal({ reason: dailyAccountReason, then: "daily" });
        return;
      }
      throw e;
    }
    setActiveCase(null);
    setView(v);
    if (v.status !== "in_progress") {
      await loadResult();
      setScreen("results");
    } else setScreen("case");
  }

  async function openFile(caseId: string) {
    if (!localStorage.getItem(SEEN_HOWTO)) {
      setPendingCase(caseId);
      setScreen("howto");
      return;
    }
    await startFile(caseId);
  }

  async function startFile(caseId: string) {
    try {
      const v = await api<PlayView>("/api/play/start", { caseId });
      setActiveCase(caseId);
      setView(v);
      if (v.status !== "in_progress") {
        await loadResult(caseId);
        setScreen("results");
      } else setScreen("case");
    } catch {
      setFilesNotice("Couldn't open that file. Try again.");
    }
  }

  /** Back to the home screen, showing today's case again. */
  async function goHome() {
    if (activeCase) {
      setActiveCase(null);
      await refresh().catch(() => {});
    }
    setScreen("home");
  }

  async function onFinished() {
    await loadResult(activeCase);
    setScreen("results");
  }

  if (error) return <p className="mt-20 text-center text-muted">{error}</p>;
  if (screen === "loading" || !today) return <p className="font-type mt-20 text-center text-muted">Pulling the file…</p>;

  return (
    <>
      {screen === "home" && (
        <Home
          today={today}
          view={view}
          result={result}
          onOpen={openCase}
          onDailyAccount={(start) => setAccountModal({ reason: dailyAccountReason, start, then: "daily" })}
          onHowTo={() => { setHowtoReturn("home"); setScreen("howto"); }}
          onResults={() => setScreen("results")}
          onStats={() => setStatsOpen(true)}
          onStore={() => setStoreOpen(true)}
          onAccount={(reason) => setAccountModal({ reason })}
          onFiles={() => {
            setFilesNotice(null);
            setScreen("files");
          }}
        />
      )}
      {screen === "files" && (
        <CaseFiles
          // Remount (and reload) when the player signs in or out.
          key={`${today.account.anonymous}-${today.account.email}`}
          notice={filesNotice}
          onOpen={openFile}
          onHome={goHome}
          onNeedAccount={(reason) => setAccountModal({ reason })}
        />
      )}
      {screen === "howto" && (
        <HowTo
          onDone={() => {
            localStorage.setItem(SEEN_HOWTO, "1");
            if (pendingCase !== undefined) {
              const id = pendingCase;
              setPendingCase(undefined);
              (id === null ? startDaily() : startFile(id)).catch(() => setScreen("home"));
            } else setScreen(howtoReturn === "case" && view?.status === "in_progress" ? "case" : "home");
          }}
        />
      )}
      {screen === "case" && view && (
        <CaseScreen
          view={view}
          setView={setView}
          onFinished={onFinished}
          onStore={() => setStoreOpen(true)}
          onHowTo={() => { setHowtoReturn("case"); setScreen("howto"); }}
        />
      )}
      {screen === "results" && result && (
        <Results
          result={result}
          account={today.account}
          mode={activeCase === null ? "daily" : "file"}
          onHome={activeCase ? () => setScreen("files") : goHome}
          onAccount={() => setAccountModal({})}
        />
      )}
      {storeOpen && (
        <StoreModal
          balance={view?.lifelineBalance ?? today.lifelineBalance}
          account={today.account}
          onClose={() => setStoreOpen(false)}
          onNeedAccount={() => {
            setStoreOpen(false);
            setAccountModal({
              reason: "Create a free account to buy lifelines, so the lifelines you buy are saved to your account and never lost.",
              then: "store",
            });
          }}
        />
      )}
      {statsOpen && <StatsModal onClose={() => setStatsOpen(false)} />}
      {accountModal && today.account.enabled && (
        <AccountModal
          account={today.account}
          reason={accountModal.reason}
          initialError={accountModal.error}
          start={accountModal.start}
          onClose={() => setAccountModal(null)}
          onChanged={() => {
            const then = accountModal.then;
            refresh()
              .then(async (t) => {
                if (then === "store") setStoreOpen(true);
                if (then === "daily" && !t.dailyNeedsAccount && t.caseNumber !== null) await openCase();
              })
              .catch(() => setError("Could not reload your account. Refresh the page."));
          }}
        />
      )}
    </>
  );
}

/* ---------------------------------- Home ---------------------------------- */

function Home(props: {
  today: TodayResponse;
  view: PlayView | null;
  result: ResultResponse | null;
  onOpen: () => void;
  onDailyAccount: (start?: "create" | "signin") => void;
  onHowTo: () => void;
  onResults: () => void;
  onStats: () => void;
  onStore: () => void;
  onAccount: (reason?: string) => void;
  onFiles: () => void;
}) {
  const { today, view, result } = props;
  const finished = view && view.status !== "in_progress";
  const { account } = today;
  return (
    <div className="flex flex-col gap-8 pb-8">
      <TopIcons
        balance={view?.lifelineBalance ?? today.lifelineBalance}
        streak={today.streak}
        onHowTo={props.onHowTo}
        onStats={props.onStats}
        onStore={props.onStore}
        account={account}
        onAccount={() => props.onAccount()}
      />

      {/* Masthead */}
      <header className="pt-2 text-center">
        <h1 className="font-type text-5xl font-bold tracking-[0.18em]">EXHIBIT</h1>
        <div className="mx-auto mt-3 flex max-w-[16rem] items-center gap-3 text-muted">
          <span className="h-px flex-1 bg-muted/30" />
          <span className="font-type text-[11px] tracking-[0.3em]">TRUE CRIME DAILY</span>
          <span className="h-px flex-1 bg-muted/30" />
        </div>
        <p className="mx-auto mt-4 max-w-xs text-[15px] leading-relaxed text-muted">
          Real crimes, real evidence. Work out what happened, then read the true story.
        </p>
      </header>

      {/* Today's case, drawn as a manila case folder. */}
      <section>
        <div className="font-type ml-4 inline-block rounded-t-md bg-[#efdfb6] px-4 pb-1 pt-1.5 text-xs font-bold tracking-[0.2em] text-ink">
          {today.caseNumber === null ? "NO CASE" : `CASE NO. ${String(today.caseNumber).padStart(3, "0")}`}
        </div>
        <div className="card-paper rounded-md rounded-tl-none p-5">
          <div className="font-type flex items-baseline justify-between text-xs tracking-[0.15em] opacity-60">
            <span>TODAY&apos;S CASE</span>
            <span>{caseDate(today.date)}</span>
          </div>
          <h2 className="font-type mt-3 text-2xl font-bold leading-tight">
            {finished && result ? (result.closed ? "Case closed." : "Case gone cold.") : "A new true crime, every day."}
          </h2>

          {today.caseNumber === null ? (
            <p className="mt-2 text-[15px] opacity-75">No case filed for today. Check back soon.</p>
          ) : today.dailyNeedsAccount ? (
            <>
              <p className="mt-2 text-[15px] leading-relaxed opacity-75">
                Everyone gets the same case, so you can see how you stack up. A free account keeps your lifelines and
                past cases on any device.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  onClick={() => props.onDailyAccount("create")}
                  className="flex-1 rounded-md bg-string py-3 font-semibold text-chalk"
                >
                  Create free account
                </button>
                <button
                  onClick={() => props.onDailyAccount("signin")}
                  className="rounded-md border border-ink/30 px-5 py-3 font-semibold"
                >
                  Log in
                </button>
              </div>
            </>
          ) : finished && result ? (
            <>
              <p className="mt-2 text-[15px] opacity-75">
                {result.closed ? result.title : "The trail went cold."} · {result.score.toLocaleString("en-US")} pts
              </p>
              <button onClick={props.onResults} className="mt-5 w-full rounded-md bg-ink py-3 font-semibold text-manila">
                See results
              </button>
            </>
          ) : (
            <>
              <p className="mt-2 text-[15px] leading-relaxed opacity-75">
                Same case for everyone. Four rounds against the clock, then see how you compare.
              </p>
              <button
                onClick={props.onOpen}
                className="font-type mt-5 w-full rounded-md bg-string py-4 text-lg font-bold tracking-wider text-chalk"
              >
                {view ? "Resume case" : "Open case file"}
              </button>
            </>
          )}

          {today.caseNumber !== null && (
            <div className="mt-5 border-t border-dashed border-ink/25 pt-3">
              <Countdown ms={today.msUntilNext} prefix="Next case in " className="text-center text-sm opacity-60" />
            </div>
          )}
        </div>
      </section>

      <button
        onClick={props.onFiles}
        className="group flex w-full items-center gap-4 rounded-md border border-chalk/10 px-4 py-4 text-left transition-colors hover:border-chalk/25"
      >
        <FolderIcon className="h-6 w-6 shrink-0 text-manila" />
        <span className="flex-1">
          <span className="font-type block font-bold">Case Files</span>
          <span className="block text-sm text-muted">15 more true crimes, play any time</span>
        </span>
        <ArrowIcon className="h-5 w-5 text-muted transition-transform group-hover:translate-x-0.5" />
      </button>

      {account.enabled && !account.anonymous && (
        <button onClick={() => props.onAccount()} className="-mt-4 w-full text-center text-sm text-muted">
          Signed in{account.email ? ` as ${account.email}` : ""} · <span className="underline">Account</span>
        </button>
      )}
    </div>
  );
}

/** "2026-12-04" → "4 DEC 2026". */
function caseDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).toUpperCase();
}

function TopIcons(props: {
  balance: number;
  streak: number;
  account: Account;
  onHowTo: () => void;
  onStats: () => void;
  onStore: () => void;
  onAccount: () => void;
}) {
  return (
    <nav className="-mx-2 flex items-center justify-between text-muted">
      <span
        className="flex items-center gap-1.5 px-2 text-sm tabular-nums"
        title="Current streak"
        aria-label={`Streak ${props.streak} days`}
      >
        <FlameIcon className={`h-5 w-5 ${props.streak > 0 ? "text-string" : ""}`} />
        <span className={props.streak > 0 ? "text-chalk" : ""}>{props.streak}</span>
      </span>
      <div className="flex items-center">
        <IconButton label="How to play" onClick={props.onHowTo}>
          <HelpIcon />
        </IconButton>
        <IconButton label="Your stats" onClick={props.onStats}>
          <ChartIcon />
        </IconButton>
        <IconButton label={`Store, ${props.balance} lifelines`} onClick={props.onStore}>
          <BulbIcon />
          <span className="text-sm tabular-nums text-chalk">{props.balance}</span>
        </IconButton>
        {props.account.enabled && (
          <IconButton label={props.account.anonymous ? "Create account or sign in" : "Your account"} onClick={props.onAccount}>
            <span className="relative">
              <UserIcon />
              {!props.account.anonymous && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#6fbf73] ring-2 ring-board" />
              )}
            </span>
          </IconButton>
        )}
      </div>
    </nav>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 transition-colors hover:bg-chalk/5 hover:text-chalk"
    >
      {children}
    </button>
  );
}

function Countdown({ ms, prefix = "Next case in ", className }: { ms: number; prefix?: string; className?: string }) {
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setLeft(Math.max(0, ms - (Date.now() - start))), 1000);
    return () => clearInterval(t);
  }, [ms]);
  const s = Math.floor(left / 1000);
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return (
    <p className={`font-type ${className ?? ""}`}>
      {prefix}
      {hh}:{mm}:{ss}
    </p>
  );
}

/* --------------------------------- How to --------------------------------- */

function HowTo({ onDone }: { onDone: () => void }) {
  const cards = [
    ["Real crimes", "Every case is a crime that really happened. When you finish, you read the true story, with sources."],
    [`${QUESTION_COUNT} rounds`, `What happened, who did it, how they did it, and how they were caught. Each round has ${OPTION_COUNT} possible answers.`],
    [
      `${ROUND_MS / 1000}-second clock`,
      `Each round has ${ROUND_MS / 1000} seconds. Opening an exhibit adds ${EXHIBIT_BONUS_MS / 1000} more. If time runs out you lose a heart and the clock starts again.`,
    ],
    ["Exhibits", "Each round starts with one clue. Tap the glowing exhibit for another: B is free but drops the round from 1000 to 600 points. C and D cost a lifeline each and keep 1000."],
    [`${START_HEARTS} hearts`, "A wrong answer, or running out of time, costs a heart and 100 points. Run out of hearts and the case goes cold."],
    ["Hunch", `Stuck? A hunch crosses out 2 wrong answers for ${HUNCH_COST} lifelines.`],
  ];
  return (
    <div className="flex min-h-[80vh] flex-col justify-center gap-4">
      <h2 className="font-type text-center text-2xl font-bold">HOW TO PLAY</h2>
      {cards.map(([h, t], i) => (
        <div key={h} className="card-paper rounded-md p-4">
          <p className="font-type font-bold">
            {i + 1}. {h}
          </p>
          <p className="mt-1">{t}</p>
        </div>
      ))}
      <button onClick={onDone} className="mt-2 rounded-md bg-string py-4 font-semibold">
        Got it
      </button>
    </div>
  );
}

/* ---------------------------------- Case ---------------------------------- */

const BONUS_S = EXHIBIT_BONUS_MS / 1000;

/** What opening an exhibit costs, using this round's current max points. */
function exhibitCost(label: "B" | "C" | "D", q: { wrong: number[]; timeouts: number; opened: { label: string }[] }): string {
  const penalty = 100 * (q.wrong.length + q.timeouts);
  const now = Math.max(0, (q.opened.some((e) => e.label === "B") ? 600 : 1000) - penalty);
  if (label === "B") return `+${BONUS_S}s · free, but max points drop ${now} → ${Math.max(0, 600 - penalty)}`;
  return `+${BONUS_S}s · costs 1 💡 · keeps ${now} points`;
}

/**
 * The round clock. Counts down from what the server said was left; once it is
 * past zero (plus the server's grace period) it calls `onExpire` so the server
 * can apply it. Remount it (via `key`) whenever a new view arrives.
 */
function RoundClock({ msLeft, paused, onExpire }: { msLeft: number; paused: boolean; onExpire: () => void }) {
  const [end] = useState(() => Date.now() + msLeft);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (!fired.current && n > end + TIME_GRACE_MS + 300) {
        fired.current = true;
        onExpire();
      }
    }, 200);
    return () => clearInterval(t);
  }, [end, paused, onExpire]);
  const left = Math.max(0, end - now);
  const secs = Math.ceil(left / 1000);
  const urgent = secs <= 10;
  return (
    <div className="flex flex-col items-end">
      <span
        role="timer"
        aria-label={`${secs} seconds left`}
        className={`font-type text-3xl font-bold tabular-nums ${urgent ? "animate-pulse text-string" : ""}`}
      >
        {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
      </span>
      <span className="mt-1 h-1.5 w-24 rounded bg-board-2">
        <span
          className={`block h-1.5 rounded ${urgent ? "bg-string" : "bg-manila"}`}
          style={{ width: `${Math.min(100, (100 * left) / ROUND_MS)}%` }}
        />
      </span>
    </div>
  );
}

/** The next exhibit the player can open on this question, if any. */
function nextExhibit(opened: string[]): "B" | "C" | "D" | null {
  for (const l of ["B", "C", "D"] as const) if (!opened.includes(l)) return l;
  return null;
}

/** Reminds players every case is real. */
function TrueStoryBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`font-type inline-block rounded border-2 border-string px-2 py-0.5 text-xs font-bold tracking-[0.2em] text-string ${className}`}
    >
      TRUE STORY
    </span>
  );
}

function CaseScreen(props: {
  view: PlayView;
  setView: (v: PlayView) => void;
  onFinished: () => void;
  onStore: () => void;
  onHowTo: () => void;
}) {
  const { view, setView } = props;
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ points: number; gotThisFar: number | null } | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(text: string) {
    setToast(text);
    setTimeout(() => setToast(null), 1800);
  }

  const q = view.questions[view.current];

  // The clock reached zero: the server applies it and says what happened.
  const onExpire = useCallback(async () => {
    try {
      const v = await api<PlayView>("/api/play/timeout", { caseId: view.caseId });
      if (v.hearts < view.hearts || v.status !== view.status) showToast("⏰ Time's up! −1 ❤️");
      setView(v);
    } catch {
      /* the next action resyncs */
    }
  }, [view.caseId, view.hearts, view.status, setView]);
  const qIndex = view.current;

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (busy) return;
    setBusy(true);
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_lifelines") props.onStore();
    } finally {
      setBusy(false);
    }
  }

  async function openExhibit(label: "B" | "C" | "D") {
    if (label !== "B" && view.lifelineBalance < 1) return props.onStore();
    const v = await run(() => api<PlayView>("/api/play/exhibit", { label, caseId: view.caseId }));
    if (v) {
      setView(v);
      showToast(`⏱️ +${BONUS_S} seconds`);
    }
  }

  async function pick(option: number) {
    const r = await run(() => api<AnswerResponse>("/api/play/answer", { option, caseId: view.caseId }));
    if (!r) return;
    if (r.correct) {
      setFlash({ points: r.points, gotThisFar: r.gotThisFar });
      setTimeout(() => {
        setFlash(null);
        setView(r.view);
        if (r.view.status !== "in_progress") props.onFinished();
      }, 1400);
    } else {
      setShakeKey((k) => k + 1);
      setView(r.view);
    }
  }

  async function lifeline(type: "hunch" | "heart") {
    if (view.lifelineBalance < (type === "hunch" ? HUNCH_COST : 1)) return props.onStore();
    const v = await run(() => api<PlayView>("/api/play/lifeline", { type, caseId: view.caseId }));
    if (v) setView(v);
  }

  async function giveUp() {
    const v = await run(() => api<PlayView>("/api/play/giveup", { caseId: view.caseId }));
    if (v) {
      setView(v);
      props.onFinished();
    }
  }

  // Earlier exhibits stay visible so the picture builds.
  const earlier = view.questions.slice(0, qIndex).flatMap((qq, i) => qq.opened.map((e) => ({ ...e, q: i + 1 })));
  const openedLabels = q.opened.map((e) => e.label);
  const max = openedLabels.includes("B") ? 600 : 1000;
  const maxNow = Math.max(0, max - 100 * (q.wrong.length + q.timeouts));
  const next = nextExhibit(openedLabels);

  return (
    <div className="flex flex-col gap-3">
      {/* Top bar */}
      <div className="flex items-center justify-between text-sm">
        <span className="font-type">
          {view.caseId ? `File #${view.caseNumber}` : `#${view.caseNumber}`}
        </span>
        <span aria-label={`${view.hearts} of ${view.totalHearts} hearts left`}>
          {Array.from({ length: view.totalHearts }, (_, i) => (i < view.hearts ? "❤️" : "🖤")).join("")}
        </span>
        <span className="font-type">{view.score.toLocaleString("en-US")}</span>
        <button aria-label="How to play" onClick={props.onHowTo} className="min-h-9 min-w-9 rounded bg-board-2">
          ?
        </button>
      </div>

      {/* Round header: the question is the round's title. */}
      <header className="rounded-md border-b-2 border-string/60 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-type text-xs font-bold tracking-[0.2em] text-string">
              ROUND {qIndex + 1} OF {QUESTION_COUNT}
            </p>
            <div className="mt-1.5 flex gap-1.5" aria-hidden>
              {Array.from({ length: QUESTION_COUNT }, (_, i) => (
                <span
                  key={i}
                  className={`h-2 w-6 rounded-full ${i < qIndex ? "bg-manila" : i === qIndex ? "bg-string" : "bg-muted/30"}`}
                />
              ))}
            </div>
          </div>
          {view.msLeft !== null && (
            <RoundClock
              key={`${view.current}-${view.hearts}-${view.msLeft}`}
              msLeft={view.msLeft}
              paused={!!flash || view.needsRevive}
              onExpire={onExpire}
            />
          )}
        </div>
        <h1 className="font-type mt-3 text-3xl font-bold leading-tight">{q.prompt}</h1>
        <p className="mt-2 text-xs text-muted">
          <TrueStoryBadge className="mr-2 align-middle" />
          This really happened. Work out what.
        </p>
      </header>

      {/* Exhibit board */}
      <div className="grid grid-cols-2 gap-2">
        {(["A", "B", "C", "D"] as const).map((label) => {
          const ex = q.opened.find((e) => e.label === label);
          if (ex) {
            return (
              <div key={label} className="card-paper rounded-sm p-2.5 text-sm leading-snug">
                <p className="font-type text-xs font-bold opacity-70">EXHIBIT {label}</p>
                <p className="mt-1">{ex.text}</p>
              </div>
            );
          }
          const locked = label === "D" && !openedLabels.includes("C");
          const glowing = label === next;
          return (
            <button
              key={label}
              disabled={busy || locked}
              onClick={() => openExhibit(label as "B" | "C" | "D")}
              aria-label={`Open exhibit ${label} for another clue. ${exhibitCost(label as "B" | "C" | "D", q)}`}
              className={`card-back flex min-h-24 flex-col items-center justify-center rounded-sm p-2 text-center text-xs disabled:opacity-50 ${
                glowing ? "exhibit-glow" : ""
              }`}
            >
              <span className="font-type text-sm font-bold">
                {label === "B" ? "" : "🔒 "}EXHIBIT {label}
              </span>
              {glowing && <span className="mt-1 font-semibold text-manila">👆 Tap for another clue</span>}
              <span className="mt-1 text-muted">{locked ? "Open C first" : exhibitCost(label as "B" | "C" | "D", q)}</span>
            </button>
          );
        })}
      </div>

      {earlier.length > 0 && (
        <details className="rounded-md bg-board-2 p-2 text-sm">
          <summary className="cursor-pointer text-muted">Earlier evidence ({earlier.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {earlier.map((e) => (
              <li key={`${e.q}${e.label}`}>
                <span className="font-type text-xs text-muted">
                  Q{e.q}·{e.label}
                </span>{" "}
                {e.text}
              </li>
            ))}
          </ul>
        </details>
      )}

      {next && q.wrong.length > 0 && (
        <p role="status" className="rounded-md border border-manila-dark/40 bg-board-2 px-3 py-2 text-sm">
          Not sure? Tap <span className="font-semibold text-manila">Exhibit {next}</span> above for another clue.{" "}
          <span className="text-muted">{exhibitCost(next, q)}.</span>
        </p>
      )}

      {/* Question */}
      <div key={shakeKey} className={shakeKey ? "animate-shake" : ""}>
        <div className="flex items-baseline justify-between">
          <p className="text-sm text-muted">Pick one</p>
          <span className="font-type text-xs text-muted">max {maxNow}</span>
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {q.options.map((opt, i) => {
            const out = q.wrong.includes(i) || q.hunchRemoved.includes(i);
            return (
              <button
                key={i}
                disabled={busy || out || view.needsRevive || !!flash}
                onClick={() => pick(i)}
                className={`min-h-12 rounded-md border px-4 py-2.5 text-left ${
                  out ? "border-transparent bg-board-2 text-muted line-through" : "border-manila-dark/40 bg-board-2 hover:border-manila"
                }`}
              >
                {q.wrong.includes(i) && <span aria-label="wrong">✗ </span>}
                {opt}
              </button>
            );
          })}
        </div>
      </div>

      {/* Lifeline bar */}
      <div className="flex items-center justify-between rounded-md bg-board-2 p-2 text-sm">
        <button onClick={props.onStore} className="min-h-10 px-2" aria-label="Lifelines, open store">
          💡 {view.lifelineBalance}
        </button>
        <button
          disabled={busy || q.hunchRemoved.length > 0}
          onClick={() => lifeline("hunch")}
          className="min-h-10 rounded bg-board px-3 disabled:opacity-40"
        >
          Hunch: cross out 2 for 💡{HUNCH_COST}
        </button>
      </div>

      {toast && (
        <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-20 flex justify-center">
          <span className="font-type rounded-full bg-ink px-4 py-2 text-lg font-bold text-manila shadow-lg">{toast}</span>
        </div>
      )}

      {flash && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/60 text-center">
          <div className="stamp animate-stamp px-5 py-2 text-3xl text-green-400">SOLVED</div>
          <p className="font-type mt-4 text-2xl">+{flash.points}</p>
          {flash.gotThisFar !== null && <p className="mt-2 text-muted">{flash.gotThisFar}% of detectives got this far</p>}
        </div>
      )}

      {view.needsRevive && (
        <Modal onClose={() => {}}>
          <p className="font-type text-xl font-bold">Out of hearts</p>
          <p className="mt-2">Keep investigating?</p>
          <div className="mt-4 flex flex-col gap-2">
            {view.extraHeartsUsed < 2 && (
              <button onClick={() => lifeline("heart")} className="rounded bg-string py-3 font-semibold">
                +1 heart for 1 lifeline (you have {view.lifelineBalance})
              </button>
            )}
            <button onClick={giveUp} className="rounded bg-board-2 py-3">
              Close the file
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* --------------------------------- Results -------------------------------- */

/**
 * The finish screen: how you did and where you rank first, then the true
 * story of what really happened, the answers, and sources.
 */
function Results({
  result,
  account,
  mode,
  onHome,
  onAccount,
}: {
  result: ResultResponse;
  account: Account;
  /** Case Files cases have no daily stats, streak or countdown. */
  mode: "daily" | "file";
  onHome: () => void;
  onAccount: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isFile = mode !== "daily";
  const f = result.caseFile;

  async function share() {
    const text = result.share;
    const mobile = typeof navigator !== "undefined" && "share" in navigator && /Mobi|Android|iPhone/i.test(navigator.userAgent);
    try {
      if (mobile) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* user cancelled */
    }
  }

  const rank =
    result.percentile !== null
      ? `Better than ${result.percentile}% of detectives`
      : result.gotThisFar !== null
        ? `${result.gotThisFar}% of detectives got this far`
        : isFile
          ? null
          : "You're one of the first on this case. Check back later to see where you rank.";

  return (
    <div className="flex flex-col gap-4 pb-10">
      {/* 1. Your result and where you rank */}
      <section className="card-paper mt-2 rounded-md p-5 text-center">
        <div className={`stamp animate-stamp mx-auto inline-block px-4 py-1 text-xl ${result.closed ? "text-green-700" : "text-string"}`}>
          {result.closed ? "CASE CLOSED" : "CASE GONE COLD"}
        </div>
        <p className="font-type mt-4 text-5xl font-bold tabular-nums">{result.score.toLocaleString("en-US")}</p>
        <p className="text-sm opacity-70">points</p>
        {result.closed && <p className="font-type mt-3 text-xl font-bold">{result.title}</p>}
        {!result.closed && (
          <p className="mt-1 text-sm">
            Reached round {result.reachedQuestion} of {QUESTION_COUNT}
          </p>
        )}
        {rank && <p className="mt-2 font-semibold">{rank}</p>}
      </section>

      {result.funnel && (
        <section className="rounded-md bg-board-2 p-4">
          <p className="font-type mb-2 font-bold">How far everyone got</p>
          <ul className="space-y-1.5 text-sm">
            {result.funnel.map((row, i) => (
              <li key={row.label} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-2">
                <span className={i === result.youStage ? "font-bold text-manila" : "text-muted"}>
                  {row.label}
                  {i === result.youStage && " ← you"}
                </span>
                <span className="h-2.5 rounded bg-board">
                  <span className="block h-2.5 rounded bg-manila" style={{ width: `${row.pct}%` }} />
                </span>
                <span className="font-type text-right">{row.pct}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex gap-2">
        <button onClick={share} className="flex-1 rounded-md bg-string py-3.5 font-semibold">
          {copied ? "Copied" : "Share result"}
        </button>
        <button onClick={onHome} className="flex-1 rounded-md bg-board-2 py-3.5">
          {mode === "file" ? "Case Files" : "Home"}
        </button>
      </div>
      {!isFile && <Countdown ms={result.msUntilNext} className="text-center text-sm text-muted" />}

      {account.enabled && account.anonymous && !isFile && (
        <button onClick={onAccount} className="rounded-md border border-manila-dark/50 bg-board-2 p-4 text-left">
          <span className="font-type font-bold">Save your streak</span>
          <span className="mt-1 block text-sm text-muted">
            Create a free account to keep your streak and stats, and play on any device.
          </span>
        </button>
      )}

      {/* 2. The true story */}
      <article className="card-paper mt-4 overflow-hidden rounded-md">
        <div className="bg-string px-5 py-2.5 text-chalk">
          <p className="font-type text-sm font-bold tracking-[0.2em]">✅ THIS REALLY HAPPENED</p>
        </div>
        <div className="p-5">
          <p className="font-type text-xs font-bold tracking-[0.2em] opacity-70">THE TRUE STORY</p>
          <h2 className="font-type mt-1 text-2xl font-bold leading-tight">{f.headline}</h2>
          {f.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.image_url} alt="" className="mt-3 w-full rounded-sm" />
          )}
          {f.image_credit && <p className="mt-1 text-xs opacity-70">{f.image_credit}</p>}
          <p className="mt-3 leading-relaxed">{f.story}</p>
          <div className="mt-4 rounded-sm border-l-4 border-string bg-black/5 px-3 py-2">
            <p className="font-type text-xs font-bold tracking-[0.15em] opacity-70">WHAT HAPPENED NEXT</p>
            <p className="mt-1">{f.what_next}</p>
          </div>

          <p className="font-type mt-5 text-xs font-bold tracking-[0.15em] opacity-70">THE ANSWERS</p>
          <ol className="mt-2 space-y-2">
            {result.view.questions.map((q, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden>{q.solved ? "✅" : "❌"}</span>
                <span>
                  <span className="block text-sm opacity-70">{q.prompt}</span>
                  <span className="font-semibold">{q.correctIndex !== null ? q.options[q.correctIndex] : ""}</span>
                </span>
              </li>
            ))}
          </ol>

          {f.sources.length > 0 && (
            <>
              <p className="font-type mt-5 text-xs font-bold tracking-[0.15em] opacity-70">SOURCES · READ THE REAL REPORTING</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {f.sources.map((src) => (
                  <li key={src.url}>
                    <a className="underline" href={src.url} target="_blank" rel="noopener noreferrer">
                      {src.title}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </article>
    </div>
  );
}

/* --------------------------------- Modals --------------------------------- */

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-lg bg-board p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function StoreModal({
  balance,
  account,
  onClose,
  onNeedAccount,
}: {
  balance: number;
  account: Account;
  onClose: () => void;
  onNeedAccount: () => void;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const needsAccount = account.enabled && account.anonymous;
  async function buy(product: string) {
    if (needsAccount) return onNeedAccount();
    try {
      if ((await checkout(product)) === "granted") setMsg("Added to your lifelines.");
    } catch (e) {
      if (e instanceof ApiError && e.code === "account_required") return onNeedAccount();
      if (e instanceof ApiError && e.code === "payments_not_configured") setMsg("Payments aren't switched on yet.");
      else setMsg("Couldn't start the payment. Try again.");
    }
  }
  const packs = (["lifelines_small", "lifelines_medium", "lifelines_large"] as const).map((id) => [
    id,
    `${PRODUCTS[id].lifelines} lifelines`,
    formatPrice(PRODUCTS[id].priceCents),
  ]);
  return (
    <Modal onClose={onClose}>
      <p className="font-type text-xl font-bold">Lifelines: {balance}</p>
      <p className="mt-1 text-sm text-muted">You get 2 free each day (up to 4). Paid help shows as 💡 in your share result.</p>
      {needsAccount && <p className="mt-2 text-sm">Buying needs a free account, so the lifelines you buy are saved and never lost.</p>}
      <div className="mt-4 flex flex-col gap-2">
        {packs.map(([id, name, price]) => (
          <button key={id} onClick={() => buy(id)} className="flex justify-between rounded bg-board-2 px-4 py-3">
            <span>{name}</span>
            <span className="font-semibold">{price}</span>
          </button>
        ))}
      </div>
      {msg && <p className="mt-3 text-sm text-string">{msg}</p>}
      <button onClick={onClose} className="mt-4 w-full rounded py-2 text-muted">
        Close
      </button>
    </Modal>
  );
}

function StatsModal({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<MyStats | null>(null);
  useEffect(() => {
    api<MyStats>("/api/stats/me").then(setS).catch(() => {});
  }, []);
  return (
    <Modal onClose={onClose}>
      <p className="font-type text-xl font-bold">Your stats</p>
      {s ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-center">
          {[
            ["Played", s.played],
            ["Closed", `${s.closedPct}%`],
            ["Streak", s.currentStreak],
            ["Best streak", s.bestStreak],
            ["Avg score", s.averageScore.toLocaleString("en-US")],
            ["Lifelines", s.lifelineBalance],
          ].map(([k, v]) => (
            <div key={k} className="rounded bg-board-2 p-3">
              <dd className="font-type text-2xl font-bold">{v}</dd>
              <dt className="text-xs text-muted">{k}</dt>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 text-muted">Loading…</p>
      )}
      {s && (
        <div className="mt-5">
          <p className="font-type font-bold">Past daily cases</p>
          {s.history.length === 0 ? (
            <p className="mt-1 text-sm text-muted">Finish a daily case to see how you did against everyone else.</p>
          ) : (
            <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto text-sm">
              {s.history.map((h) => (
                <li key={h.caseNumber} className="rounded bg-board-2 p-3">
                  <div className="flex justify-between gap-2">
                    <span className="font-type">#{h.caseNumber} · {h.title}</span>
                    <span>{h.closed ? "✅" : "❄️"}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-muted">
                    <span>
                      You <span className="font-type text-chalk">{h.score.toLocaleString("en-US")}</span>
                      {h.worldAverage !== null && <> · Average {h.worldAverage.toLocaleString("en-US")}</>}
                    </span>
                    <span>{h.beats !== null ? `Beat ${h.beats}%` : `${h.players} played`}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <button onClick={onClose} className="mt-4 w-full rounded py-2 text-muted">
        Close
      </button>
    </Modal>
  );
}
