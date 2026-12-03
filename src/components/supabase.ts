"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let client: SupabaseClient | null = null;

/** Null when Supabase isn't configured (local play without accounts). */
export function supabase(): SupabaseClient | null {
  if (!url || !key) return null;
  return (client ??= createBrowserClient(url, key));
}

export const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";

let pending: Promise<void> | null = null;

/**
 * Every player has a Supabase user from the first visit: an anonymous one
 * until they create an account. This runs in the browser so Supabase's
 * per-IP limit on anonymous sign-ins applies per player, not to our server.
 */
export function ensureSession(): Promise<void> {
  const sb = supabase();
  if (!sb) return Promise.resolve();
  return (pending ??= (async () => {
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      const { error } = await sb.auth.signInAnonymously();
      // Don't block the game: if the server needs a session it answers
      // "no_session" and the page shows a clear error instead of hanging.
      if (error) console.warn("Anonymous sign-in failed:", error.message);
    }
  })().finally(() => {
    pending = null;
  }));
}
