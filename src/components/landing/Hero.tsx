"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bell, ChevronRight, Link2, ShieldCheck, TrendingDown } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { AnalyzingButton } from "@/components/ui/AnalyzingButton";
import { ProductThumb } from "@/components/ui/ProductThumb";
import { StoreLogo } from "@/components/ui/StoreLogo";
import { StorePlaceholder } from "@/components/ui/StorePlaceholder";
import type { DealRow } from "@/lib/db/deals";
import { storeMeta } from "@/lib/config";
import { formatINR } from "@/lib/utils";
import { Ago } from "@/components/ui/Ago";

export interface FeaturedDeal {
  title: string;
  imageUrl: string | null;
  price: number | null;
  mrp: number | null;
  discount: number | null;
  rating: number | null;
  reviewCount: number | null;
  merchant: string;
  href: string;
  /** Recorded price series, oldest -> newest. */
  series?: number[];
  /** All-time low with the date it was observed. */
  low?: { price: number; at: number } | null;
  /** Most recent genuine price drop. */
  lastDrop?: { amount: number; at: number } | null;
  /** Number of recorded price points. */
  points?: number;
  /** The newest price point was read from the store in the last twenty minutes. */
  live?: boolean;
}

const POPULAR = [
  { label: "iPhone 15", q: "iPhone 15" },
  { label: "PS5", q: "PS5" },
  { label: "Smart TV", q: "Smart TV" },
  { label: "Laptops", q: "laptop" },
  { label: "Nike Shoes", q: "Nike shoes" },
  { label: "Watches", q: "smartwatch" },
];

/**
 * The DealSense home hero: the girl on the green chair, exactly as drawn, with
 * three live instruments floating around her and a ticker of real tracked stock
 * running along the bottom of the band.
 *
 * Every number here is a recorded observation — the sparkline is the featured
 * product's own series, the low carries the date it happened, the drop card
 * names a real drop, and the ticker is real listings with their real check age.
 * Nothing is decorative data.
 */
export function Hero({
  featured,
  shelf = [],
  trackedTotal,
  trackedAge,
}: {
  featured?: FeaturedDeal | null;
  /** Real near-low listings for the ticker along the bottom of the band. */
  shelf?: DealRow[];
  trackedTotal?: number;
  trackedAge?: string;
}) {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const sceneRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLElement>(null);

  function go(value: string) {
    const v = value.trim();
    if (!v || pending) return;
    if (/^https?:\/\//i.test(v)) {
      setPending(true);
      window.setTimeout(() => router.push(`/analyze?url=${encodeURIComponent(v)}`), 350);
    } else {
      router.push(`/search?q=${encodeURIComponent(v)}`);
    }
  }

  /* One damped loop drives pointer tilt and scroll depth together. Desktop
     only, and never for a visitor who asked for reduced motion. It parks itself
     when the values settle and when the hero leaves the viewport, so it is not
     a permanent rAF tax on the page. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const scene = sceneRef.current;
    const band = bandRef.current;
    if (!scene || !band) return;
    const layers = Array.from(scene.querySelectorAll<HTMLElement>("[data-depth]"));
    if (!layers.length) return;

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let depth = 0;
    let raf = 0;
    let visible = true;

    const paint = () => {
      raf = 0;
      cx += (tx - cx) * 0.075;
      cy += (ty - cy) * 0.075;
      for (const el of layers) {
        const d = Number(el.dataset.depth || 0);
        const x = cx * d * 16;
        const y = cy * d * 12 + depth * d * -26;
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      if (visible && (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002)) {
        raf = requestAnimationFrame(paint);
      }
    };
    const kick = () => {
      if (!raf && visible) raf = requestAnimationFrame(paint);
    };
    const onMove = (e: PointerEvent) => {
      const r = scene.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      kick();
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      kick();
    };
    const onScroll = () => {
      const r = band.getBoundingClientRect();
      const p = (window.innerHeight - r.top) / (window.innerHeight + r.height);
      depth = Math.max(-1, Math.min(1, (p - 0.5) * 2));
      kick();
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          onScroll();
          kick();
        } else if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { threshold: 0 },
    );
    io.observe(band);

    onScroll();
    kick();
    scene.addEventListener("pointermove", onMove);
    scene.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      scene.removeEventListener("pointermove", onMove);
      scene.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      for (const el of layers) el.style.transform = "";
    };
  }, []);

  const ticker = shelf.filter((d) => d.price > 0).slice(0, 14);

  return (
    <section ref={bandRef} className="hero-band relative overflow-hidden border-b border-hairline">
      {/* ---- layered wash: mint field, cool teal depth, warm cream lift ---- */}
      <div aria-hidden className="hero-wash pointer-events-none absolute inset-0" />
      <div aria-hidden className="hero-wash-dark pointer-events-none absolute inset-0 hidden dark:block" />
      <div aria-hidden className="hero-blob hero-blob-a pointer-events-none absolute" />
      <div aria-hidden className="hero-blob hero-blob-b pointer-events-none absolute" />
      <div aria-hidden className="hero-grain pointer-events-none absolute inset-0" />

      <Container size="wide">
        <div className="relative grid items-center gap-9 py-9 lg:grid-cols-[54%_46%] lg:py-11">
          {/* ===================== LEFT ===================== */}
          <div className="flex min-w-0 flex-col gap-[18px]">
            <span className="hero-rise inline-flex w-fit items-center gap-[7px] rounded-full border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-[14px] py-[5px] text-[11.5px] font-semibold text-[var(--dw-green-bot)] shadow-[0_0_16px_rgba(11,143,94,0.12)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--dw-green-main)]" />
              {trackedTotal
                ? `${trackedTotal.toLocaleString("en-IN")} listings tracked`
                : "Every price dated"}
              {trackedAge ? <span className="font-medium text-muted">· {trackedAge}</span> : null}
            </span>

            <h1
              className="hero-rise text-[52px] leading-[1.06] tracking-[-0.035em] text-headline max-lg:text-[40px] max-sm:text-[32px]"
              style={{ animationDelay: "70ms" }}
            >
              Shop{" "}
              <span className="text-[var(--dw-green-main)] [text-shadow:0_0_28px_rgba(11,143,94,0.28)]">
                smarter.
              </span>
              <br />
              Save{" "}
              <span className="text-[var(--dw-green-main)] [text-shadow:0_0_28px_rgba(11,143,94,0.28)]">
                bigger.
              </span>
            </h1>

            <p
              className="hero-rise max-w-[520px] text-[15.5px] leading-[1.6] text-body"
              style={{ animationDelay: "140ms" }}
            >
              Track price history, compare across stores, and see the real low with the date it
              happened — so you know when a price is actually good, not just labelled a deal.
            </p>

            {/* search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go(url);
              }}
              className="nova-frame hero-rise w-full max-w-[680px]"
              style={{ animationDelay: "210ms" }}
            >
              <div className="nova-inner flex flex-col items-stretch gap-1 p-[6px_8px] transition-shadow focus-within:shadow-[0_0_0_4px_rgba(11,143,94,0.13)] sm:flex-row sm:items-center">
                <span className="flex min-w-0 flex-1 items-center gap-2 pl-[2px] pr-1">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[7px] bg-[var(--dw-green-surface)] text-[var(--dw-green-mid)]">
                    <Link2 className="h-[17px] w-[17px]" />
                  </span>
                  <span className="relative flex min-w-0 flex-1 items-center">
                    <StorePlaceholder hidden={url.length > 0} className="px-3" />
                    <input
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder=""
                      aria-label="Search products or paste a product link"
                      className="h-[46px] w-full min-w-0 flex-1 bg-transparent px-3 text-[14px] text-headline placeholder:text-[13.5px] placeholder:text-muted focus:outline-none"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </span>
                </span>

                <AnalyzingButton
                  phase={pending ? "loading" : "idle"}
                  idleLabel="Analyze deal"
                  className="h-[42px] w-full shrink-0 px-5 text-[13.5px] sm:w-auto"
                />
              </div>
            </form>

            {/* popular */}
            <div
              className="hero-rise mt-[10px] flex flex-wrap items-center gap-2"
              style={{ animationDelay: "280ms" }}
            >
              <span className="mr-0.5 text-[13px] font-bold text-body">Popular:</span>
              {POPULAR.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => router.push(`/search?q=${encodeURIComponent(p.q)}`)}
                  className="inline-flex items-center justify-center whitespace-nowrap rounded-full border border-hairline bg-card px-[13px] py-[5px] text-[12.5px] font-medium text-body transition-all hover:-translate-y-px hover:border-[var(--dw-green-mid)] hover:text-headline hover:shadow-card"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* ===================== RIGHT — the girl + live instruments ===================== */}
          <div
            ref={sceneRef}
            className="relative mx-auto flex w-full max-w-[550px] flex-col items-center justify-center lg:block lg:h-[480px]"
          >
            {/* Her halo, lifted off the wash so she has a floor to sit on. */}
            <div
              aria-hidden
              className="pointer-events-none absolute bottom-[6%] left-1/2 h-[46px] w-[74%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(50%_50%_at_50%_50%,rgba(7,37,28,0.16),rgba(7,37,28,0)_72%)] blur-[2px] lg:bottom-[-2px] dark:bg-[radial-gradient(50%_50%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0)_72%)]"
            />

            <div className="hero-art-in relative z-[2] w-full lg:absolute lg:bottom-[-4px] lg:right-0 lg:w-[520px]">
              <div data-depth="0.35">
                <Image
                  src="/brand/hero-illustration.png"
                  alt="A shopper checking a price on her phone from a green armchair"
                  width={1672}
                  height={941}
                  priority
                  className="hero-art relative mx-auto block h-auto w-full max-w-[500px] shrink-0 object-contain max-sm:max-w-[330px]"
                />
              </div>
            </div>

            {/* FLOAT 1 — the featured product's own recorded series */}
            <div className="hero-card-in absolute left-[-20px] top-[105px] z-[3] hidden w-[245px] lg:block" style={{ animationDelay: "420ms" }}>
              <div
                data-depth="0.8"
                className="floating-overlay-card float-anim-a rounded-[14px] border border-hairline bg-card p-[13px_15px_11px] shadow-card"
              >
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-bold leading-tight text-headline">Price history</span>
                  <RecordedCount value={featured?.points ?? 0} />
                </div>
                <div className="relative h-[56px] w-full">
                  <Sparkline series={featured?.series ?? []} />
                </div>
                {featured?.low ? (
                  <div className="mt-2 flex items-center gap-1.5 border-t border-hairline pt-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--dw-green-main)]" />
                    <span className="text-[9.5px] font-bold uppercase tracking-[0.06em] text-[var(--dw-green-bot)]">
                      Lowest
                    </span>
                    <span className="tabular text-[12.5px] font-extrabold leading-none text-headline">
                      {formatINR(featured.low.price)}
                    </span>
                    <span className="ml-auto text-[9.5px] font-medium text-muted">
                      {formatDate(featured.low.at)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* FLOAT 2 — the last real drop on that product */}
            <div className="hero-card-in absolute left-[-28px] top-[300px] z-[3] hidden w-[240px] lg:block" style={{ animationDelay: "540ms" }}>
              <div
                data-depth="1.1"
                className="floating-overlay-card float-anim-b flex items-center gap-3 rounded-[14px] border border-hairline bg-card px-4 py-3 shadow-card"
              >
                <span className="relative grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[9px] border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)]">
                  <span aria-hidden className="drop-pulse absolute inset-0 rounded-[9px] border border-[var(--dw-green-mid)]" />
                  {featured?.lastDrop ? (
                    <TrendingDown className="relative h-5 w-5 text-[var(--dw-green-main)]" />
                  ) : (
                    <Bell className="relative h-5 w-5 text-[var(--dw-green-main)]" />
                  )}
                </span>
                <div className="flex min-w-0 flex-col">
                  <div className="text-[11.5px] font-bold leading-tight text-headline">
                    {featured?.lastDrop ? "Last recorded drop" : "Price watch"}
                  </div>
                  <div className="my-px text-[10px] text-muted">
                    {featured?.lastDrop ? (
                      <>
                        {featured.live ? "Checked" : "Recorded"} <Ago ts={featured.lastDrop.at} />
                      </>
                    ) : (
                      "No drop recorded yet"
                    )}
                  </div>
                  <div className="tabular text-[11.5px] font-extrabold leading-tight text-[var(--dw-green-bot)]">
                    {featured?.lastDrop
                      ? `Down ${formatINR(featured.lastDrop.amount)}`
                      : "Watching this product"}
                  </div>
                </div>
              </div>
            </div>

            {/* FLOAT 3 — the product itself, linked */}
            {featured ? (
              <div
                className="hero-card-in relative z-[3] mt-4 w-full max-w-[340px] lg:absolute lg:right-[-5px] lg:top-[-8px] lg:mt-0 lg:w-[320px] lg:max-w-none"
                style={{ animationDelay: "660ms" }}
              >
                <div data-depth="0.6">
                  <Link
                    href={featured.href}
                    className="floating-overlay-card float-anim-c group flex items-start gap-[14px] rounded-[14px] border border-hairline bg-card p-[14px_16px] shadow-card transition-[border-color,box-shadow] hover:border-[var(--dw-green-mid)] hover:shadow-lift"
                  >
                  <div className="flex h-[92px] w-[76px] shrink-0 items-center justify-center">
                    {featured.imageUrl ? (
                      <Image
                        src={featured.imageUrl}
                        alt={featured.title}
                        width={76}
                        height={92}
                        className="max-h-full max-w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.15)]"
                        unoptimized
                      />
                    ) : (
                      <StoreLogo merchant={featured.merchant} size={44} />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="inline-block w-fit rounded-[5px] border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-[7px] py-[2px] text-[9px] font-extrabold uppercase leading-[1.2] tracking-[0.5px] text-[var(--dw-green-bot)]">
                      {featured.lastDrop
                        ? featured.live
                          ? "Live drop"
                          : "Recorded drop"
                        : "Deepest history"}
                    </span>
                    <h4 className="mt-1 max-w-[195px] truncate text-[13.5px] font-extrabold leading-tight text-headline">
                      {featured.title}
                    </h4>
                    <div className="mt-0.5 mb-[3px] max-w-[195px] truncate text-[11px] font-medium text-muted">
                      {featured.points
                        ? `${featured.points.toLocaleString("en-IN")} prices recorded`
                        : storeMeta(featured.merchant).name}
                    </div>
                    {featured.rating !== null ? (
                      <div className="mb-1.5 flex items-center gap-1 text-[11.5px]">
                        <span className="font-bold text-headline">{featured.rating}</span>
                        <span className="-tracking-[1px] text-amber-500">★★★★★</span>
                        {featured.reviewCount ? (
                          <span className="text-[11px] text-muted">
                            ({featured.reviewCount.toLocaleString("en-IN")})
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="mb-2 flex flex-wrap items-baseline gap-1.5">
                      <span className="tabular text-[16px] font-extrabold text-[var(--dw-green-mid)]">
                        {featured.price !== null ? formatINR(featured.price) : "—"}
                      </span>
                      {featured.mrp ? (
                        <span className="tabular text-[11.5px] text-muted line-through">
                          {formatINR(featured.mrp)}
                        </span>
                      ) : null}
                      {featured.discount ? (
                        <span className="whitespace-nowrap rounded-[5px] border border-red-500/30 bg-red-500/10 px-1.5 py-[2px] text-[10.5px] font-bold text-red-600">
                          {featured.discount}% off
                        </span>
                      ) : null}
                    </div>
                    <span className="flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[7px] border border-hairline bg-subtle text-[12.5px] font-semibold text-headline transition-all group-hover:border-[var(--dw-green-mid)] group-hover:text-[var(--dw-green-bot)]">
                      View deal
                      <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </Container>

      {/* ---- the ticker: real stock, real prices, real check ages ---- */}
      {ticker.length > 0 ? (
        <div className="relative border-t border-hairline bg-[rgba(233,244,236,0.62)] dark:bg-[rgba(6,17,12,0.62)]">
          <Container size="wide">
            <div className="flex items-center gap-3 py-2.5">
              <span className="hidden shrink-0 items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--dw-green-bot)] sm:flex">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--dw-green-mid)] opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--dw-green-main)]" />
                </span>
                On the shelf
              </span>
              <div className="ticker-mask relative min-w-0 flex-1 overflow-hidden">
                <div className="ticker-track flex w-max items-center">
                  {[...ticker, ...ticker].map((d, i) => (
                    <Link
                      key={`${d.slug}-${i}`}
                      href={`/product/${d.slug}`}
                      aria-hidden={i >= ticker.length}
                      tabIndex={i >= ticker.length ? -1 : 0}
                      className="group mr-2 flex shrink-0 items-center gap-2 rounded-[7px] border border-hairline bg-card px-2 py-1.5 transition-colors hover:border-[var(--dw-green-mid)]"
                    >
                      <span className="relative grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-[4px] bg-[#edf4ee]">
                        <ProductThumb
                          imageUrl={d.imageUrl}
                          alt={d.title}
                          merchant={d.merchant}
                          sizes="28px"
                          padding="p-0.5"
                          iconScale={0.5}
                        />
                      </span>
                      <span className="max-w-[150px] truncate text-[11.5px] font-semibold text-body group-hover:text-headline">
                        {d.title}
                      </span>
                      <span className="tabular text-[12px] font-extrabold text-[var(--dw-green-mid)]">
                        {formatINR(d.price)}
                      </span>
                      <span className="whitespace-nowrap text-[9.5px] font-medium text-muted">
                        {d.lastSeenAt ? <Ago ts={d.lastSeenAt} /> : "no check yet"}
                      </span>
                      <ArrowUpRight className="h-3 w-3 shrink-0 text-muted transition-colors group-hover:text-[var(--dw-green-main)]" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </Container>
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* The recorded count, counted up once on mount. Real number, no loop. */
/* ------------------------------------------------------------------ */
function RecordedCount({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 900;
    setShown(0);
    function step(now: number) {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  if (!value) return null;
  return (
    <span className="tabular text-[10px] font-bold text-muted">
      {shown.toLocaleString("en-IN")} points
    </span>
  );
}

const SPARK_W = 215;
const SPARK_H = 58;

/** Real price sparkline — drawn from the recorded series, never a stock path. */
function Sparkline({ series }: { series: number[] }) {
  const pts = series.filter((p) => Number.isFinite(p) && p > 0);

  if (pts.length < 2) {
    return (
      <div className="flex h-[56px] items-center justify-center rounded-[7px] border border-dashed border-hairline text-[10.5px] font-semibold text-muted">
        Collecting price points…
      </div>
    );
  }

  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const padX = 5;
  const padRight = 9;
  const padTop = 6;
  const padBottom = 5;
  const innerH = SPARK_H - padTop - padBottom;

  const xy = pts.map((p, i) => {
    const x = padX + (i / (pts.length - 1)) * (SPARK_W - padX - padRight);
    const y = padTop + innerH - ((p - min) / span) * innerH;
    return [x, y] as const;
  });

  const line = xy.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L ${xy[xy.length - 1][0].toFixed(1)},${SPARK_H} L ${xy[0][0].toFixed(1)},${SPARK_H} Z`;
  const last = xy[xy.length - 1];

  return (
    <svg
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="block h-full w-full"
      fill="none"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Recorded price trend, ${pts.length} points`}
    >
      <defs>
        <linearGradient id="histGreenGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b8f5e" stopOpacity="0.3" />
          <stop offset="70%" stopColor="#0b8f5e" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#0b8f5e" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="4" y1="6" x2="4" y2="56" stroke="var(--border-card)" strokeWidth="1.5" strokeLinecap="round" />
      <path d={area} fill="url(#histGreenGrad)" className="spark-area" />
      <path
        d={line}
        stroke="#0b8f5e"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="spark-line"
      />
      <circle cx={last[0]} cy={last[1]} r="3" fill="#0b8f5e" className="spark-dot" />
    </svg>
  );
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
