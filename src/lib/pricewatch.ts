import { normalizeUrl } from "./engine/match";
import { formatPrice } from "./price";
import type { Product } from "./types";

/** Client-safe rules for price tracking. The scheduled checker (server) uses these. */

export const MAX_WATCHES_PER_USER = 5;
/** Credits the checker may use per month, inside the app-wide 250 (also hard-capped at 60 in SQL). */
export const TRACKER_MONTHLY_LIMIT = 60;
/** A watch is re-checked about once a week. The cron runs daily and only picks watches this stale. */
export const RECHECK_DAYS = 6;

export interface WatchListing {
  listing_title: string;
  listing_url: string | null;
  listing_retailer: string | null;
}

const clean = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/** Query used to find the listing again: its own title, shortened so Google doesn't over-constrain. */
export function watchQuery(title: string): string {
  return clean(title).split(" ").slice(0, 12).join(" ");
}

const tokens = (s: string) => new Set(clean(s).split(" ").filter((w) => w.length > 1));

/** Share of the words two titles have in common (0..1). */
export function titleSimilarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 || B.size === 0) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

/**
 * Finds the watched listing in fresh results. Only two things count as "the same product":
 * the same link, or the same retailer with an almost identical title. Anything else is "not found"
 * (we never alert on a price from a look-alike).
 */
export function matchListing(watch: WatchListing, products: Product[]): Product | null {
  const url = normalizeUrl(watch.listing_url);
  if (url) {
    const byUrl = products.find((p) => normalizeUrl(p.product_url) === url);
    if (byUrl) return byUrl;
  }
  const retailer = clean(watch.listing_retailer ?? "");
  let best: { p: Product; s: number } | null = null;
  for (const p of products) {
    if (!retailer || clean(p.retailer ?? "") !== retailer) continue;
    const s = titleSimilarity(watch.listing_title, p.name);
    if (s >= 0.8 && (!best || s > best.s)) best = { p, s };
  }
  return best?.p ?? null;
}

export interface Decision {
  status: "ok" | "no_price" | "not_found";
  /** Create an in-app alert now. */
  notify: boolean;
  /** The price is back above the target, so the next drop may alert again. */
  rearm: boolean;
}

/** What to do with a freshly read price. `price` is null when the listing was found but shows no price. */
export function decide(target: number, alerted: boolean, found: boolean, price: number | null): Decision {
  if (!found) return { status: "not_found", notify: false, rearm: false };
  if (price === null) return { status: "no_price", notify: false, rearm: false };
  const atOrBelow = price <= target;
  return { status: "ok", notify: atOrBelow && !alerted, rearm: !atOrBelow && alerted };
}

export function dropMessage(productName: string, price: number, target: number, retailer: string | null) {
  return {
    title: `Price drop: ${productName}`.slice(0, 200),
    body: `${formatPrice(price)}${retailer ? ` at ${retailer}` : ""}, at or below your ${formatPrice(target)} target. Google Shopping's price can lag the store, so check the listing before you buy.`.slice(0, 500),
  };
}
