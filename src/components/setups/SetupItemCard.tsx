"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock3,
  Database,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import type { SetupItem } from "@/lib/setups/engine";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { PriceSpark } from "@/components/ui/PriceSpark";
import { StoreLogo } from "@/components/ui/StoreLogo";
import { cn, formatINR } from "@/lib/utils";
import { SetupAlternatives } from "./SetupAlternatives";
import { VERDICT_LABEL, VERDICT_STYLE, recordDate } from "./verdict";

export function SetupItemCard({
  item,
  defaultItem,
  swapped = false,
  swapError = null,
  onSwap,
  onReset,
}: {
  item: SetupItem;
  /** The engine's own pick for this slot, used to offer a restore. */
  defaultItem?: SetupItem;
  swapped?: boolean;
  swapError?: string | null;
  onSwap?: (listingId: string) => void;
  onReset?: () => void;
}) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-card border border-hairline bg-card shadow-card transition-colors hover:border-hairline-strong">
      <div className="relative aspect-[4/3] overflow-hidden bg-subtle">
        <ProductThumb
          imageUrl={item.imageUrl}
          alt={item.title}
          merchant={item.merchant}
          sizes="(max-width: 640px) 50vw, (max-width: 1100px) 33vw, 300px"
          padding="p-4"
          imageClassName="transition-transform duration-500 group-hover:scale-[1.03]"
        />

        <span className="absolute left-2.5 top-2.5 inline-flex max-w-[calc(100%-5.5rem)] items-center gap-1 truncate rounded-sm border border-hairline bg-card px-2 py-1 text-[12px] font-extrabold uppercase tracking-[0.04em] text-secondary">
          {item.phase === 1 ? "Phase 1" : "Phase 2"} · {item.slotLabel}
        </span>

        <span
          className={cn(
            "absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[12px] font-extrabold",
            VERDICT_STYLE[item.verdict],
          )}
        >
          {VERDICT_LABEL[item.verdict]}
          {item.score !== null && (
            <span className="tabular border-l border-hairline pl-1.5">{item.score}</span>
          )}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-3.5 sm:p-4">
        <Link
          href={`/product/${item.slug}`}
          className="setup-focus line-clamp-2 rounded-xs text-[14px] font-extrabold leading-snug tracking-[-0.01em] text-headline transition-colors hover:text-[var(--dw-green-main)]"
        >
          {item.title}
        </Link>

        {swapped && (
          <span className="mt-1.5 inline-flex w-fit items-center rounded-xs border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-2 py-0.5 text-[12px] font-extrabold uppercase tracking-[0.04em] text-[var(--dw-green-main)]">
            Customised pick
          </span>
        )}

        {/* Why this pick. Not clamped: the reason is the point of the card. */}
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-body">{item.rationale}</p>

        {item.priceCaution && (
          <p className="setup-note-avoid mt-2.5 flex items-start gap-1.5 rounded-card border px-2.5 py-2 text-[12px] font-semibold leading-relaxed text-[var(--verdict-avoid)]">
            <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>{item.priceCaution}</span>
          </p>
        )}

        <div className="mt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="tabular text-[21px] font-extrabold leading-none text-headline">
              {formatINR(item.price)}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px]">
              {item.mrp ? (
                <>
                  <span className="tabular text-secondary line-through">
                    {formatINR(item.mrp)}
                  </span>
                  <span className="font-extrabold text-[var(--dw-green-main)]">
                    {item.discountPct}% below MRP
                  </span>
                </>
              ) : (
                <span className="font-semibold text-secondary">No MRP recorded</span>
              )}
            </div>
          </div>
          <PriceSpark series={item.spark} width={72} height={26} />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] font-semibold text-secondary">
          <span className="inline-flex items-center gap-1">
            <Database aria-hidden="true" className="h-3.5 w-3.5" />
            {item.observationCount} recorded {item.observationCount === 1 ? "price" : "prices"}
          </span>
          {item.historicalLow !== null && (
            <>
              <span aria-hidden="true" className="text-hairline-strong">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <TrendingDown aria-hidden="true" className="h-3.5 w-3.5" />
                low {formatINR(item.historicalLow)}
              </span>
            </>
          )}
        </div>

        {/* The date, not a countdown. Every price on this site carries one. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold text-secondary">
          <span className="inline-flex items-center gap-1">
            <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
            recorded {recordDate(item.observedAt)}
          </span>
          {!item.sufficientHistory && (
            <span className="setup-verdict-wait inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-[12px] font-bold">
              <Sparkles aria-hidden="true" className="h-3 w-3" /> thin history
            </span>
          )}
        </div>

        {defaultItem && onSwap && onReset ? (
          <SetupAlternatives
            item={item}
            defaultItem={defaultItem}
            swapped={swapped}
            error={swapError}
            onSwap={onSwap}
            onReset={onReset}
          />
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-hairline-soft pt-3">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-secondary">
            <StoreLogo merchant={item.merchant} size={16} />
            <span className="truncate">{item.merchantName}</span>
          </span>
          <a
            href={item.affiliateUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="setup-focus inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-btn px-2 text-[12.5px] font-extrabold text-[var(--dw-green-main)] transition-colors hover:bg-[var(--dw-green-surface)]"
          >
            Check price
            <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="sr-only">for {item.title} at {item.merchantName} (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </article>
  );
}