import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Layers, Sparkles } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { GeminiIcon } from "@/components/ui/GeminiIcon";
import { SETUP_SPACES, SETUP_TEMPLATES, type SetupSpaceKey } from "@/lib/setups/blueprints";
import { formatCompactINR } from "@/lib/utils";

/**
 * Six rooms to show, not six rooms that exist. Titles are shortened for a
 * 3-up tile and the alt text describes the illustration itself; every number
 * comes from the blueprint so the band cannot drift from the builder.
 */
const SHOWN: { key: SetupSpaceKey; label: string; alt: string }[] = [
  {
    key: "bedroom",
    label: "Bedroom",
    alt: "Warm bedroom with a sheesham wood bed, plants and soft daylight",
  },
  {
    key: "wfh_desk",
    label: "Work desk",
    alt: "Home office with an ergonomic chair, wooden desk and monitor",
  },
  {
    key: "living_room",
    label: "Living room",
    alt: "Living room with a warm sofa, coffee table and indoor plants",
  },
  {
    key: "baby_nursery",
    label: "Nursery",
    alt: "Softly lit nursery with a crib, feeding chair and woven baskets",
  },
  {
    key: "home_gym",
    label: "Home gym",
    alt: "Home gym corner with dumbbells, a mat and a mirror",
  },
  {
    key: "creator_studio",
    label: "Creator studio",
    alt: "Creator desk with a camera, microphone and warm studio lighting",
  },
];

const PROOF = [
  "Every item is a tracked listing with a recorded price",
  "Buy-first and add-later phases, not one giant cart",
  "Gaps are shown with their reason, never papered over",
];

/**
 * Homepage feature band for Smart Setups — the product's core idea: a room is
 * a set of decisions, not a bundle. The artwork is original DealSense imagery;
 * all prices in the builder itself come from the tracked catalogue.
 */
export function SmartSetupsTeaser() {
  const spaceCount = Object.keys(SETUP_SPACES).length;
  const presetCount = SETUP_TEMPLATES.length;

  return (
    <section className="py-10 sm:py-12" aria-labelledby="smart-setups-heading">
      <Container size="wide">
        {/* A printed card: paper radius, hairline edge, no bloom. The two
            radial glows that used to sit behind this were the aurora look. */}
        <div className="relative overflow-hidden rounded-lg border border-hairline bg-card shadow-card">
          <div className="relative grid gap-8 p-5 sm:p-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-center lg:gap-12 lg:p-10">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-btn border border-[var(--dw-green-border)] bg-[var(--dw-green-surface)] px-2.5 py-1 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--dw-green-main)]">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" /> Smart Setups
              </span>

              <h2
                id="smart-setups-heading"
                className="mt-4 text-[29px] font-extrabold leading-[1.06] tracking-[-0.04em] text-headline sm:text-[38px]"
              >
                A whole room.
                <br />
                Priced from <span className="text-[var(--dw-green-main)]">real listings.</span>
              </h2>

              <p className="mt-3 max-w-lg text-[13.5px] leading-relaxed text-secondary">
                Pick a space, set one budget, and tell us what you already own. DealSense fills every
                functional slot from prices it actually tracks — then splits the spend into what to
                buy first and what can wait.
              </p>

              <ul className="mt-4 space-y-2">
                {PROOF.map((line) => (
                  <li
                    key={line}
                    className="flex items-start gap-2 text-[12.5px] font-semibold leading-snug text-body"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-xs bg-[var(--dw-green-surface)] text-[var(--dw-green-main)]"
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    {line}
                  </li>
                ))}
              </ul>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  href="/setups"
                  className="btn-cta inline-flex min-h-[44px] items-center gap-2 rounded-btn px-5 text-[13px] font-extrabold"
                >
                  <GeminiIcon className="h-4 w-4" />
                  Build my setup
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link
                  href="/setups#browse"
                  className="setup-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-btn border border-hairline bg-card px-4 text-[12.5px] font-bold text-body transition-colors hover:border-hairline-strong hover:text-headline"
                >
                  <Layers aria-hidden="true" className="h-4 w-4 text-[var(--dw-green-main)]" />
                  All {spaceCount} spaces
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-bold text-secondary">
                <span>
                  {spaceCount} spaces · {presetCount} preset budgets
                </span>
                <span aria-hidden="true" className="text-hairline-strong">
                  ·
                </span>
                <span>3 budget reads</span>
                <span aria-hidden="true" className="text-hairline-strong">
                  ·
                </span>
                <span>0 invented products</span>
              </div>
            </div>

            {/* Room strip */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {SHOWN.map(({ key, label, alt }) => {
                const room = SETUP_SPACES[key];
                return (
                  <Link
                    key={key}
                    href={`/setups?space=${key}#setup-builder`}
                    className="setup-focus group relative aspect-[3/4] overflow-hidden rounded-card border border-hairline"
                  >
                    <Image
                      src={room.image}
                      alt={alt}
                      fill
                      sizes="(max-width: 640px) 30vw, (max-width: 1024px) 30vw, 220px"
                      className="object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[rgba(10,21,16,0.86)] via-[rgba(10,21,16,0.18)] to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3">
                      <div className="text-[12px] font-extrabold leading-tight text-white sm:text-[13px]">
                        {label}
                      </div>
                      <div className="tabular mt-0.5 inline-flex items-center gap-1 text-[12px] font-bold text-[#a8e5c6]">
                        from {formatCompactINR(room.budgetMin)}
                        <ArrowRight
                          aria-hidden="true"
                          className="h-3 w-3 transition-transform duration-300 group-hover:translate-x-0.5"
                        />
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-sm border border-[rgba(237,244,238,0.3)] bg-[#07251c] text-white opacity-0 transition-opacity duration-300 group-hover:opacity-100 sm:right-2 sm:top-2"
                    >
                      <ArrowRight className="h-3 w-3 -rotate-45" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          <p className="border-t border-hairline-soft px-5 py-3 text-[12px] leading-relaxed text-secondary sm:px-8 lg:px-10">
            Room artwork is an original DealSense illustration. Prices in a build come from listings
            in stores we track, never from the artwork.
          </p>
        </div>
      </Container>
    </section>
  );
}