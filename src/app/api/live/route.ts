import { NextResponse } from "next/server";
import {
  getLiveDeals,
  isPublishedSnapshot,
  probeQualifyingDeals,
  promoteLiveDeals,
  verifyLiveDeals,
} from "@/lib/live";
import { snapshotMeta } from "@/lib/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The live feed. Cached for 20 seconds at the edge, then re-read.
 *
 * GitHub can throttle a five-minute schedule to hourly, which would leave the
 * feed empty between runs — so a read also does a small verification sweep
 * (at most once every four minutes per instance). The feed repairs itself when
 * someone is actually looking, instead of depending on perfect cron timing.
 *
 * On a published-snapshot deployment there is nothing to repair: capture runs
 * on the owner's PC. The sweep is skipped entirely and the response carries the
 * publish time so the UI can label the feed by its real age.
 */
let lastSweep = 0;
let lastProbe = 0;

export async function GET() {
  try {
    const snapshot = isPublishedSnapshot();
    const now = Date.now();
    if (!snapshot && now - lastSweep > 4 * 60 * 1000) {
      lastSweep = now;
      await verifyLiveDeals(2).catch(() => {});
    }
    let deals = await getLiveDeals(30);
    if (!snapshot && !deals.length) {
      // Nothing live: look for one honest drop so the feed is not empty just
      // because the scheduler was throttled.
      await promoteLiveDeals(1).catch(() => {});
      deals = await getLiveDeals(30);
    }
    // Promotion only reuses a check the refresh worker just made, so with the
    // schedulers suppressed it finds nothing. Re-read up to two pages that
    // already qualify on history, stock and price, then publish only those
    // that still qualify after the read. Throttled per instance, and only
    // while the feed is thin, so a refresh loop cannot turn this into a scraper.
    if (!snapshot && deals.length < 3 && Date.now() - lastProbe > 4 * 60 * 1000) {
      lastProbe = Date.now();
      await probeQualifyingDeals(2).catch(() => {});
      deals = await getLiveDeals(30);
    }
    return NextResponse.json(
      {
        ok: true,
        count: deals.length,
        generatedAt: Date.now(),
        snapshot,
        publishedAt: snapshot ? (snapshotMeta?.generatedAt ?? null) : null,
        deals,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40",
        },
      },
    );
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
