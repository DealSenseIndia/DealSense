"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  BedDouble,
  BookOpen,
  Camera,
  Car,
  Check,
  ChevronDown,
  Coffee,
  Dumbbell,
  Flame,
  Gamepad2,
  Gift,
  Leaf,
  Loader2,
  Luggage,
  Monitor,
  PawPrint,
  RotateCcw,
  Shirt,
  SlidersHorizontal,
  Sofa,
  Sparkles,
  Tv,
} from "lucide-react";
import { GeminiIcon } from "@/components/ui/GeminiIcon";
import type { SetupBuildResult } from "@/lib/setups/engine";
import type { SetupMeta, SetupSpaceMeta } from "@/lib/setups/meta";
import { SetupResults } from "./SetupResults";
import { cn, formatCompactINR, formatINR } from "@/lib/utils";

interface InitialInput {
  space: string;
  budget: number;
  owned: string[];
  style: string;
  tier: string;
}

const SPACE_ICONS: Record<string, typeof BedDouble> = {
  bed: BedDouble,
  desk: Monitor,
  gamepad: Gamepad2,
  book: BookOpen,
  sofa: Sofa,
  coffee: Coffee,
  sparkles: Sparkles,
  shirt: Shirt,
  baby: Baby,
  dumbbell: Dumbbell,
  cup: Coffee,
  luggage: Luggage,
  leaf: Leaf,
  paw: PawPrint,
  camera: Camera,
  car: Car,
  gift: Gift,
  tv: Tv,
  flame: Flame,
};

/**
 * A tiny, abstract room for each direction. These are deliberately not product
 * photos — they show the palette and material story the scoring will prefer.
 */
const STYLE_PREVIEWS: Record<
  string,
  {
    wall: string;
    floor: string;
    furniture: string;
    accent: string;
    light: string;
    overlay?: string;
    caption: string;
  }
> = {
  modern_minimal: {
    wall: "linear-gradient(180deg,#f8fafc 0%,#eef2f6 100%)",
    floor: "#dbe3ea",
    furniture: "#94a3b8",
    accent: "#0f172a",
    light: "#0b8f5e",
    overlay:
      "repeating-linear-gradient(90deg,rgba(100,116,139,0.13) 0 1px,transparent 1px 13px)",
    caption: "Light · clean · green accent",
  },
  warm_cosy: {
    wall: "linear-gradient(180deg,#f6ecdf 0%,#ead6c0 100%)",
    floor: "#c99e75",
    furniture: "#a4714b",
    accent: "#7c4a2d",
    light: "#f4b860",
    overlay:
      "radial-gradient(circle at 78% 22%,rgba(244,184,96,0.45) 0 18px,transparent 19px)",
    caption: "Wood · linen · warm glow",
  },
  dark_architectural: {
    wall: "linear-gradient(180deg,#1e293b 0%,#0f172a 100%)",
    floor: "#0b1220",
    furniture: "#475569",
    accent: "#94a3b8",
    light: "#34d399",
    overlay:
      "repeating-linear-gradient(90deg,rgba(148,163,184,0.16) 0 1px,transparent 1px 16px)",
    caption: "Charcoal · metal · emerald",
  },
  no_preference: {
    wall: "linear-gradient(120deg,#f8fafc 0%,#f1f5f9 50%,#ecfdf5 100%)",
    floor: "#d1d9e0",
    furniture: "#94a3b8",
    accent: "#0b8f5e",
    light: "#facc15",
    overlay:
      "repeating-linear-gradient(135deg,rgba(148,163,184,0.12) 0 8px,transparent 8px 16px)",
    caption: "Price evidence decides",
  },
};

function StyleRoomPreview({ styleKey }: { styleKey: string }) {
  const p = STYLE_PREVIEWS[styleKey] ?? STYLE_PREVIEWS.no_preference;
  return (
    <span aria-hidden="true" className="relative block h-[54px] overflow-hidden rounded-sm">
      <span className="absolute inset-0" style={{ background: p.wall }} />
      <span className="absolute inset-0 opacity-80" style={{ backgroundImage: p.overlay }} />
      <span className="absolute inset-x-0 bottom-0 h-[36%] opacity-90" style={{ background: p.floor }} />
      <span
        className="absolute bottom-[27%] left-[12%] h-[31%] w-[42%] rounded-t-[6px]"
        style={{ background: p.furniture }}
      />
      <span
        className="absolute bottom-[27%] left-[19%] h-[10%] w-[28%] rounded-t-[4px] opacity-70"
        style={{ background: p.accent }}
      />
      <span
        className="absolute bottom-[27%] right-[18%] h-[23%] w-[8%] rounded-[2px]"
        style={{ background: p.accent }}
      />
      <span
        className="absolute right-[14%] top-[16%] h-2.5 w-2.5 rounded-full"
        style={{ background: p.light }}
      />
      <span
        className="absolute right-[15.1%] top-[30%] h-[14%] w-[0.5px] opacity-40"
        style={{ background: p.accent }}
      />
      <span
        className="absolute inset-x-0 bottom-0 h-[1px] opacity-50"
        style={{ background: p.accent }}
      />
    </span>
  );
}

function quickBudgets(space: SetupSpaceMeta): number[] {
  const raw = [
    space.budgetDefault * 0.7,
    space.budgetDefault,
    space.budgetDefault * 1.5,
    space.budgetDefault * 2.2,
  ];
  const step = space.budgetMax > 120_000 ? 5_000 : 1_000;
  const rounded = raw.map((v) => Math.round(v / step) * step);
  const unique = Array.from(
    new Set(
      rounded
        .filter((v) => v >= Math.max(space.budgetMin, 1_000) && v <= space.budgetMax)
        .concat(space.budgetDefault),
    ),
  ).sort((a, b) => a - b);
  return unique.slice(0, 4);
}

export function SetupsClient({
  meta,
  initial,
  initialInput,
  baseUrl,
}: {
  meta: SetupMeta;
  initial: SetupBuildResult | null;
  initialInput: InitialInput;
  baseUrl: string;
}) {
  const [spaceKey, setSpaceKey] = useState(initialInput.space);
  const [budget, setBudget] = useState(initialInput.budget);
  const [owned, setOwned] = useState<string[]>(initialInput.owned);
  const [style, setStyle] = useState(initialInput.style);
  const [tierKey, setTierKey] = useState(initialInput.tier);

  const [setup, setSetup] = useState<SetupBuildResult | null>(initial);
  const [loading, setLoading] = useState(false);
  const [applyingStyle, setApplyingStyle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastBuilt, setLastBuilt] = useState<InitialInput | null>(
    initial ? initialInput : null,
  );
  const [shareParams, setShareParams] = useState(() =>
    buildParams(initialInput.space, initialInput.budget, initialInput.owned, initialInput.style),
  );

  const resultsRef = useRef<HTMLDivElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const buildSeq = useRef(0);

  const activeSpace = useMemo(
    () => meta.spaces.find((s) => s.key === spaceKey) ?? meta.spaces[0],
    [meta.spaces, spaceKey],
  );

  /**
   * The picker opens on the domain of the room being built, so the first thing
   * on screen is a short, relevant shelf rather than all twenty rooms at once.
   */
  const [domain, setDomain] = useState(activeSpace.domain);

  const domains = useMemo(
    () => ["All", ...Array.from(new Set(meta.spaces.map((s) => s.domain)))],
    [meta.spaces],
  );

  const visibleSpaces = useMemo(
    () => (domain === "All" ? meta.spaces : meta.spaces.filter((s) => s.domain === domain)),
    [meta.spaces, domain],
  );

  /** Optional refinements stay folded until asked for — or until the URL carries them. */
  const [refineOpen, setRefineOpen] = useState(
    initialInput.owned.length > 0 || initialInput.style !== "no_preference",
  );

  const options = useMemo(() => quickBudgets(activeSpace), [activeSpace]);
  const budgetPct =
    activeSpace.budgetMax > activeSpace.budgetMin
      ? ((budget - activeSpace.budgetMin) / (activeSpace.budgetMax - activeSpace.budgetMin)) * 100
      : 0;
  const step = activeSpace.budgetMax > 120_000 ? 2_500 : 500;

  const configDirty = useMemo(() => {
    if (!lastBuilt) return false;
    return (
      lastBuilt.space !== spaceKey ||
      lastBuilt.budget !== budget ||
      lastBuilt.style !== style ||
      lastBuilt.owned.join(",") !== owned.join(",")
    );
  }, [lastBuilt, spaceKey, budget, style, owned]);

  const shareUrl = `${baseUrl.replace(/\/$/, "")}/setups?${shareParams.toString()}`;
  const styleLabel = meta.styles.find((s) => s.key === style)?.label ?? "No preference";
  const roomPresets = useMemo(
    () => meta.examples.filter((t) => t.space === spaceKey),
    [meta.examples, spaceKey],
  );

  function selectSpace(nextKey: string) {
    const next = meta.spaces.find((s) => s.key === nextKey);
    if (!next) return;
    setSpaceKey(nextKey);
    setBudget(next.budgetDefault);
    setOwned((prev) => prev.filter((k) => next.ownedOptions.some((o) => o.key === k)));
    // Keep the shelf the reader is looking at; jumping domains mid-scroll
    // would hide the room they just picked.
    if (domain !== "All" && next.domain !== domain) setDomain(next.domain);
  }

  function toggleOwned(key: string) {
    setOwned((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function build(
    overrides?: Partial<InitialInput>,
    options?: { keepTier?: boolean; scroll?: boolean; applyingStyle?: string },
  ) {
    const requestId = ++buildSeq.current;
    const nextSpace = overrides?.space ?? spaceKey;
    const nextBudget = overrides?.budget ?? budget;
    const nextOwned = overrides?.owned ?? owned;
    const nextStyle = overrides?.style ?? style;
    const nextTier = options?.keepTier ? tierKey : "value";

    setLoading(true);
    if (options?.applyingStyle) setApplyingStyle(options.applyingStyle);
    setError(null);
    try {
      const res = await fetch("/api/setups/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          space: nextSpace,
          budget: nextBudget,
          owned: nextOwned,
          style: nextStyle,
        }),
      });
      const json = (await res.json()) as
        | { ok: true; setup: SetupBuildResult }
        | { ok: false; error?: string };
      if (requestId !== buildSeq.current) return;
      if (!res.ok || !json.ok) {
        throw new Error(
          ("error" in json && json.error) ||
            "The setup engine could not build this right now. Nothing has been substituted.",
        );
      }

      setSetup(json.setup);
      setTierKey(nextTier);
      const nextLast: InitialInput = {
        space: nextSpace,
        budget: nextBudget,
        owned: nextOwned,
        style: nextStyle,
        tier: nextTier,
      };
      setLastBuilt(nextLast);
      const params = buildParams(nextSpace, nextBudget, nextOwned, nextStyle);
      setShareParams(params);
      window.history.replaceState(null, "", `/setups?${params.toString()}`);
      if (options?.scroll !== false) {
        window.setTimeout(() => {
          resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          // Keyboard and screen-reader users need the focus to travel with the
          // scroll, otherwise the next Tab lands back in the builder.
          resultsHeadingRef.current?.focus({ preventScroll: true });
        }, 80);
      }
    } catch (err) {
      if (requestId !== buildSeq.current) return;
      setError((err as Error).message || "Something went wrong building this setup.");
    } finally {
      if (requestId === buildSeq.current) {
        setLoading(false);
        setApplyingStyle(null);
      }
    }
  }

  function chooseStyle(nextStyle: string) {
    if (nextStyle === style) return;
    setStyle(nextStyle);
    // Re-rank the build that is on screen straight away, preserving the tier
    // the reader was looking at. Unsaved budget/space edits are left untouched
    // until they press Generate.
    if (setup && lastBuilt) {
      void build(
        {
          space: lastBuilt.space,
          budget: lastBuilt.budget,
          owned: lastBuilt.owned,
          style: nextStyle,
        },
        { keepTier: true, scroll: false, applyingStyle: nextStyle },
      );
    }
  }

  function applyTemplate(t: SetupMeta["examples"][number]) {
    const space = meta.spaces.find((s) => s.key === t.space);
    if (!space) return;
    const nextOwned: string[] = [];
    setSpaceKey(t.space);
    setBudget(t.budget);
    setStyle(t.style);
    setOwned(nextOwned);
    setDomain(space.domain);
    void build({ space: t.space, budget: t.budget, owned: nextOwned, style: t.style });
  }

  const shownBudget = Math.min(
    Math.max(budget, activeSpace.budgetMin),
    activeSpace.budgetMax,
  );

  return (
    <>
      <div
        id="setup-builder"
        className="scroll-mt-24 overflow-hidden rounded-lg border border-hairline bg-card shadow-lift"
      >
        {/* Builder head — one line, because the masthead already made the promise. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline bg-subtle px-4 py-3 sm:px-5">
          <h2 className="text-[16px] font-extrabold tracking-[-0.02em] text-headline">
            Build your setup
          </h2>
          <p className="text-[12.5px] font-semibold text-secondary">
            No account, no saved draft. Priced at request time.
          </p>
        </div>

        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.08fr_0.92fr] lg:gap-5">
          {/* ── 1 · Space ─────────────────────────────────────────────── */}
          <section aria-labelledby="setup-step-space" className="min-w-0">
            <StepHead
              id="setup-step-space"
              n={1}
              title="Pick a space"
              hint={`${visibleSpaces.length} of ${meta.spaces.length} blueprints shown`}
            />

            <div
              role="group"
              aria-label="Filter rooms by domain"
              className="mt-2.5 flex gap-1 overflow-x-auto pb-1"
            >
              {domains.map((d) => {
                const on = domain === d;
                const count =
                  d === "All"
                    ? meta.spaces.length
                    : meta.spaces.filter((s) => s.domain === d).length;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDomain(d)}
                    className={cn(
                      "setup-focus inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-btn border px-2.5 text-[12.5px] font-bold transition-colors",
                      on
                        ? "border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                        : "border-hairline bg-card text-secondary hover:border-hairline-strong hover:text-headline",
                    )}
                  >
                    {d}
                    <span className="tabular text-[12px] font-semibold text-secondary">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* One swipeable rail on a phone, a full grid from lg up so nothing
                is hidden behind a scroll the reader cannot see. */}
            <div
              role="group"
              aria-label="Rooms"
              className="setup-rail -mx-1 mt-2 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0 xl:grid-cols-5"
            >
              {visibleSpaces.map((s) => {
                const Icon = SPACE_ICONS[s.icon] ?? Sparkles;
                const selected = s.key === spaceKey;
                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectSpace(s.key)}
                    className={cn(
                      "setup-focus group relative w-[124px] shrink-0 snap-start overflow-hidden rounded-card border text-left transition-colors lg:w-auto",
                      selected
                        ? "border-[var(--dw-green-main)] bg-[var(--dw-green-surface)]"
                        : "border-hairline bg-card hover:border-hairline-strong",
                    )}
                  >
                    <span className="relative block h-[54px] w-full overflow-hidden bg-elevated lg:h-[60px]">
                      <Image
                        src={s.image}
                        alt=""
                        fill
                        sizes="(max-width: 1024px) 124px, 160px"
                        className="object-cover"
                      />
                      {selected && (
                        <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-xs bg-[#067049] text-[#f2fbf6]">
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span className="flex items-start gap-1.5 px-2 pt-1.5">
                      <Icon
                        aria-hidden="true"
                        className="mt-[1px] h-3.5 w-3.5 shrink-0 text-[var(--dw-green-main)]"
                      />
                      <span className="line-clamp-2 min-h-[32px] min-w-0 flex-1 text-[12.5px] font-extrabold leading-tight text-headline">
                        {s.title}
                      </span>
                    </span>
                    <span className="tabular block px-2 pb-1.5 pt-0.5 text-[12px] font-semibold text-secondary">
                      from {formatCompactINR(s.budgetMin)}
                    </span>
                  </button>
                );
              })}
            </div>

            {roomPresets.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-bold uppercase tracking-[0.1em] text-secondary">
                  Presets
                </span>
                {roomPresets.map((t) => (
                  <button
                    key={t.slug}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    disabled={loading}
                    title={t.blurb}
                    className="setup-focus inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-btn border border-hairline bg-subtle px-2.5 text-[12.5px] font-bold text-secondary transition-colors hover:border-[var(--dw-green-border)] hover:text-headline disabled:opacity-50"
                  >
                    {t.title}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* ── 2 · Budget, then the optional refinements ─────────────── */}
          <div className="flex min-w-0 flex-col gap-4">
            <section aria-labelledby="setup-step-budget" className="min-w-0">
              <StepHead
                id="setup-step-budget"
                n={2}
                title="Set your total budget"
                hint="What you already own is deducted in step 3, not here."
              />

              <div className="mt-2.5 rounded-card border border-hairline bg-subtle p-3.5">
                <div className="flex items-end justify-between gap-3">
                  <label
                    htmlFor="setup-budget"
                    className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-secondary"
                  >
                    Your ceiling
                  </label>
                  <span className="text-[12px] font-semibold text-secondary">
                    {activeSpace.domain} · all tracked stores
                  </span>
                </div>
                <output
                  htmlFor="setup-budget"
                  className="tabular mt-1 block text-[30px] font-extrabold leading-none tracking-[-0.03em] text-headline"
                >
                  {formatINR(shownBudget)}
                </output>

                <input
                  id="setup-budget"
                  type="range"
                  min={activeSpace.budgetMin}
                  max={activeSpace.budgetMax}
                  step={step}
                  value={shownBudget}
                  aria-valuetext={`${formatINR(shownBudget)} of ${formatINR(activeSpace.budgetMax)}`}
                  aria-describedby="setup-budget-hint"
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="setup-range setup-range-lg mt-3 w-full"
                  style={{ "--pct": `${Math.max(0, Math.min(100, budgetPct))}%` } as React.CSSProperties}
                />
                <div className="tabular mt-1 flex justify-between text-[12px] font-semibold text-secondary">
                  <span>{formatCompactINR(activeSpace.budgetMin)}</span>
                  <span>{formatCompactINR(activeSpace.budgetMax)}</span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {options.map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={Math.abs(shownBudget - v) < step}
                      onClick={() => setBudget(v)}
                      className={cn(
                        "setup-focus tabular min-h-[40px] rounded-btn border px-3 text-[13px] font-extrabold transition-colors",
                        Math.abs(shownBudget - v) < step
                          ? "border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                          : "border-hairline bg-card text-secondary hover:border-hairline-strong hover:text-headline",
                      )}
                    >
                      {formatCompactINR(v)}
                    </button>
                  ))}
                </div>
                <p id="setup-budget-hint" className="mt-2.5 text-[12px] leading-relaxed text-secondary">
                  Saver aims below this number, best value at it, step up around 1.35×. Exact
                  totals are shown before you click anything.
                </p>
              </div>
            </section>

            {/* ── 3 + 4 · Optional refinements, folded ────────────────── */}
            <div className="rounded-card border border-hairline bg-subtle">
              <button
                type="button"
                aria-expanded={refineOpen}
                aria-controls="setup-refinements"
                onClick={() => setRefineOpen((v) => !v)}
                className="setup-focus flex min-h-[52px] w-full items-center justify-between gap-3 rounded-card px-3.5 py-2.5 text-left"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SlidersHorizontal
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-extrabold text-headline">
                      Already own something? Pick a look?
                    </span>
                    <span className="block truncate text-[12px] font-semibold text-secondary">
                      {owned.length === 0
                        ? "Nothing owned"
                        : `${owned.length} owned ${owned.length === 1 ? "item" : "items"}`}{" "}
                      · {styleLabel}
                    </span>
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "h-4 w-4 shrink-0 text-secondary transition-transform",
                    refineOpen && "rotate-180",
                  )}
                />
              </button>

              <div
                id="setup-refinements"
                hidden={!refineOpen}
                className="border-t border-hairline-soft px-3.5 pb-3.5 pt-3"
              >
                <section aria-labelledby="setup-step-owned">
                  <StepHead
                    id="setup-step-owned"
                    n={3}
                    title="What do you already own?"
                    hint="Those slots are removed and their share is spread across the rest."
                  />
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {activeSpace.ownedOptions.map((o) => {
                      const on = owned.includes(o.key);
                      return (
                        <button
                          key={o.key}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleOwned(o.key)}
                          className={cn(
                            "setup-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-btn border px-2.5 text-[12.5px] font-bold transition-colors",
                            on
                              ? "border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                              : "border-hairline bg-card text-secondary hover:border-hairline-strong hover:text-headline",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "grid h-4 w-4 shrink-0 place-items-center rounded-xs border",
                              on
                                ? "border-transparent bg-[#067049] text-[#f2fbf6]"
                                : "border-hairline-strong",
                            )}
                          >
                            {on && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-btn border border-hairline-soft bg-card px-2.5 py-2">
                    <span className="text-[12px] leading-snug text-secondary">
                      {owned.length === 0
                        ? "None selected — we will price every slot."
                        : `${owned.length} ${owned.length === 1 ? "item" : "items"} kept out of the build.`}
                    </span>
                    {owned.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOwned([])}
                        className="setup-focus inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-btn px-2 text-[12px] font-extrabold text-[var(--dw-green-main)] hover:bg-[var(--dw-green-surface)]"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" /> Reset
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-secondary">
                    We do not put a rupee value on what you already own. We never knew its price,
                    and inventing one would make the savings line look better than it is.
                  </p>
                </section>

                <section aria-labelledby="setup-step-style" className="mt-4">
                  <StepHead
                    id="setup-step-style"
                    n={4}
                    title="Pick a design direction"
                    hint={
                      setup
                        ? "Tap a look — the build on screen re-ranks instantly."
                        : "Shown as a palette, never as a fake product photo."
                    }
                  />
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {meta.styles.map((s) => {
                      const on = s.key === style;
                      const preview = STYLE_PREVIEWS[s.key] ?? STYLE_PREVIEWS.no_preference;
                      const applying = applyingStyle === s.key;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          aria-pressed={on}
                          aria-busy={applying}
                          aria-label={`${s.label} — ${s.description}`}
                          onClick={() => chooseStyle(s.key)}
                          className={cn(
                            "setup-focus group relative overflow-hidden rounded-card border p-1.5 text-left transition-colors",
                            on
                              ? "border-[var(--dw-green-main)] bg-[var(--dw-green-surface)]"
                              : "border-hairline bg-card hover:border-hairline-strong",
                          )}
                        >
                          <span className="relative block">
                            <StyleRoomPreview styleKey={s.key} />
                            {on && (
                              <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-xs bg-[#067049] text-[#f2fbf6]">
                                <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
                              </span>
                            )}
                            {applying && (
                              <span className="absolute inset-0 grid place-items-center rounded-sm bg-[rgba(7,37,28,0.6)]">
                                <Loader2 className="h-4 w-4 animate-spin text-white" />
                              </span>
                            )}
                          </span>
                          <span className="mt-1.5 block px-0.5 text-[12.5px] font-extrabold leading-tight text-headline">
                            {s.label}
                          </span>
                          <span className="mt-0.5 block px-0.5 text-[12px] leading-snug text-secondary">
                            {on ? "Selected · " : ""}
                            {preview.caption}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-secondary">
                    The look only breaks ties between products that already fit the budget and the
                    deal evidence. It can never outrank a bad price.
                  </p>
                </section>
              </div>
            </div>
          </div>
        </div>

        {/* Generate */}
        <div className="flex flex-col gap-3 border-t border-hairline bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-[12.5px] leading-relaxed text-secondary">
            <span className="font-extrabold text-headline">Free, no sign-in.</span>{" "}
            {setup
              ? `${setup.catalogueSize.toLocaleString("en-IN")} tracked listings searched for this build.`
              : "Recomposed from current observations each time you generate."}
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            {configDirty && (
              <span
                role="status"
                className="text-center text-[12.5px] font-bold setup-wait-ink"
              >
                Selections changed
              </span>
            )}
            <button
              type="button"
              id="generate-setup-btn"
              onClick={() => void build()}
              disabled={loading}
              aria-busy={loading}
              className="btn-cta inline-flex h-12 min-w-[250px] items-center justify-center gap-2 rounded-btn px-5 text-[14px] font-extrabold"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Composing from real prices…
                </>
              ) : (
                <>
                  <GeminiIcon className="h-4 w-4" />
                  Generate setup
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-card border border-[var(--verdict-avoid)]/40 bg-[var(--verdict-avoid)]/[0.07] px-4 py-3"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--verdict-avoid)]"
          />
          <div className="min-w-0">
            <div className="text-[13.5px] font-extrabold text-[var(--verdict-avoid)]">
              Couldn&apos;t build this setup
            </div>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-body">{error}</p>
            <button
              type="button"
              onClick={() => void build()}
              className="setup-focus mt-2 inline-flex min-h-[40px] items-center rounded-btn border border-[var(--verdict-avoid)]/40 px-3 text-[12.5px] font-extrabold text-[var(--verdict-avoid)] hover:bg-[var(--verdict-avoid)]/10"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      <div ref={resultsRef} className="scroll-mt-24">
        {setup ? (
          <div className="mt-7">
            <SetupResults
              setup={setup}
              tierKey={tierKey}
              onTierChange={setTierKey}
              configDirty={configDirty}
              shareUrl={shareUrl}
              headingRef={resultsHeadingRef}
            />
          </div>
        ) : (
          <div className="mt-7 rounded-card border border-dashed border-hairline-strong bg-subtle p-8 text-center">
            <Sparkles
              aria-hidden="true"
              className="mx-auto h-6 w-6 text-[var(--dw-green-main)]"
            />
            <h3 className="mt-2 text-[16px] font-extrabold text-headline">
              Your setup will appear here
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-secondary">
              Pick a space and budget above, then generate. If the tracked catalogue cannot fill a
              slot, you will see the gap and the reason — never a placeholder product.
            </p>
          </div>
        )}
      </div>

      <details className="group mt-6 rounded-card border border-hairline bg-card">
        <summary className="setup-focus flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 rounded-card px-4 py-3 text-[13.5px] font-extrabold text-headline marker:hidden">
          <span className="inline-flex items-center gap-2">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-[var(--dw-green-main)]" />
            How a setup is selected — the short, honest version
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-secondary transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="border-t border-hairline-soft px-4 py-4 text-[13px] leading-relaxed text-secondary">
          <p>
            Each slot gets a target spend derived from its share of the blueprint. We collect every
            tracked listing that matches the slot and falls inside that slot&apos;s price envelope,
            then rank candidates by budget fit (45%), the same deal score used on product pages
            (35%), style affinity (10%) and price evidence (10%). Ties go to the cheaper listing,
            then the older listing id, so the same inputs always produce the same setup.
          </p>
          <p className="mt-2">
            Nothing is persisted per visitor. A shared link re-runs the composition against the
            catalogue as it exists when the next person opens it, which is why a price can differ
            from the one in a screenshot.
          </p>
        </div>
      </details>
    </>
  );
}

function buildParams(space: string, budget: number, owned: string[], style: string): URLSearchParams {
  const p = new URLSearchParams({ space, budget: String(Math.round(budget)) });
  if (owned.length) p.set("owned", owned.join(","));
  if (style && style !== "no_preference") p.set("style", style);
  return p;
}

function StepHead({
  id,
  n,
  title,
  hint,
}: {
  id: string;
  n: number;
  title: string;
  hint: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="tabular grid h-5 w-5 shrink-0 place-items-center rounded-xs bg-[var(--dw-green-surface)] text-[12px] font-extrabold text-[var(--dw-green-main)] ring-1 ring-[var(--dw-green-border)]"
        >
          {n}
        </span>
        <h3 id={id} className="text-[14px] font-extrabold tracking-[-0.01em] text-headline">
          {title}
        </h3>
      </div>
      <p className="mt-0.5 pl-7 text-[12px] leading-snug text-secondary">{hint}</p>
    </div>
  );
}