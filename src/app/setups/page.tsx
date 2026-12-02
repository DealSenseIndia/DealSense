import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SetupsClient } from "@/components/setups/SetupsClient";
import { buildSetupCached } from "@/lib/setups/cached";
import { getSetupMeta } from "@/lib/setups/meta";
import {
  isSetupSpace,
  SETUP_SPACES,
  SETUP_STYLES,
  SETUP_TEMPLATES,
  SETUP_TIERS,
  type SetupSpaceKey,
} from "@/lib/setups/blueprints";
import { site } from "@/lib/config";
import { cn, formatCompactINR, formatINR } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Smart Setups — a whole room, priced from real deals",
  description:
    "Build any room — bedroom, desk, gaming, vanity, nursery, gym, studio and more — from tracked listings across every store DealSense records. Twenty blueprints, budgets from ₹1,500 to ₹2.5L, real prices and history.",
  alternates: { canonical: "/setups" },
  openGraph: {
    title: "Smart Setups — a whole room, priced from real deals",
    description:
      "Pick a space and a budget. DealSense fills every functional slot from tracked listings — never invented products — and phases the spend.",
    url: "/setups",
    images: [{ url: "/images/setups/living.webp", width: 1536, height: 1024 }],
  },
};

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const PAGE_DEFAULT_SPACE: SetupSpaceKey = "bedroom";

export default async function SetupsPage({
  searchParams,
}: {
  searchParams: Promise<{
    space?: string;
    budget?: string;
    owned?: string;
    style?: string;
    tier?: string;
    template?: string;
  }>;
}) {
  const sp = await searchParams;
  const chosenTemplate = sp.template
    ? SETUP_TEMPLATES.find((t) => t.slug === sp.template)
    : undefined;

  const rawSpace = sp.space ?? chosenTemplate?.space ?? "";
  const spaceKey: SetupSpaceKey = isSetupSpace(rawSpace)
    ? rawSpace
    : chosenTemplate?.space ?? PAGE_DEFAULT_SPACE;
  const space = SETUP_SPACES[spaceKey];
  const meta = getSetupMeta();

  const validOwned = new Set(space.slots.map((slot) => slot.ownedKey));
  const owned = Array.from(
    new Set(
      (sp.owned ?? "")
        .split(",")
        .map((o) => o.trim().toLowerCase())
        .filter((o) => validOwned.has(o)),
    ),
  ).slice(0, 12);

  const requestedStyle = sp.style ?? chosenTemplate?.style;
  const style = SETUP_STYLES.some((s) => s.key === requestedStyle)
    ? (requestedStyle as string)
    : "no_preference";

  const rawBudget = sp.budget ? Number(sp.budget) : NaN;
  const template = chosenTemplate ?? SETUP_TEMPLATES.find((t) => t.space === spaceKey);
  const requestedBudget =
    Number.isFinite(rawBudget) && rawBudget > 0
      ? rawBudget
      : chosenTemplate?.budget ?? template?.budget ?? space.budgetDefault;

  const initial = await buildSetupCached(spaceKey, requestedBudget, style, owned).catch(() => null);

  const initialTier = SETUP_TIERS.some((t) => t.key === sp.tier) ? sp.tier! : "value";
  const showcaseTier =
    initial?.tiers.find((t) => t.key === initialTier) ?? initial?.tiers[1] ?? null;

  const lowestBudget = Math.min(...meta.spaces.map((s) => s.budgetMin));
  const highestBudget = Math.max(...SETUP_TEMPLATES.map((t) => t.budget));

  return (
    <>
      {/* ── Masthead ─────────────────────────────────────────────────────
          The builder is the feature, so the page opens with a sign and the
          proof, not a marketing hero. Everything below the nav is the tool. */}
      <section className="border-b border-hairline-soft">
        <Container size="wide" className="py-5 sm:py-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
            <div className="min-w-0 max-w-2xl">
              <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-[var(--dw-green-main)]">
                Smart Setups
              </p>
              <h1 className="mt-1.5 text-[27px] font-extrabold leading-[1.08] tracking-[-0.035em] text-headline sm:text-[36px]">
                Price a whole room.
              </h1>
              <p className="mt-2 text-[13.5px] leading-relaxed text-secondary">
                Pick a space and a ceiling. We fill every functional slot from listings
                DealSense actually tracks, then split the spend into what to buy first and
                what can wait. {formatINR(lowestBudget)} to {formatINR(highestBudget)}.
              </p>
            </div>

            {/* Proof. Each number is read from the build or the blueprint —
                never asserted. When the engine cannot price a room we say so
                rather than printing a fallback figure. */}
            <dl className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-card border border-hairline bg-hairline lg:min-w-[430px]">
              <Proof
                value={initial ? initial.catalogueSize.toLocaleString("en-IN") : "—"}
                label="listings searched"
              />
              <Proof value={String(meta.spaces.length)} label="room blueprints" />
              <Proof
                value={
                  showcaseTier
                    ? `${showcaseTier.completeness.filled}/${showcaseTier.completeness.slotsTotal}`
                    : "—"
                }
                label="slots filled now"
              />
            </dl>
          </div>
          {!initial && (
            <p className="mt-3 setup-note-wait rounded-card border px-3 py-2.5 text-[12.5px] font-semibold text-body">
              The engine could not price a room just now. The builder below still works —
              press Generate to try again.
            </p>
          )}
        </Container>
      </section>

      {/* ── Builder + results ─────────────────────────────────────────── */}
      <section className="py-5 sm:py-7">
        <Container size="wide">
          <SetupsClient
            meta={meta}
            initial={initial}
            initialInput={{
              space: spaceKey,
              budget: initial?.requestedBudget ?? requestedBudget,
              owned,
              style,
              tier: initialTier,
            }}
            baseUrl={site.url}
          />
        </Container>
      </section>

      {/* ── Browse ────────────────────────────────────────────────────────
          A different job from the picker above: the picker builds a room now,
          this index opens the indexable room guide or a preset budget. Text
          cards, no second wall of twenty images. */}
      <section
        id="browse"
        className="scroll-mt-24 border-t border-hairline-soft bg-subtle py-9"
      >
        <Container size="wide">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-[22px] font-extrabold tracking-[-0.03em] text-headline sm:text-[26px]">
                Every room, not just the obvious three.
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">
                A nursery, a pooja corner, a balcony garden, a creator desk. Each one is a
                blueprint of functional slots — not a mood board. Open its guide for the full
                build and the slots it leaves open, or jump straight in at a preset budget.
              </p>
            </div>
            <p className="text-[12.5px] font-bold text-secondary">
              {meta.spaces.length} rooms · {SETUP_TEMPLATES.length} preset budgets
            </p>
          </div>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {meta.spaces.map((room) => {
              const presets = SETUP_TEMPLATES.filter((t) => t.space === room.key);
              const active = room.key === spaceKey;
              return (
                <div
                  key={room.key}
                  className={cn(
                    "flex flex-col rounded-card border bg-card p-3.5 shadow-card transition-colors",
                    active
                      ? "border-[var(--dw-green-main)]"
                      : "border-hairline hover:border-hairline-strong",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/setups/${room.key}`}
                      className="group min-w-0 text-[14px] font-extrabold leading-snug tracking-[-0.015em] text-headline hover:text-[var(--dw-green-main)]"
                    >
                      {room.title}
                      <ArrowUpRight aria-hidden="true" className="ml-0.5 inline h-3.5 w-3.5 align-[-2px] text-secondary transition-colors group-hover:text-[var(--dw-green-main)]" />
                    </Link>
                    {active && (
                      <span className="shrink-0 rounded-xs border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-1.5 py-0.5 text-[12px] font-bold text-[var(--dw-green-main)]">
                        Open
                      </span>
                    )}
                  </div>

                  <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-secondary">
                    {room.tagline}
                  </p>

                  <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px] text-secondary">
                    <span className="font-bold text-body">{room.domain}</span>
                    <span aria-hidden="true" className="text-hairline-strong">·</span>
                    <span>
                      {room.essentialCount} essentials, {room.slotCount - room.essentialCount} finishing
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-hairline-soft pt-2.5">
                    <span className="text-[12px] font-bold text-secondary">
                      from{" "}
                      <span className="tabular text-[13px] font-extrabold text-headline">
                        {formatCompactINR(room.budgetMin)}
                      </span>
                    </span>
                    <Link
                      href={`/setups?space=${room.key}&budget=${room.budgetDefault}#setup-builder`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-btn px-2 text-[12.5px] font-extrabold text-[var(--dw-green-main)] hover:bg-[var(--dw-green-surface)]"
                    >
                      Build <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {presets.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {presets.map((t) => (
                        <Link
                          key={t.slug}
                          href={`/setups?template=${t.slug}#setup-builder`}
                          title={t.blurb}
                          className="tabular inline-flex min-h-[44px] items-center rounded-xs border border-hairline bg-subtle px-2 text-[12px] font-bold text-secondary transition-colors hover:border-[var(--dw-green-border)] hover:text-headline"
                        >
                          {formatCompactINR(t.budget)}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <p className="mt-5 text-[12.5px] leading-relaxed text-secondary">
            Room artwork elsewhere on this page is an original DealSense illustration. Products
            and prices in a build always come from listings in stores we track — never from the
            artwork. Preset budgets are starting points, not quotes: a build can land under or
            over its ceiling depending on recorded prices, and the exact total is shown before
            you click through.
          </p>
        </Container>
      </section>

      {/* ── The one rule ──────────────────────────────────────────────── */}
      <section className="py-9">
        <Container size="wide">
          <div className="rounded-lg border border-hairline bg-[#07251c] px-5 py-6 text-white sm:px-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h2 className="text-[20px] font-extrabold leading-tight tracking-[-0.03em] sm:text-[24px]">
                  A bundle is a discount. A setup is a decision about how you live.
                </h2>
                <p className="mt-2 text-[13px] leading-relaxed text-[#c9ded1]">
                  We start from the room and work backwards: which slots matter, what phase they
                  belong to, and which recorded price is defensible. If the catalogue cannot fill
                  a slot, you see the gap and the reason — never a placeholder.
                </p>
              </div>
              <Link
                href="#setup-builder"
                className="inline-flex h-12 shrink-0 items-center gap-2 rounded-btn bg-[#f2fbf6] px-5 text-[13.5px] font-extrabold text-[#07251c] transition-transform hover:-translate-y-0.5"
              >
                Back to the builder
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}

function Proof({ value, label }: { value: string; label: string }) {
  return (
    // dt must precede dd in the DOM; the column is reversed so the figure reads
    // first and the label sits under it.
    <div className="flex flex-col-reverse bg-card px-3 py-2.5">
      <dt className="mt-1 text-[12px] font-semibold leading-tight text-secondary">{label}</dt>
      <dd className="tabular text-[19px] font-extrabold leading-none text-headline">{value}</dd>
    </div>
  );
}