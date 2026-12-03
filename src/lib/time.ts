// The game day switches at midnight US Eastern for everyone.

export const GAME_TZ = "America/New_York";

export function gameDate(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GAME_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Milliseconds until the next US Eastern midnight. */
export function msUntilNextCase(now: Date = new Date()): number {
  const today = gameDate(now);
  // Step forward in 1-minute increments from a close estimate is overkill;
  // binary search the first instant whose game date differs.
  let lo = now.getTime();
  let hi = lo + 26 * 3600_000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (gameDate(new Date(mid)) === today) lo = mid;
    else hi = mid;
  }
  return hi - now.getTime();
}
