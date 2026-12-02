import { NextResponse } from "next/server";
import { isSnapshotRuntime, snapshotMeta } from "@/lib/db/client";

/**
 * Capture runs on the owner's PC and reaches the site as a published snapshot.
 * A snapshot deployment has no writable corpus — its SQLite file is rebuilt
 * from `snapshot/` on every deploy and copied to a temporary directory at cold
 * start — so a worker running here would scrape stores and then throw the rows
 * away on the next cold start.
 *
 * Every worker endpoint therefore answers with an explicit skip rather than
 * pretending to have captured anything. `ok: true` keeps schedulers from
 * retrying a run that was never meant to happen; `skipped: true` says plainly
 * that no work was done.
 */
export function snapshotSkip(): NextResponse | null {
  if (!isSnapshotRuntime) return null;
  return NextResponse.json({
    ok: true,
    skipped: true,
    mode: "snapshot",
    publishedAt: snapshotMeta?.generatedAt ?? null,
    reason: "Capture runs on the owner's PC. This deployment serves a published snapshot.",
  });
}