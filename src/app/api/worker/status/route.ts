import { NextResponse } from "next/server";
import { getEventCounts, getRecentListings } from "@/lib/db/queries";
import { isSnapshotRuntime, snapshotMeta } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  try {
    const [counts, recent] = await Promise.all([getEventCounts(dayAgo), getRecentListings(1)]);
    const map = Object.fromEntries(counts.map((c) => [c.type, c.n]));
    // On a published snapshot nothing is captured here: the worker runs on the
    // owner's PC. Say so, and report the snapshot's own last store check rather
    // than implying a scanner is running behind this deployment.
    const snapshot = isSnapshotRuntime;
    return NextResponse.json({
      is_running: !snapshot,
      mode: snapshot ? "snapshot" : "live",
      publishedAt: snapshot ? (snapshotMeta?.generatedAt ?? null) : null,
      capture: snapshot ? "owner-pc" : "this-deployment",
      merchant_queues: snapshot
        ? { amazon: "not-run-here", flipkart: "not-run-here" }
        : { amazon: "ready", flipkart: "ready" },
      stats: {
        analyses_24h: map["analyze"] ?? 0,
        alerts_24h: map["alert"] ?? 0,
        last_scan_at: snapshot
          ? (snapshotMeta?.newestCheckAt ?? null)
          : (recent[0]?.lastCheckedAt ?? null),
      },
      ts: Date.now(),
    });
  } catch (err) {
    return NextResponse.json({ is_running: false, error: (err as Error).message }, { status: 500 });
  }
}
