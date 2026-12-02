import type { Metadata } from "next";
import { guardedCache, hasArrays } from "@/lib/cache";
import { Container } from "@/components/ui/Container";
import { LiveFeed } from "@/components/live/LiveFeed";
import { Hero, type FeaturedDeal } from "@/components/landing/Hero";
import { CategoryPanel } from "@/components/landing/CategoryPanel";
import { LiveDeals } from "@/components/landing/LiveDeals";
import { SmartSetupsTeaser } from "@/components/landing/SmartSetupsTeaser";
import { AllTimeLows, DealsMovingNow, PlatformShelves } from "@/components/landing/DealSections";
import { BudgetPicks } from "@/components/landing/BudgetPicks";
import { CtaBand } from "@/components/landing/CtaBand";
import { Faq, HowItWorks } from "@/components/landing/Sections";
import {
  getAllTimeLows,
  getBudgetPicks,
  getFilterFacets,
  getNearLowDeals,
  getNewestCheckAt,
  getPlatformShelves,
  getRecentDrops,
} from "@/lib/db/deals";
import { getShelves } from "@/lib/db/shelves";
import { getHistorySpotlight } from "@/lib/db/spotlight";
import {
  discountFromMrp,
  isLiveCheck,
  recordedAgeLabel,
  saneMrp,
  trackedAgeLabel,
} from "@/lib/deal-honesty";
import { site, storeMeta } from "@/lib/config";

export const metadata: Metadata = {
  title: `${site.name} — ${site.tagline}`,
  description: site.description,
  alternates: { canonical: "/" },
};

export const dynamic = "force-dynamic";

/**
 * Eight queries build the landing page. Against the local SQLite file they were
 * free; against the production database each one is a handful of network round
 * trips, so a per-visit render would spend seconds waiting on the wire. The page
 * keeps rendering per request — a landing page with stale prices is worse than a
 * slow one — but the numbers behind it are reused for five minutes.
 */
async function collectHomeData() {
  const [shelves, drops, lows, platform, facets, live, budget] = await Promise.all([
    getShelves(6, 6),
    getRecentDrops(14),
    getAllTimeLows(12),
    getPlatformShelves(6),
    getFilterFacets(),
    getNearLowDeals(24),
    getBudgetPicks(6),
  ]);

  // The hero's floating cards all describe ONE product — the one with the
  // deepest recorded history and a genuine recent drop. Every number on the
  // hero comes from the database.
  const spotlight = await getHistorySpotlight();
  return { shelves, drops, lows, platform, facets, live, budget, spotlight };
}

async function collectHomeDataResilient() {
  try {
    return await collectHomeData();
  } catch {
    // A remote database can drop a socket mid-read. One clean retry turns a
    // transient blip into a normal page instead of a 500 for everyone who
    // arrives in the same window.
    await new Promise((resolve) => setTimeout(resolve, 400));
    return await collectHomeData();
  }
}

const loadHomeData = guardedCache(
  collectHomeDataResilient,
  ["homepage-data-v9"],
  // Matches the sync cadence: prices in our own record move at most every 20
  // minutes, so a landing page rebuilt on the same beat is never behind the
  // data it is showing — and the cron warm-up keeps a visitor from paying the
  // rebuild cost.
  { revalidate: 1200 },
  (v) =>
    hasArrays(v, ["shelves", "drops", "lows", "platform", "live", "budget"]) &&
    typeof (v as { facets?: { total?: unknown } }).facets?.total === "number",
);

export default async function HomePage() {
  // The catalogue reads above are cached for twenty minutes; the age of the
  // newest store check is read fresh, so the sentence "last checked …" names
  // the real check rather than a cached one.
  const [{ shelves, drops, lows, platform, facets, live, budget, spotlight }, newestCheckedAt] =
    await Promise.all([loadHomeData(), getNewestCheckAt().catch(() => null)]);

  // One fact decides every "live" claim on this page: when a store was last
  // actually read.
  const now = Date.now();
  const liveNow = isLiveCheck(newestCheckedAt, now);
  const trackedAge = trackedAgeLabel(newestCheckedAt, now);

  // The shelf's rows are near-low history, not the live feed. It may only say
  // "live" when both the feed is live and one of its own rows is that fresh.
  const shelfNewest = live.reduce<number | null>(
    (newest, d) => (d.lastSeenAt && (!newest || d.lastSeenAt > newest) ? d.lastSeenAt : newest),
    null,
  );
  const shelfLive = liveNow && isLiveCheck(shelfNewest, now);
  const shelfAge = recordedAgeLabel(shelfNewest, now);

  const featuredMrp = spotlight ? saneMrp(spotlight.price, spotlight.mrp) : null;
  const featuredLastAt =
    spotlight && spotlight.history.length > 0
      ? spotlight.history[spotlight.history.length - 1].t
      : null;

  const featured: FeaturedDeal | null = spotlight
    ? {
        title: spotlight.title,
        imageUrl: spotlight.imageUrl,
        price: spotlight.price,
        mrp: featuredMrp,
        discount: discountFromMrp(spotlight.price, featuredMrp) || null,
        rating: spotlight.rating,
        reviewCount: null,
        merchant: spotlight.merchant,
        href: spotlight.href,
        series: spotlight.series,
        low: spotlight.low,
        lastDrop: spotlight.lastDrop,
        points: spotlight.points,
        live: isLiveCheck(featuredLastAt, now),
      }
    : null;

  // Filter pills — the old home feed's pill row, wired to the live filters.
  const filters = [
    { label: "All Deals", href: "/deals" },
    { label: "Steep Drops", href: "/deals?sort=drop" },
    { label: "All-Time Lows", href: "/deals?sort=allTimeLow" },
    { label: "Most Tracked", href: "/deals?sort=history" },
    ...facets.priceCaps
      .filter((p) => p.count > 0)
      .slice(0, 2)
      .map((p) => ({ label: `Under ₹${p.max.toLocaleString("en-IN")}`, href: `/deals?priceMax=${p.max}`, count: p.count })),
    ...facets.discounts
      .filter((d) => d.count > 0 && d.min >= 50 && d.count >= 5)
      .map((d) => ({ label: `${d.min}% off`, href: `/deals?discountMin=${d.min}`, count: d.count })),
    ...facets.stores
      .filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((s) => ({
        label: storeMeta(s.merchant).name,
        href: `/deals?store=${s.merchant}`,
        count: s.count,
      })),
  ];

  return (
    <>
      {/* The hero ticker deliberately runs the stock BELOW the five rows
          LiveDeals shows first, so the same product is not scrolling across the
          hero and listed in the feed directly underneath it. */}
      <Hero
        featured={featured}
        shelf={live.slice(5)}
        trackedTotal={facets.total}
        trackedAge={trackedAge}
      />

      {/* ---------- the products ---------- */}
      <LiveDeals deals={live} live={shelfLive} trackedAge={shelfAge} trackedTotal={facets.total} />

      <section className="py-8">
        <Container size="wide">
          <LiveFeed variant="rail" showHeader trackedAge={trackedAge} serverNow={Date.now()} />
        </Container>
      </section>

      <BudgetPicks bands={budget} />

      <SmartSetupsTeaser />

      <DealsMovingNow deals={drops} filters={filters} />

      <AllTimeLows deals={lows} />

      {shelves.length > 0 && (
        <section className="py-6">
          <Container size="wide">
            <div className="mb-7">
              <h2 className="text-[28px] font-extrabold tracking-[-0.03em] text-headline">
                The strongest buy in every category
              </h2>
              <p className="mt-1.5 max-w-[650px] text-[14.5px] leading-[1.5] text-body">
                Cheap against its own recorded history, well rated, and available across every
                store we track. Expensive shelf-fillers are left out.
              </p>
            </div>

            <div className="space-y-6">
              {shelves.map((s) => (
                <CategoryPanel key={s.category} shelf={s} />
              ))}
            </div>
          </Container>
        </section>
      )}

      <PlatformShelves shelves={platform} />

      <HowItWorks />
      <Faq />
      <CtaBand />
    </>
  );
}
