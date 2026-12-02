/**
 * Publish from the PC — step 2 of 2, runs automatically before `next build`.
 *
 *   npx tsx scripts/build-snapshot-db.ts [--force]
 *
 * Rebuilds `data/runtime.db` from the committed `snapshot/` read-model. The
 * deployed app opens that file instead of Turso, so every existing query keeps
 * working unchanged and no request can ever be blocked by a row-read quota.
 *
 * The file is generated, never committed (`data/*.db` is gitignored).
 */
import { createClient } from "@libsql/client";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SCHEMA_DDL } from "../src/lib/db/schema-ddl";

const SNAP = path.resolve("snapshot");
const OUT = path.resolve("data/runtime.db");
const STAMP = path.resolve("data/runtime.stamp");
const force = process.argv.includes("--force");

interface Meta {
  version: number;
  generatedAt: number;
  sources: string[];
  counts: Record<string, number>;
}

function statements(kind: "TABLE" | "INDEX"): string[] {
  return SCHEMA_DDL.split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.toUpperCase().startsWith(`CREATE ${kind}`) || s.toUpperCase().startsWith(`CREATE UNIQUE ${kind}`));
}

async function main() {
  if (!existsSync(path.join(SNAP, "meta.json"))) {
    console.log("build-snapshot-db: no snapshot/ directory — the app will use TURSO_DATABASE_URL.");
    return;
  }
  const meta = JSON.parse(readFileSync(path.join(SNAP, "meta.json"), "utf8")) as Meta;
  const stamp = `${meta.version}:${meta.generatedAt}`;
  if (!force && existsSync(OUT) && existsSync(STAMP) && readFileSync(STAMP, "utf8").trim() === stamp) {
    console.log(`build-snapshot-db: runtime.db already matches snapshot ${meta.generatedAt} — skipped.`);
    return;
  }

  const started = Date.now();
  mkdirSync(path.dirname(OUT), { recursive: true });
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    if (existsSync(OUT + suffix)) unlinkSync(OUT + suffix);
  }

  const db = createClient({ url: `file:${OUT}` });
  await db.execute("PRAGMA journal_mode=DELETE");
  await db.execute("PRAGMA synchronous=OFF");
  await db.execute("PRAGMA temp_store=MEMORY");
  for (const s of statements("TABLE")) await db.execute(s);

  const readJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(SNAP, rel), "utf8")) as T;
  const products = readJson<Record<string, unknown>[]>("products.json");
  const listings = readJson<Record<string, unknown>[]>("listings.json");
  const live = readJson<Record<string, unknown>[]>("live.json");

  async function bulk(table: string, rows: Record<string, unknown>[]) {
    if (!rows.length) return;
    const keys = Object.keys(rows[0]);
    const sql = `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`;
    let batch: { sql: string; args: unknown[] }[] = [];
    for (const r of rows) {
      batch.push({ sql, args: keys.map((k) => r[k] ?? null) });
      if (batch.length >= 1000) {
        await db.batch(batch as never);
        batch = [];
      }
    }
    if (batch.length) await db.batch(batch as never);
  }

  await bulk("products", products);
  await bulk("listings", listings);
  await bulk("live_deals", live);

  // Observations and reviews live in one file per product, so a publish only
  // rewrites the products whose data actually moved.
  const productFiles = readdirSync(path.join(SNAP, "p")).filter((f) => f.endsWith(".json")).sort();
  const sources = meta.sources;
  let obsCount = 0;
  let reviewCount = 0;
  let seq = 0;

  const obsSql =
    "INSERT INTO observations (id, listing_id, price, mrp, shipping, coupon, bank_discount, effective_price, seller, rating, review_count, in_stock, source, observed_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
  const reviewSql =
    "INSERT INTO reviews (id, listing_id, author, stars, title, body, reviewed_at, verified, variant, helpful, source, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)";

  let obsBatch: { sql: string; args: unknown[] }[] = [];
  let revBatch: { sql: string; args: unknown[] }[] = [];
  const flush = async () => {
    if (obsBatch.length) {
      await db.batch(obsBatch as never);
      obsBatch = [];
    }
    if (revBatch.length) {
      await db.batch(revBatch as never);
      revBatch = [];
    }
  };

  for (const file of productFiles) {
    const bucket = readJson<{
      series: Record<string, { s: number; p: [number, number | null][]; x?: unknown[][] }>;
      reviews: Record<string, unknown>[];
    }>(`p/${file}`);

    for (const listingId of Object.keys(bucket.series)) {
      const entry = bucket.series[listingId];
      const dominant = sources[entry.s] ?? "imported";
      // Rare per-point extras: [index, sourceIdx, mrp, shipping, seller, rating, reviewCount, inStock]
      const extra = new Map<number, unknown[]>();
      for (const x of entry.x ?? []) extra.set(Number(x[0]), x);

      entry.p.forEach((point, i) => {
        const observedAt = Number(point[0]) * 1000;
        const price = point[1] === null ? null : Number(point[1]);
        const x = extra.get(i);
        const source = x && x[1] !== null && x[1] !== undefined ? sources[Number(x[1])] ?? dominant : dominant;
        obsBatch.push({
          sql: obsSql,
          args: [
            `o${++seq}`,
            listingId,
            price,
            x ? x[2] ?? null : null,
            x ? x[3] ?? null : null,
            null,
            null,
            // effective_price equalled price on every exported row; keep that invariant.
            price,
            x ? x[4] ?? null : null,
            x ? x[5] ?? null : null,
            x ? x[6] ?? null : null,
            x ? x[7] ?? null : null,
            source,
            observedAt,
            observedAt,
          ],
        });
        obsCount++;
      });
    }

    for (const r of bucket.reviews) {
      revBatch.push({
        sql: reviewSql,
        args: [
          r.id,
          r.listing_id,
          r.author ?? null,
          r.stars ?? null,
          r.title ?? null,
          r.body ?? null,
          r.reviewed_at ?? null,
          r.verified ?? 0,
          r.variant ?? null,
          r.helpful ?? null,
          r.source ?? "store",
          r.created_at ?? 0,
        ],
      });
      reviewCount++;
    }

    if (obsBatch.length >= 4000 || revBatch.length >= 2000) await flush();
  }
  await flush();

  for (const s of statements("INDEX")) await db.execute(s);
  await db.execute("PRAGMA synchronous=NORMAL");
  const integrity = await db.execute("PRAGMA quick_check");
  const ok = String(integrity.rows[0]?.quick_check ?? "") === "ok";
  db.close();

  if (!ok) throw new Error(`runtime.db failed PRAGMA quick_check: ${JSON.stringify(integrity.rows)}`);
  if (obsCount !== meta.counts.observations) {
    throw new Error(`observations rebuilt ${obsCount}, snapshot says ${meta.counts.observations}`);
  }
  if (reviewCount !== meta.counts.reviews) {
    throw new Error(`reviews rebuilt ${reviewCount}, snapshot says ${meta.counts.reviews}`);
  }
  if (products.length !== meta.counts.products || listings.length !== meta.counts.listings) {
    throw new Error("product/listing count mismatch against snapshot meta");
  }

  writeFileSync(STAMP, stamp);
  const bytes = statSync(OUT).size;
  console.log(
    `build-snapshot-db: ${products.length} products, ${listings.length} listings, ${obsCount} observations, ${reviewCount} reviews, ${live.length} live rows -> ${(bytes / 1048576).toFixed(1)} MB in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
}

main().catch((err) => {
  console.error("build-snapshot-db failed:", err);
  process.exit(1);
});