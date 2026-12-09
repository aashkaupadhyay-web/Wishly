import { ACCESSORY_WORD, BAG_WORD, extractAttributes } from "../extract";
import { isValidPrice } from "../price";
import type { Product } from "../types";
import { isSafeHttpUrl } from "../validation";

// Re-exported so existing imports keep working; the rules live in ../extract.
export { extractAttributes };

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

interface SerpShoppingResult {
  title?: unknown;
  link?: unknown;
  product_link?: unknown;
  source?: unknown;
  thumbnail?: unknown;
  snippet?: unknown;
  extensions?: unknown;
  price?: unknown;
  extracted_price?: unknown;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * A single US-dollar price, or null. We request gl=us, but never trust an unlabeled number: the text
 * must contain "$" and exactly one amount (ranges like "$100 - $200" are ambiguous, so unknown).
 * Other currencies and anything unparsable stay unknown rather than being guessed.
 */
export function readUsdPrice(raw: Pick<SerpShoppingResult, "price" | "extracted_price">): number | null {
  const text = str(raw.price);
  if (!text || !text.includes("$")) return null;
  const amounts = [...text.matchAll(/\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g)];
  if (amounts.length !== 1) return null;
  const n = Number(`${amounts[0][1].replace(/,/g, "")}${amounts[0][2] ? `.${amounts[0][2]}` : ""}`);
  return isValidPrice(n) && n > 0 ? n : null;
}

/** Normalise SerpAPI `shopping_results` into the shared Product shape. */
export function normalizeSerpResults(json: unknown): Product[] {
  const results = (json as { shopping_results?: unknown })?.shopping_results;
  if (!Array.isArray(results)) return [];
  const out: Product[] = [];
  for (const [index, raw] of (results as SerpShoppingResult[]).entries()) {
    const name = str(raw?.title);
    const link = str(raw?.link) ?? str(raw?.product_link);
    if (!name || !link || !isSafeHttpUrl(link)) continue;
    // Keep only actual bags: needs a bag word and must not be an accessory (strap, wallet, charm…).
    if (!BAG_WORD.test(name) || ACCESSORY_WORD.test(name)) continue;
    const thumb = str(raw.thumbnail);
    const ext = Array.isArray(raw.extensions)
      ? raw.extensions.filter((e): e is string => typeof e === "string").join(" ")
      : "";
    const snippet = str(raw.snippet);
    const attrs = extractAttributes([name, snippet ?? "", ext].join(" . "));
    out.push({
      id: `serp-${hash(link + name)}`,
      source: "serpapi",
      rank: index,
      name,
      retailer: str(raw.source),
      product_url: link,
      image_url: thumb && isSafeHttpUrl(thumb) ? thumb : null,
      subcategory: null,
      shape: null,
      description: [snippet, ext.trim() || null].filter(Boolean).join(" · ") || null,
      price: readUsdPrice(raw),
      ...attrs,
    });
  }
  return out;
}
