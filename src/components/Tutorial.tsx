"use client";

// The how-to-play tutorial: a pretend round that plays itself, one step at a
// time, with a tap marker showing where a player would touch. Players can skip
// it at any point. With reduced motion on, nothing moves on its own: each step
// shows its end state and the player steps through with Next.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  EXHIBIT_BONUS_MS,
  FULL_POINTS,
  OPTION_COUNT,
  QUESTION_COUNT,
  REDUCED_POINTS,
  ROUND_MS,
  START_HEARTS,
  WRONG_PENALTY,
} from "@/lib/game";
import { ClockIcon, HeartIcon, RoundsIcon, SearchIcon } from "./Icons";

const ROUND_S = ROUND_MS / 1000;
const BONUS_S = EXHIBIT_BONUS_MS / 1000;
/** When, in each action step, the pretend tap lands. */
const TAP_AT = 1300;
const TICK = 100;

type Target = "A" | "B" | "clock" | "wrong" | "right" | "dots" | null;
const STEPS: { caption: string; ms: number; target: Target; tap?: boolean }[] = [
  { caption: "Each round asks one question. Exhibit A is your first clue.", ms: 3800, target: "A" },
  { caption: `You have ${ROUND_S} seconds to answer.`, ms: 3500, target: "clock" },
  { caption: `Stuck? Tap the next exhibit for another clue and ${BONUS_S} more seconds.`, ms: 4200, target: "B", tap: true },
  { caption: "A wrong answer costs a heart.", ms: 3800, target: "wrong", tap: true },
  { caption: "Pick the right answer to solve the round.", ms: 3800, target: "right", tap: true },
  { caption: `Solve all ${QUESTION_COUNT} rounds to close the case.`, ms: 4200, target: "dots" },
];

const OPTIONS = ["A painting was stolen", "A statue was smashed", "A vault was flooded", "A guard went missing"];
const RIGHT = 0;
const WRONG = 1;

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(MOTION_QUERY);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia(MOTION_QUERY).matches,
    () => false,
  );
}

/** Where the demo is: which step, and how far into it. "end" is the rules summary. */
type Pos = { step: number; t: number } | "end";

export default function Tutorial({ onDone }: { onDone: () => void }) {
  const reduced = usePrefersReducedMotion();
  const [pos, setPos] = useState<Pos>({ step: 0, t: 0 });
  const finished = pos === "end";

  useEffect(() => {
    if (finished || reduced) return;
    const id = setInterval(
      () =>
        setPos((p) => {
          if (p === "end") return p;
          const t = p.t + TICK;
          if (t < STEPS[p.step].ms) return { step: p.step, t };
          return p.step < STEPS.length - 1 ? { step: p.step + 1, t: 0 } : "end";
        }),
      TICK,
    );
    return () => clearInterval(id);
  }, [finished, reduced]);

  const step = pos === "end" ? 0 : pos.step;
  const t = pos === "end" ? 0 : pos.t;
  const go = (n: number) => setPos(n >= STEPS.length ? "end" : { step: Math.max(0, n), t: 0 });
  const restart = () => go(0);

  return (
    <div className="flex min-h-[80vh] flex-col">
      <div className="flex items-center justify-between">
        <h2 className="font-type text-2xl font-bold tracking-wide">How to play</h2>
        {!finished && (
          <button onClick={onDone} className="min-h-11 rounded-md px-3 text-muted underline underline-offset-4 hover:text-chalk">
            Skip tutorial
          </button>
        )}
      </div>

      {finished ? (
        <Summary onDone={onDone} onReplay={restart} />
      ) : (
        <>
          <Demo step={step} t={reduced ? Infinity : t} />
          <p aria-live="polite" className="font-type mt-5 min-h-[3.5rem] text-center text-lg font-bold leading-snug">
            {STEPS[step].caption}
          </p>
          <div className="mt-auto flex items-center justify-between gap-3 pt-4">
            <button
              onClick={() => go(step - 1)}
              disabled={step === 0}
              className="min-h-11 rounded-md bg-board-2 px-4 disabled:opacity-40"
            >
              Back
            </button>
            <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`} role="img">
              {STEPS.map((_, i) => (
                <span key={i} className={`h-2 w-2 rounded-full ${i === step ? "bg-string" : i < step ? "bg-manila" : "bg-muted/30"}`} />
              ))}
            </div>
            <button onClick={() => go(step + 1)} className="min-h-11 rounded-md bg-board-2 px-4">
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** The pretend game screen. Everything on it is derived from the step and the time into it. */
function Demo({ step, t }: { step: number; t: number }) {
  const s = STEPS[step];
  // Has the action of step `i` happened yet (true for every earlier step)?
  const did = (i: number, at = TAP_AT) => step > i || (step === i && t >= at);

  const bOpen = did(2);
  const wrongOut = did(3);
  const solved = did(4);
  const closed = did(5, 2800);
  const hearts = wrongOut ? START_HEARTS - 1 : START_HEARTS;
  const max = (bOpen ? REDUCED_POINTS : FULL_POINTS) - (wrongOut ? WRONG_PENALTY : 0);
  const score = solved ? max : 0;
  const filled = step < 5 ? 0 : Math.min(QUESTION_COUNT, Math.floor(t / 550) + 1);

  // The clock: counts down quickly in step 1, jumps by the bonus when B opens.
  const secs =
    step === 0 ? ROUND_S
    : step === 1 ? ROUND_S - Math.min(6, Math.floor(t / 450))
    : step === 2 ? ROUND_S - 6 + (bOpen ? BONUS_S : 0)
    : step === 3 ? ROUND_S - 6 + BONUS_S - Math.min(3, Math.floor(t / 1000))
    : ROUND_S - 9 + BONUS_S - (solved ? 1 : 0);
  const tapping = s.tap && t < TAP_AT + 350;
  // Red around the manila clue card so it shows; manila everywhere else.
  const ring = (name: Target) =>
    s.target === name ? `outline-2 outline-offset-2 ${name === "A" ? "outline-string" : "outline-manila"}` : "";
  const tapOn = (name: Target) => tapping && s.target === name && <Tap pressed={t >= TAP_AT - 150} />;

  return (
    <div
      aria-hidden
      className="relative mt-4 select-none overflow-hidden rounded-xl border border-manila-dark/30 bg-board p-3 shadow-lg"
    >
      <p className="font-type text-center text-[10px] tracking-[0.3em] text-muted">EXAMPLE CASE</p>

      {/* Top bar */}
      <div className="mt-2 flex items-center justify-between text-sm">
        <span className="flex gap-0.5">
          {Array.from({ length: START_HEARTS }, (_, i) => (
            <HeartIcon
              key={i}
              className={`h-5 w-5 transition-colors duration-300 ${i < hearts ? "fill-string text-string" : "text-muted/50"} ${
                i === hearts && step === 3 && wrongOut && t < TAP_AT + 700 ? "animate-shake" : ""
              }`}
            />
          ))}
        </span>
        <span className="font-type tabular-nums">{score.toLocaleString("en-US")} pts</span>
      </div>

      {/* Round header */}
      <div className="mt-2 flex items-start justify-between gap-3 border-b-2 border-string/60 pb-2">
        <div className={`rounded p-1 ${ring("dots")}`}>
          <p className="font-type text-[10px] font-bold tracking-[0.2em] text-string">
            ROUND {step < 5 ? 1 : Math.max(1, filled)} OF {QUESTION_COUNT}
          </p>
          <div className="mt-1 flex gap-1">
            {Array.from({ length: QUESTION_COUNT }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 w-5 rounded-full transition-colors duration-300 ${
                  i < filled ? "bg-manila" : i === 0 && step < 5 ? "bg-string" : "bg-muted/30"
                }`}
              />
            ))}
          </div>
        </div>
        <span
          className={`font-type rounded px-1 text-2xl font-bold tabular-nums transition-colors ${ring("clock")} ${
            step === 2 && bOpen && t < TAP_AT + 900 ? "text-green-400" : ""
          }`}
        >
          {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
        </span>
      </div>
      <p className="font-type mt-2 text-xl font-bold leading-tight">What happened?</p>

      {/* Exhibits */}
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs leading-snug">
        <div className={`card-paper rounded-sm p-2 ${ring("A")}`}>
          <p className="font-type text-[10px] font-bold opacity-70">EXHIBIT A</p>
          <p className="mt-0.5">A museum guard found an empty frame at dawn.</p>
        </div>
        <div className={`relative rounded-sm ${ring("B")}`}>
          {bOpen ? (
            <div className="card-paper h-full rounded-sm p-2 animate-reveal">
              <p className="font-type text-[10px] font-bold opacity-70">EXHIBIT B</p>
              <p className="mt-0.5">The alarm was switched off from inside.</p>
            </div>
          ) : (
            <div className="card-back flex h-full min-h-20 flex-col items-center justify-center rounded-sm p-2 text-center">
              <span className="font-type font-bold">EXHIBIT B</span>
              <span className="mt-0.5 text-muted">Tap for a clue</span>
            </div>
          )}
          {tapOn("B")}
          {step === 2 && bOpen && t < TAP_AT + 1600 && (
            <span className="font-type absolute -top-2 right-1 rounded-full bg-green-700 px-2 py-0.5 text-[11px] font-bold text-white">
              +{BONUS_S}s
            </span>
          )}
        </div>
      </div>

      {/* Answers */}
      <div className="mt-3 flex items-baseline justify-between">
        <span className="text-xs text-muted">Pick one</span>
        <span className="font-type text-[11px] text-muted">max {max}</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-1.5 text-sm">
        {OPTIONS.slice(0, OPTION_COUNT).map((opt, i) => {
          const out = i === WRONG && wrongOut;
          const win = i === RIGHT && solved;
          const target: Target = i === WRONG ? "wrong" : i === RIGHT ? "right" : null;
          return (
            <div
              key={opt}
              className={`relative rounded-md border px-3 py-2 transition-colors duration-300 ${
                win
                  ? "border-green-500 bg-green-900/40"
                  : out
                    ? "border-transparent bg-board-2 text-muted line-through"
                    : "border-manila-dark/40 bg-board-2"
              } ${out && step === 3 && t < TAP_AT + 500 ? "animate-shake" : ""} ${target ? ring(target) : ""}`}
            >
              {out && "✗ "}
              {opt}
              {target && tapOn(target)}
            </div>
          );
        })}
      </div>

      {/* Round solved, then case closed */}
      {((step === 4 && solved) || (step === 5 && !closed && t < 900)) && (
        <Overlay>
          <div className="stamp animate-stamp px-4 py-1 text-2xl text-green-400">SOLVED</div>
          <p className="font-type mt-3 text-xl">+{max}</p>
        </Overlay>
      )}
      {closed && (
        <Overlay>
          <div className="stamp animate-stamp px-4 py-1 text-2xl text-green-400">CASE CLOSED</div>
          <p className="mt-3 text-sm text-chalk">Then read what really happened.</p>
        </Overlay>
      )}
    </div>
  );
}

function Overlay({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex flex-col items-center justify-center bg-board/90 text-center">{children}</div>;
}

/** Where a finger would touch: a dot with a ring that pulses, then presses in. */
function Tap({ pressed }: { pressed: boolean }) {
  return (
    <span className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2">
      <span className="absolute -inset-3 animate-ping rounded-full bg-chalk/40 motion-reduce:hidden" />
      <span
        className={`relative block h-7 w-7 rounded-full border-2 border-white bg-white/60 shadow-lg transition-transform duration-150 ${
          pressed ? "scale-75" : "scale-100"
        }`}
      />
    </span>
  );
}

/** The end of the tutorial: the rules in four lines. */
function Summary({ onDone, onReplay }: { onDone: () => void; onReplay: () => void }) {
  const rows: [ReactNode, string, string][] = [
    [<RoundsIcon key="r" />, `${QUESTION_COUNT} rounds`, `What happened, who did it, how, and how they got caught. Pick from ${OPTION_COUNT} answers.`],
    [<ClockIcon key="c" />, `${ROUND_S} seconds a round`, `Opening an exhibit adds ${BONUS_S} more.`],
    [<SearchIcon key="s" />, "Stuck? Open an exhibit", `B is free, but the round drops to ${REDUCED_POINTS} points. C and D cost 1 lifeline.`],
    [<HeartIcon key="h" />, `${START_HEARTS} hearts`, "A wrong answer or running out of time costs one. Lose them all and the case goes cold."],
  ];
  return (
    <div className="flex flex-1 flex-col justify-center">
      <ul className="mt-6 flex flex-col gap-5">
        {rows.map(([icon, title, text]) => (
          <li key={title} className="flex gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-board-2 text-manila">{icon}</span>
            <span>
              <span className="font-type block text-lg font-bold">{title}</span>
              <span className="block leading-relaxed text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <button onClick={onDone} className="font-type mt-10 rounded-md bg-string py-4 text-lg font-bold tracking-wider">
        Start playing
      </button>
      <button onClick={onReplay} className="mt-2 min-h-11 text-muted">
        Watch again
      </button>
    </div>
  );
}
