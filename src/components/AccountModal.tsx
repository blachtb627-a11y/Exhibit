"use client";

import { useState } from "react";
import { api, type Account } from "./api";
import { googleEnabled, supabase } from "./supabase";

type Step =
  | { kind: "menu" }
  | { kind: "email"; mode: "create" | "signin" }
  | { kind: "code"; mode: "create" | "signin"; email: string };

/**
 * Create an account (keeps everything played so far: the anonymous user
 * becomes permanent) or sign in to an existing one (this device's plays are
 * moved into it). Email uses a 6-digit code so players never leave the game.
 */
export default function AccountModal(props: {
  account: Account;
  reason?: string;
  initialError?: string | null;
  /** Open straight on the create-account or sign-in form instead of the menu. */
  start?: "create" | "signin";
  onClose: () => void;
  onChanged: () => void;
}) {
  const { account } = props;
  const [step, setStep] = useState<Step>(props.start ? { kind: "email", mode: props.start } : { kind: "menu" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(props.initialError ?? null);
  const [note, setNote] = useState<string | null>(null);
  const sb = supabase()!;

  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendSignInCode(addr: string) {
    await api("/api/auth/prepare-merge", {});
    const { error } = await sb.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: false } });
    if (error) {
      if (error.code === "otp_disabled" || error.code === "user_not_found" || error.status === 422)
        throw new Error("No account uses that email. Create one instead.");
      throw error;
    }
    setStep({ kind: "code", mode: "signin", email: addr });
  }

  const submitEmail = (mode: "create" | "signin") =>
    work(async () => {
      const addr = email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(addr)) throw new Error("Enter a valid email address.");
      if (mode === "signin") return sendSignInCode(addr);
      // Turns this anonymous user into a permanent one: same id, nothing to move.
      const { data, error } = await sb.auth.updateUser({ email: addr });
      if (!error && data.user?.email === addr && !data.user.new_email) {
        // Project doesn't require email confirmation: the account is already permanent.
        props.onChanged();
        props.onClose();
        return;
      }
      if (error) {
        if (error.code === "email_exists" || /already/i.test(error.message)) {
          setNote("You already have an account with that email. We sent you a sign-in code instead.");
          return sendSignInCode(addr);
        }
        throw error;
      }
      setStep({ kind: "code", mode: "create", email: addr });
    });

  const submitCode = (s: Extract<Step, { kind: "code" }>) =>
    work(async () => {
      const token = code.replace(/\D/g, "");
      const { error } = await sb.auth.verifyOtp({
        email: s.email,
        token,
        type: s.mode === "create" ? "email_change" : "email",
      });
      if (error) throw new Error("That code didn't work. Check it, or ask for a new one.");
      if (s.mode === "signin") await api("/api/auth/merge", {});
      props.onChanged();
      props.onClose();
    });

  const google = (mode: "create" | "signin") =>
    work(async () => {
      const redirectTo = `${location.origin}/auth/callback`;
      if (mode === "create") {
        const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo } });
        if (error) throw error;
      } else {
        await api("/api/auth/prepare-merge", {});
        const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
        if (error) throw error;
      }
    });

  const signOut = () =>
    work(async () => {
      await sb.auth.signOut();
      props.onChanged();
      props.onClose();
    });

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={props.onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Account"
        className="w-full max-w-md rounded-lg bg-board p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {!account.anonymous ? (
          <>
            <p className="font-type text-xl font-bold">Your account</p>
            <p className="mt-2">
              Signed in as <span className="font-semibold">{account.email ?? "your Google account"}</span>. Your streak,
              stats and lifelines are saved and follow you to any device.
            </p>
            <button disabled={busy} onClick={signOut} className="mt-4 w-full rounded bg-board-2 py-3">
              Sign out
            </button>
          </>
        ) : step.kind === "menu" ? (
          <>
            <p className="font-type text-xl font-bold">Save your progress</p>
            <p className="mt-2 text-muted">
              {props.reason ??
                "Create a free account to keep your streak, stats and lifelines, and play on any device."}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button onClick={() => setStep({ kind: "email", mode: "create" })} className="rounded bg-string py-3 font-semibold">
                Create account with email
              </button>
              {googleEnabled && <GoogleButton busy={busy} onClick={() => google("create")} label="Continue with Google" />}
              <p className="mt-3 text-center text-sm text-muted">Already have an account?</p>
              <button onClick={() => setStep({ kind: "email", mode: "signin" })} className="rounded bg-board-2 py-3">
                Sign in with email
              </button>
              {googleEnabled && <GoogleButton busy={busy} onClick={() => google("signin")} label="Sign in with Google" />}
            </div>
          </>
        ) : step.kind === "email" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitEmail(step.mode);
            }}
          >
            <p className="font-type text-xl font-bold">{step.mode === "create" ? "Create account" : "Sign in"}</p>
            <p className="mt-2 text-muted">We&apos;ll email you a 6-digit code. No password needed.</p>
            <label className="mt-4 block text-sm" htmlFor="account-email">
              Email
            </label>
            <input
              id="account-email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded border border-manila-dark/40 bg-board-2 px-3 py-3"
            />
            <button disabled={busy} className="mt-4 w-full rounded bg-string py-3 font-semibold disabled:opacity-60">
              {busy ? "Sending…" : "Send code"}
            </button>
            {googleEnabled && (
              <>
                <div className="my-4 flex items-center gap-3 text-xs text-muted">
                  <span className="h-px flex-1 bg-muted/30" />
                  OR
                  <span className="h-px flex-1 bg-muted/30" />
                </div>
                <GoogleButton
                  busy={busy}
                  onClick={() => google(step.mode)}
                  label={step.mode === "create" ? "Continue with Google" : "Sign in with Google"}
                />
              </>
            )}
            <button type="button" onClick={() => setStep({ kind: "menu" })} className="mt-2 w-full py-2 text-muted">
              Back
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCode(step);
            }}
          >
            <p className="font-type text-xl font-bold">Check your email</p>
            {note && <p className="mt-2 text-sm">{note}</p>}
            <p className="mt-2 text-muted">Enter the 6-digit code we sent to {step.email}.</p>
            <label className="mt-4 block text-sm" htmlFor="account-code">
              Code
            </label>
            <input
              id="account-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="font-type mt-1 w-full rounded border border-manila-dark/40 bg-board-2 px-3 py-3 text-center text-2xl tracking-[0.4em]"
            />
            <button disabled={busy} className="mt-4 w-full rounded bg-string py-3 font-semibold disabled:opacity-60">
              {busy ? "Checking…" : step.mode === "create" ? "Create account" : "Sign in"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCode("");
                submitEmail(step.mode);
              }}
              className="mt-2 w-full py-2 text-muted"
            >
              Send a new code
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-string">
            {error}
          </p>
        )}
        <button onClick={props.onClose} className="mt-3 w-full py-2 text-muted">
          Close
        </button>
      </div>
    </div>
  );
}

/** Google's sign-in button: white, with the four-colour G, as Google's branding asks. */
function GoogleButton({ busy, onClick, label }: { busy: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="flex w-full items-center justify-center gap-3 rounded border border-[#dadce0] bg-white py-3 font-semibold text-[#1f1f1f] disabled:opacity-60"
    >
      <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      {label}
    </button>
  );
}
