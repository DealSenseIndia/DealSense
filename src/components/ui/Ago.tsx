"use client";

import { useEffect, useState } from "react";
import { timeAgo } from "@/lib/utils";

/**
 * A relative timestamp that survives hydration.
 *
 * `timeAgo` reads `Date.now()`, so a page rendered on the server a minute before
 * the browser hydrates it produces a different string ("checked 36m ago" vs
 * "checked 37m ago"). React treats that as a hydration failure and throws away
 * the server render. Cached pages make this the normal case, not the edge case.
 *
 * `suppressHydrationWarning` tells React the text is intentionally different on
 * the two sides; the effect then corrects it immediately after mount and keeps
 * it current. The server's wording is what a crawler and a no-JS reader see, and
 * it is a real relative time measured from the render, not a placeholder.
 */
export function Ago({
  ts,
  className,
}: {
  ts: number | null | undefined;
  className?: string;
}) {
  const [label, setLabel] = useState(() => timeAgo(ts));

  useEffect(() => {
    const tick = () => setLabel(timeAgo(ts));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [ts]);

  return (
    <span className={className} suppressHydrationWarning>
      {label}
    </span>
  );
}