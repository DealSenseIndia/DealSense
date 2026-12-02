"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronDown, Layers, RotateCcw } from "lucide-react";
import type { SetupAlternative, SetupItem } from "@/lib/setups/engine";
import { cn, formatINR } from "@/lib/utils";
import { VERDICT_LABEL, VERDICT_STYLE, recordDate } from "./verdict";

type Part = SetupItem | SetupAlternative;

function deltaLabel(part: Part, current: Part): string {
  const delta = Math.round(part.price - current.price);
  if (delta === 0) return "same price";
  return delta < 0
    ? `${formatINR(Math.abs(delta))} less than the current pick`
    : `${formatINR(delta)} more than the current pick`;
}

/**
 * "Other tracked options" for one filled slot.
 *
 * The comparison uses only fields the builder already recorded: the store's
 * price, the same verdict as the product page, the recorded low and median,
 * and the date of the newest point. With one genuine candidate the panel says
 * so instead of padding a shortlist.
 */
export function SetupAlternatives({
  item,
  defaultItem,
  swapped,
  error,
  onSwap,
  onReset,
}: {
  item: SetupItem;
  defaultItem: SetupItem;
  swapped: boolean;
  error: string | null;
  onSwap: (listingId: string) => void;
  onReset: () => void;
}) {
  const alternatives = item.alternatives.filter((a) => a.listingId !== item.listingId);
  const otherCount = alternatives.length + (swapped ? 1 : 0);

  if (!swapped && otherCount === 0) {
    return (
      <p className="mt-3 flex items-start gap-1.5 rounded-card border border-hairline-soft bg-subtle px-2.5 py-2 text-[12px] font-semibold leading-relaxed text-secondary">
        <Layers aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
        Only one tracked listing fits this slot at this tier and budget — no alternatives to compare.
      </p>
    );
  }

  const rows: { part: Part; label: string; isCurrent: boolean }[] = [
    { part: item, label: "Current pick", isCurrent: true },
    ...(swapped ? [{ part: defaultItem, label: "Recommended", isCurrent: false }] : []),
    ...alternatives.map((a) => ({ part: a, label: "Option", isCurrent: false })),
  ];

  return (
    <details className="group mt-3 rounded-card border border-hairline-soft bg-subtle">
      <summary className="setup-focus flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-card px-2.5 py-2 text-[12.5px] font-extrabold text-secondary marker:hidden hover:text-headline">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Layers aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--dw-green-main)]" />
          {otherCount === 1 ? "1 other tracked option" : `${otherCount} other tracked options`}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-secondary transition-transform group-open:rotate-180"
        />
      </summary>

      <div className="border-t border-hairline-soft px-2.5 py-2.5">
        {swapped && (
          <button
            type="button"
            onClick={onReset}
            className="setup-focus mb-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-btn border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-3 text-[12.5px] font-extrabold text-[var(--dw-green-main)] hover:bg-elevated"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
            Restore the recommended pick
          </button>
        )}

        <ul className="space-y-2">
          {rows.map((row) => (
            <li
              key={`${row.label}-${row.part.listingId}`}
              className={cn(
                "rounded-card border bg-card px-2.5 py-2.5",
                row.isCurrent ? "border-[var(--dw-green-border)]" : "border-hairline",
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "rounded-xs border px-1.5 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.03em]",
                    row.isCurrent
                      ? "border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                      : "border-hairline bg-subtle text-secondary",
                  )}
                >
                  {row.label}
                </span>
                <span
                  className={cn(
                    "rounded-xs border px-1.5 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.03em]",
                    VERDICT_STYLE[row.part.verdict],
                  )}
                >
                  {VERDICT_LABEL[row.part.verdict]}
                </span>
                <span className="tabular ml-auto text-[14px] font-extrabold text-headline">
                  {formatINR(row.part.price)}
                </span>
              </div>

              {!row.isCurrent ? (
                <div
                  className={cn(
                    "mt-1 text-[12px] font-bold",
                    row.part.price < item.price
                      ? "text-[var(--dw-green-main)]"
                      : "text-secondary",
                  )}
                >
                  {deltaLabel(row.part, item)}
                </div>
              ) : null}

              <div className="mt-1 line-clamp-2 text-[12.5px] font-bold leading-snug text-headline">
                {row.part.title}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] font-semibold text-secondary">
                <span>
                  low{" "}
                  {row.part.historicalLow !== null ? formatINR(row.part.historicalLow) : "—"}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  median{" "}
                  {row.part.historicalMedian !== null
                    ? formatINR(row.part.historicalMedian)
                    : "—"}
                </span>
                <span aria-hidden="true">·</span>
                <span>recorded {recordDate(row.part.observedAt)}</span>
                <span aria-hidden="true">·</span>
                <span>{row.part.observationCount} points</span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/product/${row.part.slug}`}
                  className="setup-focus inline-flex min-h-[44px] items-center gap-1 rounded-btn px-1.5 text-[12px] font-extrabold text-[var(--dw-green-main)] hover:underline"
                >
                  Price history
                  <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  <span className="sr-only">for {row.part.title}</span>
                </Link>
                {row.isCurrent ? (
                  <span className="text-[12px] font-bold text-secondary">In the build</span>
                ) : row.label === "Recommended" ? (
                  <button
                    type="button"
                    onClick={onReset}
                    className="setup-focus inline-flex min-h-[44px] items-center rounded-btn border border-hairline bg-card px-2.5 text-[12px] font-extrabold text-secondary hover:border-hairline-strong hover:text-headline"
                  >
                    Restore
                    <span className="sr-only"> the recommended pick for {item.slotLabel}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSwap(row.part.listingId)}
                    className="setup-focus inline-flex min-h-[44px] items-center rounded-btn border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-2.5 text-[12px] font-extrabold text-[var(--dw-green-main)] hover:bg-elevated"
                  >
                    Swap in
                    <span className="sr-only"> {row.part.title} for {item.slotLabel}</span>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        {error && (
          <p
            role="status"
            aria-live="polite"
            className="setup-note-wait setup-wait-ink mt-2 rounded-card border px-2.5 py-2 text-[12px] font-semibold leading-relaxed"
          >
            {error}
          </p>
        )}

        <p className="mt-2 text-[12px] leading-relaxed text-secondary">
          Swaps use recorded prices, never estimates. A combination the parts cannot support is
          refused with the reason.
        </p>
      </div>
    </details>
  );
}