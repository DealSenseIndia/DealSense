import { unstable_cache } from "next/cache";

/**
 * A cold incremental cache can resolve to an empty payload on the very first
 * request after a start or a deploy, before the entry has been written. Measured
 * on this app: the first `/deals` request after `next start` returned a 500
 * (`facets` undefined) while every later request was fine.
 *
 * A visitor must never get a 500 for that. `guardedCache` checks the cached
 * value against the shape the page actually reads, and on a miss or a malformed
 * entry does the read directly — the same data the cache would have held, just
 * paid for by this one request.
 *
 * Only import this from the Next server. Scripts call the underlying read
 * functions directly; `next/cache` does not exist outside the server.
 */
export function guardedCache<A extends unknown[], T>(
  read: (...args: A) => Promise<T>,
  keyParts: string[],
  options: { revalidate?: number | false; tags?: string[] },
  isValid: (value: unknown) => boolean,
): (...args: A) => Promise<T> {
  const cached = unstable_cache(read, keyParts, options);
  return async (...args: A): Promise<T> => {
    const hit = await cached(...args).catch(() => null);
    if (hit !== null && hit !== undefined && isValid(hit)) return hit as T;
    return read(...args);
  };
}

/** True for a plain object carrying every named array field. */
export function hasArrays(value: unknown, fields: string[]): boolean {
  if (!value || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  return fields.every((f) => Array.isArray(o[f]));
}