// Return point for Google sign-in / account linking.
import { NextResponse } from "next/server";
import { supabaseForRequest } from "@/lib/server/session";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const home = new URL("/", url.origin);
  const error = url.searchParams.get("error_code") ?? url.searchParams.get("error");
  if (error) {
    home.searchParams.set("auth_error", error);
    return NextResponse.redirect(home);
  }
  const code = url.searchParams.get("code");
  if (code) {
    const { error: exchangeError } = await (await supabaseForRequest()).auth.exchangeCodeForSession(code);
    home.searchParams.set(exchangeError ? "auth_error" : "auth", exchangeError ? "exchange_failed" : "done");
  }
  return NextResponse.redirect(home);
}
