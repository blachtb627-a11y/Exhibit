// Proves "this browser was anonymous player X" across a sign-in, so the
// server can move X's plays into the account without trusting the client.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const MERGE_COOKIE = "exhibit_merge";
export const MERGE_MAX_AGE = 60 * 30;

function secret(): string {
  const s = process.env.EXHIBIT_SECRET;
  if (!s || s.length < 32) throw new Error("EXHIBIT_SECRET must be set (32+ characters) to use accounts");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeMergeToken(playerId: string, now = Date.now()): string {
  const payload = `${playerId}.${now}`;
  return `${payload}.${sign(payload)}`;
}

/** Returns the anonymous player id if the token is genuine and fresh. */
export function readMergeToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, issued, mac] = parts;
  const expected = Buffer.from(sign(`${id}.${issued}`));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (now - Number(issued) > MERGE_MAX_AGE * 1000) return null;
  return id;
}
