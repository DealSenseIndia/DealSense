"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Copy,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  X,
} from "lucide-react";
import type { SetupTierResult } from "@/lib/setups/engine";
import { StoreLogo } from "@/components/ui/StoreLogo";
import { formatINR } from "@/lib/utils";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

export function SetupBundleModal({
  open,
  onClose,
  tier,
  spaceTitle,
  shareUrl,
}: {
  open: boolean;
  onClose: () => void;
  tier: SetupTierResult;
  spaceTitle: string;
  shareUrl: string;
}) {
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  /**
   * `onClose` is a fresh closure on every parent render. Keeping it in a ref
   * lets the focus effect depend on `open` alone — otherwise every keystroke
   * in the builder would re-run the trap and yank focus back to the header.
   */
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active ? panel.contains(active) : false;
      if (e.shiftKey && (!inside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      restoreRef.current?.focus?.();
    };
  }, [open]);

  const groups = useMemo(() => {
    const map = new Map<string, { merchantName: string; items: SetupTierResult["items"] }>();
    for (const item of tier.items) {
      const g = map.get(item.merchant) ?? { merchantName: item.merchantName, items: [] };
      g.items.push(item);
      map.set(item.merchant, g);
    }
    return [...map.entries()];
  }, [tier.items]);

  if (!open) return null;

  const whatsappText = `${spaceTitle} — ${tier.label} at ${formatINR(tier.totalPrice)}. ${tier.items.length} price-verified picks from DealSense: ${shareUrl}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard denied — the URL stays visible and selectable in the footer.
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-end bg-[rgba(7,37,28,0.62)] p-0 sm:place-items-center sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bundle-title"
        aria-describedby="bundle-desc"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg border border-hairline bg-card shadow-pop sm:rounded-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--dw-green-main)]">
              <ShoppingBag aria-hidden="true" className="h-4 w-4" /> Multi-store bundle
            </span>
            <h3
              id="bundle-title"
              className="mt-1 text-[18px] font-extrabold leading-tight tracking-[-0.02em] text-headline"
            >
              {spaceTitle} · {tier.label}
            </h3>
            <p id="bundle-desc" className="mt-1 text-[12.5px] leading-snug text-secondary">
              {tier.items.length} picks across {groups.length}{" "}
              {groups.length === 1 ? "store" : "stores"}. Each row opens its own tracked store link —
              one at a time, because browsers block a burst of new tabs.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close bundle"
            className="setup-focus grid h-11 w-11 shrink-0 place-items-center rounded-btn border border-hairline text-secondary transition-colors hover:bg-elevated hover:text-headline"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-hairline border-b border-hairline bg-subtle">
          <Stat label="Total" value={formatINR(tier.totalPrice)} accent />
          <Stat label="Listed MRP" value={tier.totalMrp ? formatINR(tier.totalMrp) : "—"} />
          <Stat
            label="Below MRP"
            value={tier.savingsVsMrp ? formatINR(tier.savingsVsMrp) : "—"}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {groups.map(([merchant, group]) => (
            <div key={merchant} className="mb-5 last:mb-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <StoreLogo merchant={merchant} size={18} />
                <span className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-secondary">
                  {group.merchantName}
                </span>
                <span className="tabular rounded-xs border border-hairline bg-elevated px-2 py-0.5 text-[12px] font-bold text-secondary">
                  {group.items.length} {group.items.length === 1 ? "item" : "items"}
                </span>
              </div>
              <ul className="overflow-hidden rounded-card border border-hairline">
                {group.items.map((item) => (
                  <li
                    key={item.listingId}
                    className="flex items-stretch gap-1 border-b border-hairline-soft px-2 py-1.5 last:border-b-0"
                  >
                    <a
                      href={item.affiliateUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="setup-focus flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-btn px-1.5 transition-colors hover:bg-subtle"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] font-extrabold uppercase tracking-[0.06em] text-secondary">
                          {item.slotLabel}
                        </span>
                        <span className="mt-0.5 line-clamp-2 text-[13px] font-bold leading-snug text-headline">
                          {item.title}
                        </span>
                      </span>
                      <span className="tabular shrink-0 text-[14px] font-extrabold text-headline">
                        {formatINR(item.price)}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
                      />
                      <span className="sr-only">
                        Check the price of {item.title} at {item.merchantName} (opens in a new tab)
                      </span>
                    </a>
                    <Link
                      href={`/product/${item.slug}`}
                      aria-label={`Price history for ${item.title}`}
                      className="setup-focus grid w-11 shrink-0 place-items-center rounded-btn border border-hairline text-secondary transition-colors hover:bg-elevated hover:text-headline"
                    >
                      <Clock3 aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="mt-4 flex items-start gap-2 rounded-card border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] p-3 text-[12px] leading-relaxed text-body">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dw-green-main)]"
            />
            <p>
              Prices are the last values in our record, not live checkout quotes. Confirm the final
              price, seller and delivery date on the store page. Bank or exchange offers never enter
              these totals.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-hairline bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:px-6">
          <button
            type="button"
            onClick={copyLink}
            className="btn-cta inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-btn px-4 text-[13px] font-extrabold"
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
            className="setup-focus inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-btn border border-hairline px-3 text-[12.5px] font-bold text-secondary transition-colors hover:bg-elevated hover:text-headline sm:flex-none"
          >
            <MessageCircle aria-hidden="true" className="h-4 w-4" />
            Share on WhatsApp
          </a>
          <p className="break-all text-[12px] leading-snug text-secondary sm:hidden">{shareUrl}</p>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="px-2 py-3 text-center sm:px-3">
      <div className="text-[12px] font-extrabold uppercase tracking-[0.06em] text-secondary">
        {label}
      </div>
      <div
        className={`tabular mt-1 text-[16px] font-extrabold leading-none ${
          accent ? "text-[var(--dw-green-main)]" : "text-headline"
        }`}
      >
        {value}
      </div>
    </div>
  );
}