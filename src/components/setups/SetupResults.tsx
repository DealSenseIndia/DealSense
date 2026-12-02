"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Layers,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import type { SetupBuildResult, SetupItem } from "@/lib/setups/engine";
import { applySwaps } from "@/lib/setups/swap";
import { SetupItemCard } from "./SetupItemCard";
import { SetupBundleModal } from "./SetupBundleModal";
import { cn, formatINR } from "@/lib/utils";

const SCORE_ROWS = [
  { key: "coverage", label: "Slot coverage", weight: 40, hint: "Essential slots actually filled." },
  {
    key: "budgetFit",
    label: "Budget fit",
    weight: 20,
    hint: "Full marks inside your budget; overspending is penalised.",
  },
  { key: "priceEvidence", label: "Price evidence", weight: 20, hint: "Share of items with enough recorded history." },
  { key: "dealQuality", label: "Deal quality", weight: 20, hint: "Mean deal score across evidenced items." },
] as const;

function reasonLabel(reason: string): string {
  if (reason === "NO_MATCHING_PRODUCT") return "Not tracked yet";
  if (reason === "OUT_OF_BUDGET_RANGE") return "No match in this price band";
  if (reason === "ONLY_POOR_DEALS") return "Only poor deals right now";
  if (reason === "COVERED_BY_PROCESSOR") return "Covered by the processor";
  return reason;
}

/** The panel every tier tab points at. One panel, re-labelled by the active tab. */
const PANEL_ID = "setup-tier-panel";
const tabId = (key: string) => `setup-tier-tab-${key}`;

export function SetupResults({
  setup,
  tierKey,
  onTierChange,
  configDirty,
  shareUrl,
  headingRef,
}: {
  setup: SetupBuildResult;
  tierKey: string;
  onTierChange: (key: string) => void;
  configDirty: boolean;
  shareUrl: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const [bundleOpen, setBundleOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const baseTier =
    setup.tiers.find((t) => t.key === tierKey) ?? setup.tiers[1] ?? setup.tiers[0];

  /**
   * Swaps are held per slot and applied to the engine's own picks on every
   * render. The totals, phases, budget and savings therefore always describe
   * the build on screen — and a new build or a tier change starts clean.
   */
  const [swaps, setSwaps] = useState<Record<string, string>>({});
  const [swapError, setSwapError] = useState<{ slotKey: string; message: string } | null>(null);

  useEffect(() => {
    setSwaps({});
    setSwapError(null);
  }, [setup.generatedAt]);

  const applied = useMemo(
    () => applySwaps(baseTier, swaps, setup.requestedBudget),
    [baseTier, swaps, setup.requestedBudget],
  );
  const tier = applied.tier;
  const baseBySlot = useMemo(
    () => new Map(baseTier.items.map((i) => [i.slotKey, i])),
    [baseTier],
  );

  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  function selectTier(key: string) {
    if (key === tier.key) return;
    // A customised tier is not transferable: start the next tier from its own
    // recommended picks.
    setSwaps({});
    setSwapError(null);
    onTierChange(key);
  }

  /** Roving tabindex + arrow keys, so the tier switcher is a real tablist. */
  function onTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = setup.tiers.map((t) => t.key);
    const i = keys.indexOf(tier.key);
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % keys.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + keys.length) % keys.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = keys.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const key = keys[next];
    selectTier(key);
    tabRefs.current[key]?.focus();
  }

  function swapIn(slotKey: string, listingId: string) {
    const next = { ...applied.applied, [slotKey]: listingId };
    const check = applySwaps(baseTier, next, setup.requestedBudget);
    const rejection = check.rejected.find((r) => r.slotKey === slotKey);
    if (rejection) {
      setSwapError({ slotKey, message: rejection.reason });
      return;
    }
    setSwaps(next);
    setSwapError(null);
  }

  function resetSlot(slotKey: string) {
    const next = { ...applied.applied };
    delete next[slotKey];
    setSwaps(next);
    setSwapError(null);
  }

  function resetAll() {
    setSwaps({});
    setSwapError(null);
  }

  function renderItem(item: SetupItem) {
    const base = baseBySlot.get(item.slotKey);
    return (
      <SetupItemCard
        key={item.slotKey}
        item={item}
        defaultItem={base}
        swapped={base ? base.listingId !== item.listingId : false}
        swapError={swapError?.slotKey === item.slotKey ? swapError.message : null}
        onSwap={(listingId) => swapIn(item.slotKey, listingId)}
        onReset={() => resetSlot(item.slotKey)}
      />
    );
  }

  const valueTier = setup.tiers.find((t) => t.key === "value");
  const premiumTier = setup.tiers.find((t) => t.key === "premium");
  const premiumIsSameBuild =
    valueTier && premiumTier && premiumTier.totalPrice === valueTier.totalPrice;

  const phase1 = useMemo(() => tier.items.filter((i) => i.phase === 1), [tier]);
  const phase2 = useMemo(() => tier.items.filter((i) => i.phase === 2), [tier]);

  /**
   * An open slot is not always a gap. When the processor covers the graphics
   * slot, saying "2 slots were left unfilled" would under-sell a build that
   * works, so covered slots are reported in their own honest voice.
   */
  const openGaps = tier.unfilled.filter((u) => u.reason !== "COVERED_BY_PROCESSOR");
  const coveredSlots = tier.unfilled.filter((u) => u.reason === "COVERED_BY_PROCESSOR");

  const whatsappText = `${setup.title} — ${tier.label} at ${formatINR(tier.totalPrice)}. ${tier.items.length} price-verified picks on DealSense: ${shareUrl}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard permission denied. The bundle modal still exposes the URL.
      setCopied(false);
    }
  }

  return (
    <section id="setup-results" aria-labelledby="setup-results-title" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.16em] text-[var(--dw-green-main)]">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5" /> Your composition
          </span>
          <h2
            id="setup-results-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1.5 text-[25px] font-extrabold leading-[1.1] tracking-[-0.03em] text-headline outline-none sm:text-[31px]"
          >
            {setup.title}
          </h2>
          <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-secondary">
            {setup.tagline}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-btn border border-hairline bg-card px-3 py-2 text-[12px] font-bold text-secondary">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 text-[var(--dw-green-main)]" />
          Every item is a real tracked listing
        </span>
      </div>

      {/* Tier selector — a real tablist: one tab stop, arrows move between tiers. */}
      <div
        role="tablist"
        aria-label="Budget tiers"
        aria-orientation="horizontal"
        onKeyDown={onTabKeyDown}
        className="mt-5 grid gap-2.5 sm:grid-cols-3"
      >
        {setup.tiers.map((t) => {
          const active = t.key === tier.key;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[t.key] = el;
              }}
              type="button"
              role="tab"
              id={tabId(t.key)}
              aria-selected={active}
              aria-controls={PANEL_ID}
              tabIndex={active ? 0 : -1}
              onClick={() => selectTier(t.key)}
              className={cn(
                "setup-focus group relative overflow-hidden rounded-card border p-3.5 text-left transition-colors",
                active
                  ? "border-[var(--dw-green-main)] bg-[var(--dw-green-surface)]"
                  : "border-hairline bg-card hover:border-hairline-strong hover:bg-elevated",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-[14px] font-extrabold tracking-[-0.01em]",
                    active ? "text-[var(--dw-green-main)]" : "text-headline",
                  )}
                >
                  {t.label}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-xs border px-1.5 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.04em]",
                    active
                      ? "border-[var(--dw-green-border)] bg-card text-[var(--dw-green-main)]"
                      : "border-hairline bg-elevated text-secondary",
                  )}
                >
                  {t.badge}
                </span>
              </span>
              <span className="mt-1 block text-[12.5px] leading-snug text-secondary">
                {t.tagline}
              </span>
              <span className="mt-2 flex items-end justify-between gap-2">
                <span className="tabular text-[12px] font-bold text-secondary">
                  aims at {formatINR(t.effectiveBudget)}
                </span>
                <span className="tabular text-[15px] font-extrabold leading-none text-headline">
                  {formatINR(t.totalPrice)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={PANEL_ID}
        aria-labelledby={tabId(tier.key)}
        tabIndex={0}
        className="setup-focus rounded-card outline-none"
      >
        {premiumIsSameBuild && (
          <p className="mt-2.5 flex items-start gap-1.5 text-[12.5px] font-semibold leading-snug text-secondary">
            <ShieldCheck
              aria-hidden="true"
              className="mt-px h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
            />
            Step up landed on the same picks today. No tracked upgrade was worth the extra spend, so
            we did not pad the build.
          </p>
        )}

        {/* Picks that are honest but expensive right now */}
        {tier.cautionCount > 0 && (
          <div className="setup-note-avoid mt-3 flex items-start gap-3 rounded-card border px-4 py-3">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--verdict-avoid)]"
            />
            <div className="min-w-0 text-[12.5px] leading-relaxed text-body">
              <strong className="font-extrabold text-[var(--verdict-avoid)]">
                {tier.cautionCount} {tier.cautionCount === 1 ? "pick is" : "picks are"} priced above
                what DealSense usually records
              </strong>
              <div className="mt-0.5">
                Those slots stay in the build because the room does not work without them, and every
                option we track in them is currently Avoid-rated. Each card shows its own recorded
                low and typical price — buy them last, or wait for the drop.
              </div>
            </div>
          </div>
        )}

        {configDirty && (
          <div
            role="status"
            className="setup-note-wait mt-3 flex items-start gap-2 rounded-card border px-3 py-2.5 text-[12.5px] font-semibold leading-snug"
          >
            <RefreshCw aria-hidden="true" className="setup-wait-ink mt-px h-4 w-4 shrink-0" />
            <span className="setup-wait-ink">
              Your selections changed. Generate again to rebuild this setup from current prices.
            </span>
          </div>
        )}

        {applied.customized && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-card border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <SlidersHorizontal
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
              />
              <div className="min-w-0 text-[12.5px] leading-relaxed text-body">
                <strong className="font-extrabold text-headline">
                  Customised build — {Object.keys(applied.applied).length}{" "}
                  {Object.keys(applied.applied).length === 1 ? "slot is" : "slots are"} no longer the
                  recommended pick.
                </strong>{" "}
                Totals, phases and savings are recalculated from the swapped prices. Swaps live on
                this screen only; a shared link rebuilds the default picks.
              </div>
            </div>
            <button
              type="button"
              onClick={resetAll}
              className="setup-focus inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-btn border border-[var(--dw-green-border)] bg-card px-3 text-[12.5px] font-extrabold text-[var(--dw-green-main)] hover:bg-elevated"
            >
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              Reset to recommended
            </button>
          </div>
        )}

        {/* Summary */}
        <div className="relative mt-4 overflow-hidden rounded-card border border-hairline bg-card shadow-card">
          <div aria-hidden="true" className="h-[3px] w-full bg-[var(--dw-green-mid)]" />
          <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_auto] lg:items-center">
            <div className="min-w-0">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <SummaryStat
                  label="Total setup cost"
                  value={formatINR(tier.totalPrice)}
                  tone="brand"
                />
                <SummaryStat
                  label="Below listed MRP"
                  value={tier.savingsVsMrp ? formatINR(tier.savingsVsMrp) : "—"}
                  hint={tier.savingsVsMrp ? undefined : "No MRP recorded for these picks"}
                />
                <SummaryStat
                  label={`Left of ${formatINR(setup.requestedBudget)}`}
                  value={formatINR(tier.budgetRemaining)}
                  tone={tier.budgetRemaining < 0 ? "avoid" : "default"}
                  hint={tier.budgetRemaining < 0 ? "Over your ceiling at this tier" : undefined}
                />
                <SummaryStat
                  label="Slot coverage"
                  value={`${tier.completeness.filled}/${tier.completeness.slotsTotal}`}
                  hint={`${tier.completeness.essentialFilled}/${tier.completeness.essentialTotal} essentials`}
                />
              </div>

              <PhaseSplit
                phase1Total={tier.phase1Total}
                phase2Total={tier.phase2Total}
                phase1Count={phase1.length}
                phase2Count={phase2.length}
              />

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-semibold text-secondary">
                <span className="inline-flex items-center gap-1">
                  <Layers aria-hidden="true" className="h-3.5 w-3.5" />
                  {tier.storeCount} {tier.storeCount === 1 ? "store" : "stores"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{tier.items.length} verified picks</span>
                {tier.completeness.withHistory > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{tier.completeness.withHistory} with confident history</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4 rounded-card border border-hairline-soft bg-subtle px-4 py-3 lg:min-w-[210px]">
              <ScoreRing score={tier.setupScore} />
              <div className="min-w-0">
                <div className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-secondary">
                  Setup score
                </div>
                <div className="mt-0.5 text-[12.5px] leading-snug text-body">
                  {tier.setupScore === null
                    ? "Not scored — nothing real to score yet."
                    : "Coverage, budget fit, evidence and deal quality."}
                </div>
                <div className="mt-1 text-[12px] font-bold text-secondary">
                  Weighted 40 / 20 / 20 / 20
                </div>
              </div>
            </div>
          </div>

          {tier.scoreBreakdown && (
            <details className="group border-t border-hairline-soft">
              <summary className="setup-focus flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-[12.5px] font-extrabold text-secondary marker:hidden hover:text-headline sm:px-5">
                Score breakdown — auditable, weighted, no hidden factors
                <ArrowRight
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90"
                />
              </summary>
              <div className="grid gap-2.5 border-t border-hairline-soft bg-subtle px-4 py-4 sm:grid-cols-2 sm:px-5">
                {SCORE_ROWS.map((row) => {
                  const value = tier.scoreBreakdown
                    ? (tier.scoreBreakdown[row.key] as number)
                    : 0;
                  return (
                    <div
                      key={row.key}
                      className="rounded-card border border-hairline bg-card px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-extrabold text-headline">
                          {row.label}
                        </span>
                        <span className="tabular text-[12px] font-bold text-secondary">
                          {Math.round(value * row.weight)}/{row.weight} pts
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-2 overflow-hidden rounded-xs bg-elevated"
                        role="progressbar"
                        aria-valuenow={Math.round(value * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={row.label}
                      >
                        <div
                          className="h-full rounded-xs bg-[var(--dw-green-mid)]"
                          style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[12px] leading-snug text-secondary">{row.hint}</div>
                    </div>
                  );
                })}
                <p className="text-[12px] leading-relaxed text-secondary sm:col-span-2">
                  {tier.scoreBreakdown.note}
                </p>
              </div>
            </details>
          )}
        </div>

        {/* Owned-items guard */}
        {setup.owned.count > 0 && (
          <div className="mt-3 flex items-start gap-3 rounded-card border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-4 py-3">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
            />
            <div className="min-w-0 text-[12.5px] leading-relaxed text-body">
              <strong className="font-extrabold text-headline">
                {setup.owned.count} {setup.owned.count === 1 ? "item" : "items"} you own kept out
              </strong>
              <div className="mt-0.5">
                You already own: {setup.owned.labels.join(", ")}. We did not estimate what you paid
                for them; we simply removed those slots and redistributed their budget share.
              </div>
            </div>
          </div>
        )}

        {/* Honest gaps */}
        {openGaps.length > 0 && (
          <div className="setup-note-wait mt-3 rounded-card border px-4 py-3">
            <div className="flex items-start gap-2">
              <AlertTriangle
                aria-hidden="true"
                className="setup-wait-ink mt-0.5 h-4 w-4 shrink-0"
              />
              <span className="setup-wait-ink text-[13px] font-extrabold leading-snug">
                {openGaps.length} {openGaps.length === 1 ? "slot was" : "slots were"} left unfilled —
                not estimated
              </span>
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-body">
              A setup is only shown with products DealSense actually tracks at a recorded price. Here
              is what is missing and why.
            </p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {openGaps.map((u) => (
                <li
                  key={u.slotKey}
                  className="rounded-card border border-hairline bg-card px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="text-[13px] font-extrabold text-headline">{u.slotLabel}</span>
                    <span className="setup-wait-ink shrink-0 rounded-xs border border-hairline bg-card px-1.5 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.03em]">
                      {reasonLabel(u.reason)}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-secondary">{u.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Slots that are open because the build does not need them */}
        {coveredSlots.length > 0 && (
          <div className="mt-3 rounded-card border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-4 py-3">
            <div className="flex items-start gap-2">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
              />
              <span className="text-[13px] font-extrabold leading-snug text-headline">
                {coveredSlots.length === 1 ? "One slot is" : "Some slots are"} open because nothing
                needs to be bought there
              </span>
            </div>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {coveredSlots.map((u) => (
                <li
                  key={u.slotKey}
                  className="rounded-card border border-hairline bg-card px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="text-[13px] font-extrabold text-headline">{u.slotLabel}</span>
                    <span className="shrink-0 rounded-xs border border-[var(--dw-green-border)] px-1.5 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.03em] text-[var(--dw-green-main)]">
                      {reasonLabel(u.reason)}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-secondary">{u.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tier.items.length === 0 ? (
          <div className="mt-4 rounded-card border border-dashed border-hairline-strong bg-subtle p-8 text-center sm:p-10">
            <TrendingDown aria-hidden="true" className="mx-auto h-7 w-7 text-secondary" />
            <h3 className="mt-3 text-[17px] font-extrabold text-headline">
              Nothing tracked fits this tier yet
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-secondary">
              Try a different tier, raise the budget, or remove owned-item filters. We would rather
              show you a gap than invent a product or price.
            </p>
          </div>
        ) : (
          <>
            {phase1.length > 0 && (
              <div className="mt-7">
                <PhaseHeader
                  phase={1}
                  title="Buy first"
                  subtitle="The essentials this space does not work without."
                  total={tier.phase1Total}
                  count={phase1.length}
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {phase1.map((item) => renderItem(item))}
                </div>
              </div>
            )}

            {phase2.length > 0 && (
              <div className="mt-7">
                <PhaseHeader
                  phase={2}
                  title="Add later"
                  subtitle="Finishing pieces you can spread across paydays."
                  total={tier.phase2Total}
                  count={phase2.length}
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {phase2.map((item) => renderItem(item))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Action bar */}
        <div className="relative mt-7 overflow-hidden rounded-card border border-hairline bg-[#07251c] p-5 text-white shadow-lift sm:p-6">
          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-[#34d399]">
                {setup.space.replaceAll("_", " ")} · {tier.label}
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="tabular text-[28px] font-extrabold leading-none">
                  {formatINR(tier.totalPrice)}
                </span>
                <span className="text-[12.5px] font-semibold text-[#c9ded1]">
                  {tier.items.length} picks across {tier.storeCount}{" "}
                  {tier.storeCount === 1 ? "store" : "stores"}
                </span>
              </div>
              <p className="mt-1.5 max-w-lg text-[12px] leading-relaxed text-[#c9ded1]">
                Links run through DealSense&apos;s tracked affiliate redirects. If you buy, we may
                earn a commission at no extra cost to you. It never changes what we recommend.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-btn border border-[rgba(255,255,255,0.25)] bg-[rgba(255,255,255,0.08)] px-3 text-[12.5px] font-bold text-white transition-colors hover:bg-[rgba(255,255,255,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399]"
              >
                {copied ? (
                  <Check aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Copy aria-hidden="true" className="h-4 w-4" />
                )}
                {copied ? "Link copied" : "Copy setup link"}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-btn border border-[rgba(255,255,255,0.25)] bg-[rgba(255,255,255,0.08)] px-3 text-[12.5px] font-bold text-white transition-colors hover:bg-[rgba(255,255,255,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399]"
              >
                <MessageCircle aria-hidden="true" className="h-4 w-4" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={() => setBundleOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-btn bg-[#f2fbf6] px-3.5 text-[13px] font-extrabold text-[#07251c] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34d399]"
              >
                <Layers aria-hidden="true" className="h-4 w-4" />
                Review full bundle
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-[12px] leading-relaxed text-secondary">
          Prices are the latest values in our record across the stores we track. They are not live
          checkout quotes. Confirm price, seller and delivery on the store page before paying.
        </p>
      </div>

      <SetupBundleModal
        open={bundleOpen}
        onClose={() => setBundleOpen(false)}
        tier={tier}
        spaceTitle={setup.title}
        shareUrl={shareUrl}
      />
    </section>
  );
}

/**
 * The phase split used to be one clause in a meta row. It is the single most
 * useful number on the page — what to buy now versus what can wait — so it
 * gets a bar and both amounts.
 */
function PhaseSplit({
  phase1Total,
  phase2Total,
  phase1Count,
  phase2Count,
}: {
  phase1Total: number;
  phase2Total: number;
  phase1Count: number;
  phase2Count: number;
}) {
  const sum = phase1Total + phase2Total;
  if (sum <= 0) return null;
  const p1 = Math.max(0, Math.min(100, (phase1Total / sum) * 100));
  const p2 = Math.max(0, 100 - p1);

  return (
    <div className="mt-3.5 rounded-card border border-hairline-soft bg-subtle px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-secondary">
          Split your spend
        </span>
        <span className="text-[12px] font-semibold text-secondary">
          Phase 1 now, Phase 2 across later paydays
        </span>
      </div>
      <div
        className="mt-2 flex h-2.5 w-full overflow-hidden rounded-xs bg-elevated"
        role="img"
        aria-label={`Phase 1 is ${formatINR(phase1Total)} across ${phase1Count} items; Phase 2 is ${formatINR(phase2Total)} across ${phase2Count} items.`}
      >
        {p1 > 0 && (
          <span className="h-full bg-[var(--dw-green-mid)]" style={{ width: `${p1}%` }} />
        )}
        {p2 > 0 && <span className="h-full bg-hairline-strong" style={{ width: `${p2}%` }} />}
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="inline-flex items-baseline gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-xs bg-[var(--dw-green-mid)]"
          />
          <span className="text-[12px] font-bold text-headline">Phase 1</span>
          <span className="tabular text-[13px] font-extrabold text-headline">
            {formatINR(phase1Total)}
          </span>
          <span className="text-[12px] font-semibold text-secondary">
            {phase1Count} {phase1Count === 1 ? "item" : "items"}
          </span>
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-xs bg-hairline-strong"
          />
          <span className="text-[12px] font-bold text-headline">Phase 2</span>
          <span className="tabular text-[13px] font-extrabold text-headline">
            {formatINR(phase2Total)}
          </span>
          <span className="text-[12px] font-semibold text-secondary">
            {phase2Count} {phase2Count === 1 ? "item" : "items"}
          </span>
        </span>
      </div>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone = "default",
  hint,
}: {
  label: string;
  value: string;
  tone?: "default" | "brand" | "avoid";
  hint?: string;
}) {
  return (
    <div className="rounded-card border border-hairline-soft bg-subtle px-3 py-2.5">
      <div className="text-[12px] font-extrabold uppercase leading-tight tracking-[0.04em] text-secondary">
        {label}
      </div>
      <div
        className={cn(
          "tabular mt-1 text-[18px] font-extrabold leading-tight",
          tone === "brand" && "text-[var(--dw-green-main)]",
          tone === "avoid" && "text-[var(--verdict-avoid)]",
          tone === "default" && "text-headline",
        )}
      >
        {value}
      </div>
      {hint && (
        <div className="mt-0.5 text-[12px] font-semibold leading-tight text-secondary">{hint}</div>
      )}
    </div>
  );
}

function ScoreRing({ score }: { score: number | null }) {
  const r = 21;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score));
  // Large graphic, so the mid green is allowed here; the two lower bands use
  // the verdict tokens rather than a raw sky blue and amber.
  const color =
    score === null
      ? "var(--border-strong)"
      : pct >= 70
        ? "var(--dw-green-mid)"
        : pct >= 50
          ? "var(--verdict-fair)"
          : "var(--verdict-wait)";

  return (
    <div className="relative grid h-[68px] w-[68px] shrink-0 place-items-center">
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" stroke="var(--border-card)" strokeWidth="4" />
        <circle
          cx="26"
          cy="26"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
      </svg>
      <div className="absolute text-center">
        <div className="tabular text-[17px] font-extrabold leading-none text-headline">
          {score === null ? "—" : score}
        </div>
        <div className="text-[12px] font-bold leading-tight text-secondary">/100</div>
      </div>
    </div>
  );
}

function PhaseHeader({
  phase,
  title,
  subtitle,
  total,
  count,
}: {
  phase: 1 | 2;
  title: string;
  subtitle: string;
  total: number;
  count: number;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-hairline pb-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded-xs border px-2 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.06em]",
              phase === 1
                ? "border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                : "border-hairline bg-elevated text-secondary",
            )}
          >
            Phase {phase}
          </span>
          <h3 className="text-[18px] font-extrabold tracking-[-0.02em] text-headline">{title}</h3>
        </div>
        <p className="mt-1 text-[12.5px] leading-snug text-secondary">{subtitle}</p>
      </div>
      <div className="text-right">
        <div className="tabular text-[16px] font-extrabold leading-none text-headline">
          {formatINR(total)}
        </div>
        <div className="mt-1 text-[12px] font-semibold text-secondary">
          {count} {count === 1 ? "item" : "items"}
        </div>
      </div>
    </div>
  );
}

