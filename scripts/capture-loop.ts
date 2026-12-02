/**
 * Full-speed local capture.
 *
 *   npx tsx scripts/capture-loop.ts                    # until Ctrl+C
 *   npx tsx scripts/capture-loop.ts --minutes 60       # one hour, then stop
 *   npx tsx scripts/capture-loop.ts --rounds 3         # three rounds, then stop
 *   npx tsx scripts/capture-loop.ts --refresh 12 --discover 10
 *   npx tsx scripts/capture-loop.ts --scale 0.6        # tighter store spacing
 *   npx tsx scripts/capture-loop.ts --no-discover      # refresh only
 *
 * Why this exists: the hosted refresh route has a 50-second ceiling and a
 * monthly row-read quota. Neither applies here. This runs on the owner's PC
 * against the local SQLite file, so capture is bounded only by how politely we
 * can ask the stores.
 *
 * Two lanes, one per merchant, run at the same time. Each lane is still strictly
 * sequential and still waits `workerConfig.spacing` between its own requests, so
 * the rate any single store sees is unchanged — we simply stop making Amazon wait
 * for Flipkart. That is the whole speed-up; there is no hidden burst.
 *
 * Discovery uses endpoints measured to work, not the search pages:
 *   • Amazon search (`/s?k=`) answers HTTP 200 with an Akamai `bm-verify`
 *     interstitial and no products. Bestseller and new-release pages answer
 *     normally, 30 ASINs each.
 *   • Flipkart's own page API returns an empty client-side slot shell for
 *     `/search` and for every browse category except `/mobiles`, and ignores
 *     `?page=`. A Flipkart product page, however, links ~14 sibling products. So
 *     the lane seeds from `/mobiles` and harvests siblings from a page it
 *     re-reads, which grows the frontier without a search endpoint.
 *
 * Every price written comes from a store page this process actually read. A
 * failed read writes no observation and backs the listing off.
 */
import "./env";
import { client, ensureSchema, isSnapshotRuntime } from "../src/lib/db/client";
import { getDueListings, updateListingState } from "../src/lib/db/queries";
import { analyzeUrl } from "../src/lib/engine/analyze";
import { duplicateParkPatch } from "../src/lib/engine/duplicates";
import { retryDelayMs } from "../src/lib/engine/freshness";
import { workerConfig } from "../src/lib/config";
import { fetchPage, closePlaywright } from "../src/lib/merchants/http";
import { discoverFromJson, fetchFlipkartJson } from "../src/lib/merchants/flipkartApi";
import { probeQualifyingDeals, promoteLiveDeals, verifyLiveDeals } from "../src/lib/live";

type Merchant = "amazon" | "flipkart";
const MERCHANTS: Merchant[] = ["amazon", "flipkart"];

/** Hold a claimed row long enough for this lane to finish with it. */
const CLAIM_MS = 2 * 60 * 1000;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/**
 * Amazon feeds measured to return 30 ASINs each. `/watch`, `/appliances` and
 * `movers-and-shakers` answer 200 with different markup and zero ASINs, so they
 * are deliberately not here.
 */
const AMAZON_FEEDS = [
  "/gp/bestsellers/electronics/",
  "/gp/bestsellers/computers/",
  "/gp/bestsellers/kitchen/",
  "/gp/bestsellers/hpc/",
  "/gp/bestsellers/toys/",
  "/gp/bestsellers/shoes/",
  "/gp/bestsellers/sports/",
  "/gp/bestsellers/beauty/",
  "/gp/new-releases/electronics/",
  "/gp/new-releases/computers/",
];

/** The only Flipkart browse URI our page API populates. Seeds the frontier. */
const FLIPKART_SEED = "/mobiles";

interface Options {
  minutes: number;
  rounds: number;
  refresh: number;
  discover: number;
  scale: number;
  doRefresh: boolean;
  doDiscover: boolean;
  allowRemote: boolean;
}

function options(): Options {
  const argv = process.argv.slice(2);
  const num = (flag: string, fallback: number) => {
    const i = argv.indexOf(flag);
    if (i === -1) return fallback;
    const v = Number(argv[i + 1]);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  return {
    minutes: num("--minutes", 0),
    rounds: num("--rounds", 0),
    refresh: Math.max(1, num("--refresh", 8)),
    discover: Math.max(1, num("--discover", 8)),
    scale: Math.max(0.1, num("--scale", 1)),
    doRefresh: !argv.includes("--no-refresh"),
    doDiscover: !argv.includes("--no-discover"),
    allowRemote: argv.includes("--allow-remote"),
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const idKey = (merchant: string, id: string) => `${merchant}:${id.toLowerCase()}`;

function spacing(merchant: Merchant, scale: number): number {
  const [min, max] = workerConfig.spacing[merchant] ?? [5000, 8000];
  return Math.round((min + Math.random() * (max - min)) * scale);
}

const stats = {
  rounds: 0,
  refreshed: 0,
  refreshOk: 0,
  refreshFail: 0,
  feedsRead: 0,
  feedEmpty: 0,
  candidates: 0,
  alreadyKnown: 0,
  attempted: 0,
  discoverOk: 0,
  discoverFail: 0,
  liveSweeps: 0,
  errors: [] as string[],
};

function noteError(where: string, err: unknown) {
  const message = `${where}: ${(err as Error)?.message ?? String(err)}`;
  stats.errors.push(message);
  if (stats.errors.length > 40) stats.errors.shift();
  console.error("  !", message);
}

interface Counts {
  products: number;
  listings: number;
  observations: number;
  live: number;
}

async function counts(): Promise<Counts> {
  const r = await client.execute(
    `SELECT (SELECT COUNT(*) FROM products) AS products,
            (SELECT COUNT(*) FROM listings) AS listings,
            (SELECT COUNT(*) FROM observations) AS observations,
            (SELECT COUNT(*) FROM live_deals WHERE status = 'ACTIVE') AS live`,
  );
  const row = r.rows[0] as unknown as Record<string, unknown>;
  return {
    products: Number(row.products),
    listings: Number(row.listings),
    observations: Number(row.observations),
    live: Number(row.live),
  };
}

async function knownIds(): Promise<Set<string>> {
  const r = await client.execute("SELECT merchant, merchant_product_id FROM listings");
  const set = new Set<string>();
  for (const row of r.rows) {
    const o = row as unknown as Record<string, unknown>;
    set.add(idKey(String(o.merchant), String(o.merchant_product_id)));
  }
  return set;
}

async function backoff(listing: { id: string; failureCount: number | null }, message: string) {
  const failures = (listing.failureCount ?? 0) + 1;
  await updateListingState(listing.id, {
    nextCheckAt: Date.now() + retryDelayMs(message, failures),
    failureCount: failures,
    lastError: message.slice(0, 500),
  }).catch(() => {});
}

/** Re-read due listings for one merchant. Sequential, spaced, no time ceiling. */
async function refreshRound(merchant: Merchant, limit: number, scale: number): Promise<number> {
  const due = await getDueListings(limit, merchant);
  for (const listing of due) {
    await updateListingState(listing.id, { nextCheckAt: Date.now() + CLAIM_MS }).catch(() => {});
    stats.refreshed++;
    try {
      const res = await analyzeUrl(listing.url);
      if (res.ok) {
        stats.refreshOk++;
        const park = duplicateParkPatch(listing.id, res.listing?.id);
        if (park) await updateListingState(listing.id, park).catch(() => {});
      } else {
        stats.refreshFail++;
        await backoff(listing, res.status);
      }
    } catch (err) {
      stats.refreshFail++;
      await backoff(listing, `ERROR: ${(err as Error).message}`);
      noteError(`refresh ${merchant}`, err);
    }
    await sleep(spacing(merchant, scale));
  }
  return due.length;
}

/** ASINs from one Amazon bestseller / new-release feed. */
async function amazonFeed(path: string): Promise<string[]> {
  stats.feedsRead++;
  try {
    const res = await fetch(`https://www.amazon.in${path}`, {
      headers: { "User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9" },
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) {
      stats.feedEmpty++;
      console.log(`  amazon feed ${path} → HTTP ${res.status}`);
      return [];
    }
    const html = await res.text();
    // An interstitial is a 200 with no products; say so rather than look empty.
    if (/bm-verify|triggerInterstitialChallenge|validatecaptcha/i.test(html)) {
      stats.feedEmpty++;
      console.log(`  amazon feed ${path} → bot challenge, no products`);
      return [];
    }
    const asins = [...new Set((html.match(/\/dp\/[A-Z0-9]{10}/g) ?? []).map((s) => s.slice(4)))];
    if (!asins.length) {
      stats.feedEmpty++;
      console.log(`  amazon feed ${path} → 200 but no ASINs`);
    }
    return asins;
  } catch (err) {
    stats.feedEmpty++;
    noteError(`amazon feed ${path}`, err);
    return [];
  }
}

/**
 * Flipkart frontier: the `/mobiles` seed plus siblings harvested from a product
 * page we re-read. Rotates the harvest source so the frontier keeps moving.
 */
async function flipkartFeed(round: number): Promise<{ pid: string; url: string }[]> {
  stats.feedsRead++;
  const out = new Map<string, string>();
  try {
    const json = await fetchFlipkartJson(FLIPKART_SEED);
    for (const p of json ? discoverFromJson(json) : []) out.set(p.pid, p.url);
  } catch (err) {
    noteError("flipkart seed", err);
  }

  try {
    const row = await client.execute({
      sql: `SELECT url FROM listings
            WHERE merchant = 'flipkart' AND price IS NOT NULL AND url LIKE '%/p/itm%'
            ORDER BY last_checked_at DESC LIMIT 1 OFFSET ?`,
      args: [(round * 7) % 400],
    });
    const source = row.rows[0] ? String((row.rows[0] as unknown as Record<string, unknown>).url) : null;
    if (source) {
      const page = await fetchPage(source);
      if (page) {
        for (const m of page.content.matchAll(/[?&]pid=([A-Z0-9]{10,})/g)) {
          const pid = m[1];
          if (!out.has(pid)) out.set(pid, `https://www.flipkart.com/x/p/itm?pid=${pid}`);
        }
      } else {
        stats.feedEmpty++;
        console.log("  flipkart harvest page could not be read");
      }
    }
  } catch (err) {
    noteError("flipkart harvest", err);
  }

  if (!out.size) stats.feedEmpty++;
  return [...out.entries()].map(([pid, url]) => ({ pid, url }));
}

/** Read products we do not already track. */
async function discoverRound(
  merchant: Merchant,
  limit: number,
  scale: number,
  round: number,
): Promise<number> {
  const known = await knownIds();
  const candidates: { id: string; url: string }[] =
    merchant === "amazon"
      ? (await amazonFeed(AMAZON_FEEDS[(round - 1) % AMAZON_FEEDS.length])).map((asin) => ({
          id: asin,
          url: `https://www.amazon.in/dp/${asin}`,
        }))
      : (await flipkartFeed(round)).map((p) => ({ id: p.pid, url: p.url }));

  stats.candidates += candidates.length;
  const fresh: { id: string; url: string }[] = [];
  const claimed = new Set<string>();
  for (const c of candidates) {
    const key = idKey(merchant, c.id);
    if (known.has(key) || claimed.has(key)) {
      stats.alreadyKnown++;
      continue;
    }
    claimed.add(key);
    fresh.push(c);
  }

  let added = 0;
  for (const c of fresh.slice(0, limit)) {
    stats.attempted++;
    try {
      const res = await analyzeUrl(c.url);
      if (res.ok) {
        stats.discoverOk++;
        added++;
        console.log(`  + ${merchant} ${res.product?.title?.slice(0, 70) ?? c.id}`);
      } else {
        stats.discoverFail++;
        console.log(`  · ${merchant} ${c.id} → ${res.status}`);
      }
    } catch (err) {
      stats.discoverFail++;
      noteError(`discover ${merchant}`, err);
    }
    await sleep(spacing(merchant, scale));
  }
  if (!fresh.length && candidates.length) {
    console.log(`  ${merchant}: all ${candidates.length} candidates already tracked`);
  }
  return added;
}

async function lane(merchant: Merchant, opts: Options, round: number): Promise<void> {
  if (opts.doRefresh) {
    try {
      await refreshRound(merchant, opts.refresh, opts.scale);
    } catch (err) {
      noteError(`lane ${merchant} refresh`, err);
    }
  }
  if (opts.doDiscover) {
    try {
      await discoverRound(merchant, opts.discover, opts.scale, round);
    } catch (err) {
      noteError(`lane ${merchant} discover`, err);
    }
  }
}

/** Keep the live feed populated from what the lanes just read. */
async function liveSweep(): Promise<void> {
  stats.liveSweeps++;
  try {
    await verifyLiveDeals(4);
    await promoteLiveDeals(3);
    await probeQualifyingDeals(2);
  } catch (err) {
    noteError("live sweep", err);
  }
}

function rate(n: number, hours: number): string {
  return hours > 0.0001 ? `${Math.round(n / hours)}/h` : "—";
}

(async () => {
  const opts = options();
  const url = process.env.TURSO_DATABASE_URL ?? "";
  const isFile = url.startsWith("file:");

  if (isSnapshotRuntime) {
    console.error("This deployment serves a published snapshot. Capture runs against the working database, not the snapshot.");
    process.exit(1);
  }
  if (!isFile && !opts.allowRemote) {
    console.error(
      "TURSO_DATABASE_URL is not a local file. Capture at full speed would spend the hosted row-read quota.\n" +
        "Point .env.local at the local SQLite file, or pass --allow-remote if you really mean to write to the hosted database.",
    );
    process.exit(1);
  }

  await ensureSchema();
  const start = await counts();
  const t0 = Date.now();
  const deadline = opts.minutes > 0 ? t0 + opts.minutes * 60_000 : Number.POSITIVE_INFINITY;

  console.log(`capture-loop → ${isFile ? url : "remote database (--allow-remote)"}`);
  console.log(
    `start: ${start.products} products · ${start.listings} listings · ${start.observations} observations · ${start.live} live deals`,
  );
  console.log(
    `lanes: ${MERCHANTS.join(" + ")} · refresh ${opts.doRefresh ? opts.refresh : 0}/lane · discover ${
      opts.doDiscover ? opts.discover : 0
    }/lane · spacing ×${opts.scale}`,
  );
  console.log(
    opts.minutes > 0
      ? `stopping after ${opts.minutes} min`
      : opts.rounds > 0
        ? `stopping after ${opts.rounds} rounds`
        : "running until Ctrl+C",
  );
  console.log("");

  let stop = false;
  const onSignal = () => {
    if (stop) {
      console.log("\nsecond interrupt — exiting now");
      process.exit(130);
    }
    stop = true;
    console.log("\nstopping after the round in flight…");
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  let round = 0;
  while (!stop && Date.now() < deadline && (opts.rounds === 0 || round < opts.rounds)) {
    round++;
    stats.rounds = round;
    const roundStart = Date.now();
    console.log(`round ${round}`);

    await Promise.all(MERCHANTS.map((m) => lane(m, opts, round)));
    await liveSweep();

    const now = await counts();
    const hours = (Date.now() - t0) / 3_600_000;
    const secs = Math.round((Date.now() - roundStart) / 1000);
    console.log(
      `  ${secs}s · refresh ${stats.refreshOk}/${stats.refreshed} ok · new products ${stats.discoverOk}/${stats.attempted} ok` +
        ` · catalogue ${now.products} (+${now.products - start.products}) · listings ${now.listings} (+${now.listings - start.listings})` +
        ` · points ${now.observations} (+${now.observations - start.observations}) · live ${now.live}`,
    );
    console.log(
      `  rates: ${rate(now.observations - start.observations, hours)} points · ${rate(
        now.products - start.products,
        hours,
      )} products · ${rate(stats.refreshed + stats.attempted, hours)} store reads`,
    );
    console.log("");
  }

  await closePlaywright().catch(() => {});
  const end = await counts();
  const hours = (Date.now() - t0) / 3_600_000;
  const mins = ((Date.now() - t0) / 60_000).toFixed(1);

  console.log("=== capture summary ===");
  console.log(`ran ${mins} min · ${stats.rounds} rounds · ${hours.toFixed(3)} h`);
  console.log(`products      ${start.products} → ${end.products}  (+${end.products - start.products}, ${rate(end.products - start.products, hours)})`);
  console.log(`listings      ${start.listings} → ${end.listings}  (+${end.listings - start.listings}, ${rate(end.listings - start.listings, hours)})`);
  console.log(`observations  ${start.observations} → ${end.observations}  (+${end.observations - start.observations}, ${rate(end.observations - start.observations, hours)})`);
  console.log(`live deals    ${start.live} → ${end.live}`);
  console.log(`store reads   ${stats.refreshed + stats.attempted}  (${rate(stats.refreshed + stats.attempted, hours)})`);
  console.log(`refresh ok    ${stats.refreshOk}/${stats.refreshed} · failed ${stats.refreshFail}`);
  console.log(
    `discovery     ${stats.feedsRead} feeds (${stats.feedEmpty} empty) · ${stats.candidates} candidates · ${stats.alreadyKnown} already tracked · ${stats.discoverOk}/${stats.attempted} read ok`,
  );
  console.log(`live sweeps   ${stats.liveSweeps}`);
  if (stats.errors.length) {
    console.log(`errors (${stats.errors.length}, last ${Math.min(10, stats.errors.length)}):`);
    for (const e of stats.errors.slice(-10)) console.log("  -", e);
  } else {
    console.log("errors        none");
  }
  process.exit(0);
})();