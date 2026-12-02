import type { Verdict } from "@/lib/types";

/**
 * One verdict vocabulary for the whole Smart Setups surface.
 *
 * The item card, the alternatives panel and the bundle modal each used to
 * carry their own copy of these two maps, and two of the copies reached for
 * raw `sky-*` and `red-300` — off-palette, and red-300 fails contrast on the
 * dark shelf. The classes live in globals.css (appended `setup-verdict-*`
 * block) so every pair is measured once, in both themes.
 */
export const VERDICT_STYLE: Record<Verdict, string> = {
  BUY: "setup-verdict-buy",
  FAIR: "setup-verdict-fair",
  WAIT: "setup-verdict-wait",
  AVOID: "setup-verdict-avoid",
  INSUFFICIENT: "setup-verdict-insufficient",
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  BUY: "Buy",
  FAIR: "Fair",
  WAIT: "Wait",
  AVOID: "Avoid",
  INSUFFICIENT: "Learning",
};

/**
 * A stable, dated record — never a relative countdown. "checked 3 days ago"
 * silently rots and tells the reader nothing about which price they are
 * looking at; every price on this site has to carry its date.
 */
export function recordDate(ts: number | null | undefined): string {
  if (!ts) return "no record date";
  return new Date(ts).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}