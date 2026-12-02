/**
 * Publish from the PC — step 1 of 2.
 *
 *   npx tsx scripts/publish-snapshot.ts [--db data/dealsense-local.db] [--freeze]
 *
 * `--freeze` snapshots the working file first, so a publish is consistent even
 * while `capture-loop` is still writing to it.
 *
 * Reads the working SQLite database on this machine and writes a compact,
 * deterministic read-model into `snapshot/`. That directory is what gets
 * committed; `scripts/build-snapshot-db.ts` turns it back into a real SQLite
 * file at build time, so the deployed site never queries Turso.
 *
 * Nothing here touches the network. Provider names are never written: every
 * `imported:*` source collapses to `imported`, which the engine treats
 * identically (see isImportedSource / importedProvider in engine/history.ts).
 *
 * Output is byte-stable for unchanged data — rows are sorted and keys are
 * emitted in a fixed order — so a publish only rewrites the files that moved.
 */
import { createClient } from "@libsql/client";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const dbArg = args.includes("--db") ? args[args.indexOf("--db") + 1] : null;
const OUT = path.resolve("snapshot");

/** Same resolution the app uses for local development. */
function workingDbUrl(): string {
  if (dbArg) return dbArg.startsWith("file:") ? dbArg : `file:${dbArg}`;
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*TURSO_DATABASE_URL\s*=\s*(.*?)\s*$/);
      if (m) {
        const v = m[1].replace(/^["']|["']$/g, "");
        if (v.startsWith("file:")) return v;
      }
    }
  }
  return "file:./data/dealsense-local.db";
}

const url = workingDbUrl();
if (!url.startsWith("file:")) {
  console.error(`publish-snapshot only reads a local file database, got a remote URL. Aborting.`);
  process.exit(1);
}
let client = createClient({ url });

const rows = async (sql: string) => (await client.execute(sql)).rows as Record<string, unknown>[];
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const int = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v)));

/**
 * Worker diagnostics are internal. Some failure messages name the upstream
 * price source, and the published payload must never name or hint at it. Any
 * message that mentions a provider is replaced with a neutral one; everything
 * else passes through unchanged.
 */
const PROVIDER_NAMES =
  /pricehistory|price-history\.ai|keepa|camelcamel|scraperapi|scrapingbee|zenrows|scrapingant|jina\.ai/i;
const neutralError = (v: unknown): string | null => {
  const s = str(v);
  if (s === null) return null;
  return PROVIDER_NAMES.test(s) ? "No matching record for this product id." : s;
};

/** Trailing nulls carry no information; drop them so the file stays small. */
function trim(point: unknown[]): unknown[] {
  const out = [...point];
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

function writeJson(rel: string, value: unknown) {
  const file = path.join(OUT, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  const text = JSON.stringify(value);
  const before = previous.get(rel) ?? null;
  if (before === text) return { rel, bytes: text.length, changed: false };
  writeFileSync(file, text);
  return { rel, bytes: text.length, changed: true };
}

/** Snapshot of the previous publish, so "changed" means changed vs git, not vs empty. */
const previous = new Map<string, string>();
function readPrevious(dir: string) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) readPrevious(full);
    else previous.set(path.relative(OUT, full).replace(/\\/g, "/"), readFileSync(full, "utf8"));
  }
}
readPrevious(OUT);

(async () => {
  const started = Date.now();
  let dbPath = url.replace(/^file:/, "");

  /**
   * Capture writes while we export. Reading the live file query-by-query would
   * let a product land between two reads and leave its points orphaned, so
   * `--freeze` takes one consistent copy first and exports from that.
   */
  if (args.includes("--freeze")) {
    const frozen = path.resolve("data/publish-source.db");
    if (existsSync(frozen)) rmSync(frozen, { force: true });
    await client.execute(`VACUUM INTO '${frozen.replace(/'/g, "''")}'`);
    client.close();
    client = createClient({ url: `file:${frozen}` });
    dbPath = frozen;
    console.log("froze a consistent copy (capture may keep writing)");
  }

  console.log(`reading ${dbPath}`);

  const products = (await rows("SELECT * FROM products ORDER BY slug")).map((p) => ({
    id: str(p.id),
    slug: str(p.slug),
    title: str(p.title),
    brand: str(p.brand),
    category: str(p.category),
    image_url: str(p.image_url),
    images: str(p.images),
    specs: str(p.specs),
    identity_key: str(p.identity_key),
    created_at: int(p.created_at),
    updated_at: int(p.updated_at),
  }));

  const listings = (await rows("SELECT * FROM listings ORDER BY id")).map((l) => ({
    id: str(l.id),
    product_id: str(l.product_id),
    merchant: str(l.merchant),
    merchant_product_id: str(l.merchant_product_id),
    url: str(l.url),
    title: str(l.title),
    price: num(l.price),
    mrp: num(l.mrp),
    currency: str(l.currency),
    in_stock: l.in_stock === null ? null : Number(l.in_stock) ? 1 : 0,
    seller: str(l.seller),
    rating: num(l.rating),
    review_count: int(l.review_count),
    image_url: str(l.image_url),
    shipping: num(l.shipping),
    last_checked_at: int(l.last_checked_at),
    next_check_at: int(l.next_check_at),
    failure_count: int(l.failure_count) ?? 0,
    last_error: neutralError(l.last_error),
    created_at: int(l.created_at),
    updated_at: int(l.updated_at),
  }));

  const live = (await rows("SELECT * FROM live_deals ORDER BY id")).map((d) => ({
    id: str(d.id),
    listing_id: str(d.listing_id),
    product_id: str(d.product_id),
    price: num(d.price),
    mrp: num(d.mrp),
    low_price: num(d.low_price),
    avg_price: num(d.avg_price),
    source: str(d.source),
    starts_at: int(d.starts_at),
    verified_at: int(d.verified_at),
    expires_at: int(d.expires_at),
    status: str(d.status),
    created_at: int(d.created_at),
    updated_at: int(d.updated_at),
  }));

  const reviewRows = await rows("SELECT * FROM reviews ORDER BY listing_id, id");
  const obsRows = await rows(
    "SELECT listing_id, price, mrp, shipping, seller, rating, review_count, in_stock, source, observed_at FROM observations ORDER BY listing_id, observed_at, price",
  );

  // Provider names never leave this machine.
  const sourceSet = new Set<string>();
  for (const o of obsRows) {
    const s = String(o.source ?? "");
    sourceSet.add(s === "imported" || s.startsWith("imported:") ? "imported" : s);
  }
  const sources = [...sourceSet].sort();
  const sourceIdx = new Map(sources.map((s, i) => [s, i]));
  const normSource = (v: unknown) => {
    const s = String(v ?? "");
    return s === "imported" || s.startsWith("imported:") ? "imported" : s;
  };

  const slugOfProduct = new Map(products.map((p) => [p.id as string, p.slug as string]));
  const productOfListing = new Map(listings.map((l) => [l.id as string, l.product_id as string]));
  const slugOfListing = new Map(
    listings.map((l) => [l.id as string, slugOfProduct.get(l.product_id as string) ?? (l.id as string)]),
  );

  interface Bucket {
    slug: string;
    series: Record<string, { s: number; p: [number, number | null][]; x?: unknown[][] }>;
    reviews: Record<string, unknown>[];
  }
  const buckets = new Map<string, Bucket>();
  const bucketFor = (slug: string) => {
    let b = buckets.get(slug);
    if (!b) {
      b = { slug, series: {}, reviews: [] };
      buckets.set(slug, b);
    }
    return b;
  };

  // Group observations per listing, then per product slug.
  const byListing = new Map<string, typeof obsRows>();
  for (const o of obsRows) {
    const id = String(o.listing_id);
    const list = byListing.get(id);
    if (list) list.push(o);
    else byListing.set(id, [o]);
  }

  let points = 0;
  let extras = 0;
  for (const [listingId, list] of byListing) {
    const slug = slugOfListing.get(listingId) ?? listingId;
    const bucket = bucketFor(slug);
    // The dominant source is stored once; only deviations cost bytes.
    const tally = new Map<string, number>();
    for (const o of list) {
      const s = normSource(o.source);
      tally.set(s, (tally.get(s) ?? 0) + 1);
    }
    const dominant = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];

    const p: [number, number | null][] = [];
    const x: unknown[][] = [];
    list.forEach((o, i) => {
      // Whole seconds, truncated: a recorded price is never moved forward in
      // time. Sub-second precision is not shown anywhere on the site.
      const t = Math.floor(Number(o.observed_at) / 1000);
      const price = o.price === null || o.price === undefined ? null : Number(o.price);
      p.push([t, price]);
      const s = normSource(o.source);
      const extra = trim([
        i,
        s === dominant ? null : sourceIdx.get(s) ?? null,
        num(o.mrp),
        num(o.shipping),
        str(o.seller),
        num(o.rating),
        int(o.review_count),
        o.in_stock === null || o.in_stock === undefined ? null : Number(o.in_stock) ? 1 : 0,
      ]);
      if (extra.length > 1) {
        x.push(extra);
        extras++;
      }
    });
    points += p.length;
    const entry: { s: number; p: [number, number | null][]; x?: unknown[][] } = {
      s: sourceIdx.get(dominant) ?? 0,
      p,
    };
    if (x.length) entry.x = x;
    bucket.series[listingId] = entry;
  }

  for (const r of reviewRows) {
    const listingId = String(r.listing_id);
    const slug = slugOfListing.get(listingId) ?? listingId;
    bucketFor(slug).reviews.push({
      id: str(r.id),
      listing_id: listingId,
      author: str(r.author),
      stars: num(r.stars),
      title: str(r.title),
      body: str(r.body),
      reviewed_at: str(r.reviewed_at),
      verified: Number(r.verified) ? 1 : 0,
      variant: str(r.variant),
      helpful: int(r.helpful),
      source: str(r.source),
      created_at: int(r.created_at),
    });
  }

  // ---- write -------------------------------------------------------------
  mkdirSync(OUT, { recursive: true });

  const newestCheck = listings.reduce((a, l) => Math.max(a, Number(l.last_checked_at ?? 0)), 0);
  const newestObs = obsRows.reduce((a, o) => Math.max(a, Number(o.observed_at ?? 0)), 0);

  const written: { rel: string; bytes: number; changed: boolean }[] = [];
  written.push(
    writeJson("meta.json", {
      version: 1,
      generatedAt: Date.now(),
      workingDb: path.basename(dbPath),
      sources,
      counts: {
        products: products.length,
        listings: listings.length,
        observations: points,
        reviews: reviewRows.length,
        liveDeals: live.length,
        productFiles: buckets.size,
      },
      newestCheckAt: newestCheck || null,
      newestObservationAt: newestObs || null,
    }),
  );
  written.push(writeJson("products.json", products));
  written.push(writeJson("listings.json", listings));
  written.push(writeJson("live.json", live));

  const slugs = [...buckets.keys()].filter((s) => /^[A-Za-z0-9._-]+$/.test(s)).sort();
  const unsafe = [...buckets.keys()].filter((s) => !/^[A-Za-z0-9._-]+$/.test(s));
  if (unsafe.length) console.log(`WARNING ${unsafe.length} slug(s) are not filename-safe and were skipped: ${unsafe.slice(0, 5).join(", ")}`);
  for (const slug of slugs) {
    const b = buckets.get(slug)!;
    const series: Record<string, unknown> = {};
    for (const lid of Object.keys(b.series).sort()) series[lid] = b.series[lid];
    b.reviews.sort((a, z) => String(a.id).localeCompare(String(z.id)));
    written.push(writeJson(`p/${slug}.json`, { series, reviews: b.reviews }));
  }

  const total = written.reduce((a, w) => a + w.bytes, 0);
  const changed = written.filter((w) => w.changed);
  console.log(
    `\nproducts ${products.length}  listings ${listings.length}  points ${points}  reviews ${reviewRows.length}  live ${live.length}`,
  );
  console.log(`extras carried: ${extras} points (${((extras / points) * 100).toFixed(2)}%)`);
  console.log(`newest store check: ${newestCheck ? new Date(newestCheck).toISOString() : "none on record"}`);
  console.log(`newest price point: ${newestObs ? new Date(newestObs).toISOString() : "none"}`);
  console.log(
    `\nwrote ${written.length} files, ${(total / 1048576).toFixed(2)} MB total; ${changed.length} changed this run`,
  );
  console.log(`elapsed ${((Date.now() - started) / 1000).toFixed(1)}s -> ${OUT}`);

  // A file left over from a previous publish would resurrect a product that no
  // longer exists, so anything this run did not write is removed.
  const keep = new Set(written.map((w) => w.rel.replace(/\\/g, "/")));
  const removed: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const rel = path.relative(OUT, full).replace(/\\/g, "/");
      if (e.isDirectory()) walk(full);
      else if (!keep.has(rel)) {
        rmSync(full, { force: true });
        removed.push(rel);
      }
    }
  };
  walk(OUT);
  if (removed.length) console.log(`removed ${removed.length} stale file(s) from the previous publish`);

  client.close();
  process.exit(0);
})().catch((err) => {
  console.error("publish-snapshot failed:", err);
  process.exit(1);
});