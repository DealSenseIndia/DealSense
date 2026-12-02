/**
 * Restore rows the working database is missing from a JSONL backup.
 *
 *   npx tsx scripts/merge-backup-gap.ts            # dry run, reports only
 *   npx tsx scripts/merge-backup-gap.ts --apply    # insert the gap
 *
 * Why: the local working copy was rebuilt from a backup and then re-identified
 * some rows, so a plain id diff overstates the loss. This matches on the things
 * that actually identify a product or a store listing — the slug, and
 * (merchant, lower(merchant_product_id)) — and only restores what is genuinely
 * absent. Rows that merely changed id are left alone, so no history is doubled.
 *
 * Additive only: nothing is updated or deleted. Back up before applying.
 */
import "./env";
import { readFileSync } from "node:fs";
import { client, ensureSchema } from "../src/lib/db/client";

const DIR = process.argv.find((a) => a.startsWith("--dir="))?.slice(6) ?? "backups/turso-20261201T123642Z";
const APPLY = process.argv.includes("--apply");

type Row = Record<string, unknown>;

function readJsonl(file: string): Row[] {
  return readFileSync(`${DIR}/${file}`, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Row);
}

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const listingKey = (merchant: unknown, pid: unknown) => `${s(merchant)}:${s(pid).toLowerCase()}`;

const PRODUCT_COLS = [
  "id",
  "slug",
  "title",
  "brand",
  "category",
  "image_url",
  "images",
  "specs",
  "identity_key",
  "created_at",
  "updated_at",
] as const;

const LISTING_COLS = [
  "id",
  "product_id",
  "merchant",
  "merchant_product_id",
  "url",
  "title",
  "price",
  "mrp",
  "currency",
  "in_stock",
  "seller",
  "rating",
  "review_count",
  "image_url",
  "shipping",
  "last_checked_at",
  "next_check_at",
  "failure_count",
  "last_error",
  "created_at",
  "updated_at",
] as const;

const OBS_COLS = [
  "id",
  "listing_id",
  "price",
  "mrp",
  "shipping",
  "coupon",
  "bank_discount",
  "effective_price",
  "seller",
  "rating",
  "review_count",
  "in_stock",
  "source",
  "observed_at",
  "created_at",
] as const;

const REVIEW_COLS = [
  "id",
  "listing_id",
  "author",
  "stars",
  "title",
  "body",
  "reviewed_at",
  "verified",
  "variant",
  "helpful",
  "source",
  "created_at",
] as const;

async function insert(table: string, cols: readonly string[], row: Row) {
  const values = cols.map((c) => {
    const v = row[c];
    if (v === undefined) return null;
    if (typeof v === "number" || typeof v === "string" || v === null) return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    return JSON.stringify(v);
  });
  await client.execute({
    sql: `INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    args: values,
  });
}

(async () => {
  await ensureSchema();

  const lp = await client.execute("SELECT id, slug FROM products");
  const ll = await client.execute("SELECT id, merchant, merchant_product_id FROM listings");
  const localSlugToId = new Map<string, string>();
  const localProductIds = new Set<string>();
  for (const r of lp.rows) {
    const o = r as unknown as Row;
    localSlugToId.set(s(o.slug), s(o.id));
    localProductIds.add(s(o.id));
  }
  const localListingKeys = new Set<string>();
  const localListingIds = new Set<string>();
  for (const r of ll.rows) {
    const o = r as unknown as Row;
    localListingKeys.add(listingKey(o.merchant, o.merchant_product_id));
    localListingIds.add(s(o.id));
  }

  const backupProducts = readJsonl("products.jsonl");
  const backupListings = readJsonl("listings.jsonl");
  const backupProductById = new Map(backupProducts.map((p) => [s(p.id), p]));

  // Products: absent by slug, not merely by id.
  const newProducts = backupProducts.filter((p) => !localSlugToId.has(s(p.slug)));

  // Listings: absent by store id. Resolve the product through the slug so a
  // re-identified parent still links correctly.
  const newListings: Row[] = [];
  const orphanListings: Row[] = [];
  const newProductIds = new Set(newProducts.map((p) => s(p.id)));
  for (const l of backupListings) {
    if (localListingKeys.has(listingKey(l.merchant, l.merchant_product_id))) continue;
    const pid = s(l.product_id);
    if (localProductIds.has(pid) || newProductIds.has(pid)) {
      newListings.push(l);
      continue;
    }
    const backupParent = backupProductById.get(pid);
    const localId = backupParent ? localSlugToId.get(s(backupParent.slug)) : undefined;
    if (localId) {
      newListings.push({ ...l, product_id: localId });
    } else {
      orphanListings.push(l);
    }
  }

  const restoreListingIds = new Set(newListings.map((l) => s(l.id)));
  const newObservations = readJsonl("observations.jsonl").filter((o) => restoreListingIds.has(s(o.listing_id)));
  const newReviews = readJsonl("reviews.jsonl").filter((r) => restoreListingIds.has(s(r.listing_id)));

  console.log(`backup: ${DIR}`);
  console.log(`products to restore   ${newProducts.length}`);
  console.log(`listings to restore   ${newListings.length}${orphanListings.length ? ` (${orphanListings.length} orphans skipped)` : ""}`);
  console.log(`observations to restore ${newObservations.length}`);
  console.log(`reviews to restore    ${newReviews.length}`);

  const byMerchant = new Map<string, number>();
  for (const l of newListings) byMerchant.set(s(l.merchant), (byMerchant.get(s(l.merchant)) ?? 0) + 1);
  console.log("listings by merchant:", [...byMerchant.entries()]);

  if (!APPLY) {
    console.log("\ndry run — nothing written. Re-run with --apply to insert.");
    process.exit(0);
  }

  const before = await client.execute(
    "SELECT (SELECT COUNT(*) FROM products) p,(SELECT COUNT(*) FROM listings) l,(SELECT COUNT(*) FROM observations) o,(SELECT COUNT(*) FROM reviews) r",
  );
  const b = before.rows[0] as unknown as Row;

  for (const p of newProducts) await insert("products", PRODUCT_COLS, p);
  for (const l of newListings) await insert("listings", LISTING_COLS, l);
  for (const o of newObservations) await insert("observations", OBS_COLS, o);
  for (const r of newReviews) await insert("reviews", REVIEW_COLS, r);

  const after = await client.execute(
    "SELECT (SELECT COUNT(*) FROM products) p,(SELECT COUNT(*) FROM listings) l,(SELECT COUNT(*) FROM observations) o,(SELECT COUNT(*) FROM reviews) r",
  );
  const a = after.rows[0] as unknown as Row;
  console.log("\napplied:");
  console.log(`  products     ${s(b.p)} → ${s(a.p)}`);
  console.log(`  listings     ${s(b.l)} → ${s(a.l)}`);
  console.log(`  observations ${s(b.o)} → ${s(a.o)}`);
  console.log(`  reviews      ${s(b.r)} → ${s(a.r)}`);
  process.exit(0);
})();