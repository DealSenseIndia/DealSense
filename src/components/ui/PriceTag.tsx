import type { ReactNode } from "react";
import { cn, formatINR } from "@/lib/utils";
import { Ago } from "@/components/ui/Ago";

/**
 * The Shelf Tape signature: a die-cut retail tag.
 *
 * It exists because a bare number on a screen tells you nothing about whether
 * the number is worth trusting. This one carries the price, the recorded low and
 * the date that low was seen, the store it came from, and the last time a store
 * was actually read. Every value is a real observation from the database — when
 * one is missing the tag says so in words instead of showing a dash, a zero or a
 * plausible-looking filler.
 *
 * Server-safe: pass a pre-computed `checkedLabel` from a request-rendered page.
 * The `checkedAt` fallback formats at render time and is only for surfaces that
 * are already rendering fresh.
 */

export interface PriceTagProps {
  /** The price we last recorded for this product. */
  price: number | null | undefined;
  /** Recorded low. `at` is optional: a low we know the price of but not the date
      of still gets shown, without us inventing a date to go with it. */
  low?: { price: number; at?: number | null } | null;
  /** List price, already sanity-checked by the caller. */
  mrp?: number | null;
  /** Percentage off the MRP, already computed. Only show it when it is real. */
  discount?: number | null;
  /** Store the price belongs to. */
  merchantName?: string | null;
  /** When a store was last read for this listing. */
  checkedAt?: number | null;
  /** Pre-formatted freshness string, e.g. "checked 4m ago". Wins over checkedAt. */
  checkedLabel?: string | null;
  size?: "sm" | "md";
  className?: string;
}

/** "12 Mar 2026" — a date a person can check, not a relative shrug. */
function recordDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function PriceTag({
  price,
  low,
  mrp,
  discount,
  merchantName,
  checkedAt,
  checkedLabel,
  size = "md",
  className,
}: PriceTagProps) {
  const md = size === "md";
  const hasPrice = typeof price === "number" && Number.isFinite(price) && price > 0;
  const freshness: ReactNode =
    checkedLabel ??
    (checkedAt ? (
      <>
        Checked <Ago ts={checkedAt} />
      </>
    ) : null);
  const struck =
    typeof mrp === "number" && Number.isFinite(mrp) && hasPrice && mrp > (price as number);

  /**
   * When today's price sits on the recorded floor, repeating the same figure
   * twice reads like a bug — and the paise-level difference between the two
   * rows looks like an error. Say what is true instead: it is at its low.
   * A dated low still shows its number and its date, because the date is the
   * information.
   */
  const atLow =
    hasPrice &&
    !!low &&
    Number.isFinite(low.price) &&
    low.price > 0 &&
    (price as number) <= low.price * 1.005;
  const lowIsLevel = atLow && typeof low?.at !== "number";

  return (
    <div
      className={cn(
        "tag-stock min-w-0",
        md ? "px-[15px] pb-[11px] pt-[13px] pl-[24px]" : "px-[11px] pb-1.5 pt-2 pl-[19px]",
        className,
      )}
    >
      <span aria-hidden className="tag-string" />
      <span aria-hidden className="tag-hole" />

      <dl className="m-0">
        <div className="flex items-baseline gap-[6px]">
          <dt
            className={cn(
              "font-semibold uppercase leading-none tracking-[0.09em] text-[var(--text-secondary)]",
              md ? "text-[9.5px]" : "text-[8.5px]",
            )}
          >
            Now
          </dt>
          <dd
            className={cn(
              "tabular font-extrabold leading-none text-[var(--dw-green-bot)]",
              md ? "text-[21px]" : "text-[15px]",
            )}
          >
            {hasPrice ? formatINR(price) : "No price recorded"}
          </dd>
          {struck && discount && discount > 0 ? (
            <>
              <dd className={cn("tabular leading-none text-[var(--text-muted)] line-through", md ? "text-[12px]" : "text-[10px]")}>
                {formatINR(mrp)}
              </dd>
              <dd
                className={cn(
                  "shrink-0 rounded-[3px] border border-[var(--dw-green-border)] bg-[var(--bg-card)] font-extrabold uppercase leading-none tracking-[0.02em] text-[var(--dw-green-bot)]",
                  md ? "px-[5px] py-[3px] text-[10px]" : "px-1 py-[2px] text-[8.5px]",
                )}
              >
                {discount}% off
              </dd>
            </>
          ) : null}
        </div>

        <div className={cn("flex flex-wrap items-baseline gap-x-[6px]", md ? "mt-[9px]" : "mt-1")}>
          <dt
            className={cn(
              "font-semibold uppercase leading-none tracking-[0.09em] text-[var(--text-secondary)]",
              md ? "text-[9.5px]" : "text-[8.5px]",
            )}
          >
            Low
          </dt>
          {low && Number.isFinite(low.price) && low.price > 0 ? (
            <>
              {lowIsLevel ? (
                <dd
                  className={cn(
                    "font-bold uppercase leading-none tracking-[0.06em] text-[var(--dw-green-bot)]",
                    md ? "text-[11px]" : "text-[9.5px]",
                  )}
                >
                  At its low
                </dd>
              ) : (
              <dd className={cn("tabular font-bold leading-none text-[var(--text-headline)]", md ? "text-[14px]" : "text-[11.5px]")}>
                {formatINR(low.price)}
              </dd>
              )}
              {typeof low.at === "number" ? (
                <dd
                  className={cn(
                    "leading-none text-[var(--text-muted)]",
                    md ? "text-[11px]" : "text-[9.5px]",
                  )}
                >
                  on {recordDate(low.at)}
                </dd>
              ) : null}
            </>
          ) : (
            <dd
              className={cn(
                "leading-tight text-[var(--text-muted)]",
                md ? "text-[11.5px]" : "text-[9.5px]",
              )}
            >
              Not recorded yet
            </dd>
          )}
        </div>

        {(merchantName || freshness) && (
          <div
            className={cn(
              "flex flex-wrap items-center gap-x-[6px] leading-tight text-[var(--text-secondary)]",
              md ? "mt-[8px] text-[11px]" : "mt-1 text-[9.5px]",
            )}
          >
            {merchantName ? <span>{merchantName}</span> : null}
            {merchantName && freshness ? (
              <span aria-hidden className="text-[var(--border-strong)]">
                ·
              </span>
            ) : null}
            {freshness ? <span>{freshness}</span> : null}
          </div>
        )}
      </dl>
    </div>
  );
}
