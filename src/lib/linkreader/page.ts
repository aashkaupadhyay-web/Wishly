import { extractAttributes } from "../extract";
import { isValidPrice } from "../price";
import { isSafeHttpUrl } from "../validation";

/**
 * Reads the public product details a page states about itself: schema.org Product data (JSON-LD),
 * Open Graph tags, and the title. Nothing is inferred beyond what the page says, and attributes go
 * through the same deterministic word rules as everything else (ambiguous text stays unknown).
 */
export interface PageInfo {
  found: boolean;
  /** True when the page looks like a bot wall / error page rather than a product page. */
  blockedPage: boolean;
  name: string | null;
  retailer: string | null;
  description: string | null;
  image_url: string | null;
  price: number | null;
  attributes: ReturnType<typeof extractAttributes>;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const clean = (s: unknown, max = 500) =>
  typeof s === "string" ? decode(s).replace(/\s+/g, " ").trim().slice(0, max) || null : null;

/** All <meta> tags as {name|property -> content}, tolerant of attribute order and quote style. */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs: Record<string, string> = {};
    for (const a of tag[0].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? "";
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key && attrs.content && !out.has(key)) out.set(key, attrs.content);
  }
  return out;
}

type Json = Record<string, unknown>;
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** Flattens JSON-LD (arrays, @graph) and returns the first schema.org Product node. */
function findProduct(html: string): Json | null {
  const stack: unknown[] = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      stack.push(JSON.parse(m[1].trim()));
    } catch {
      /* malformed JSON-LD is common; skip it */
    }
  }
  for (let guard = 0; stack.length && guard < 200; guard++) {
    const node = stack.shift();
    if (Array.isArray(node)) stack.push(...node);
    else if (node && typeof node === "object") {
      const o = node as Json;
      const types = asArray(o["@type"]).map((t) => String(t).toLowerCase());
      if (types.some((t) => t === "product" || t === "productgroup" || t.endsWith("/product")) && typeof o.name === "string") return o;
      if (o["@graph"]) stack.push(...asArray(o["@graph"]));
    }
  }
  return null;
}

const text = (v: unknown): string | null => {
  if (typeof v === "string") return clean(v, 200);
  if (Array.isArray(v)) return text(v[0]);
  if (v && typeof v === "object") return text((v as Json).name ?? (v as Json).value);
  return null;
};

function priceOf(product: Json | null): number | null {
  for (const offer of asArray(product?.offers)) {
    const o = offer as Json;
    const cur = String(o.priceCurrency ?? "").toUpperCase();
    const raw = o.price ?? o.lowPrice;
    const n = typeof raw === "string" ? Number(raw.replace(/,/g, "")) : (raw as number);
    // Only one clear USD amount; anything else (other currency, range, junk) is left unknown.
    if (cur === "USD" && isValidPrice(n) && n > 0 && (o.highPrice === undefined || o.highPrice === o.lowPrice)) return n;
  }
  return null;
}

const BOT_WALL = /access denied|just a moment|attention required|are you a (human|robot)|verify you are (a )?human|captcha|unusual traffic|403 forbidden|request blocked|pardon our interruption/i;

export function readPage(html: string, pageUrl: string): PageInfo {
  const head = html.slice(0, 900_000);
  const product = findProduct(head);
  const meta = metaTags(head);
  const rawTitle = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1], 300);
  const blockedPage = !product && !!rawTitle && BOT_WALL.test(rawTitle);

  const name = clean(product?.name, 200) ?? clean(meta.get("og:title"), 200) ?? (blockedPage ? null : rawTitle?.split(/\s[|–—-]\s/)[0]?.slice(0, 200) ?? null);
  const description = clean(product?.description, 600) ?? clean(meta.get("og:description"), 600) ?? clean(meta.get("description"), 600);

  let host = "";
  try {
    host = new URL(pageUrl).hostname.replace(/^www\./, "");
  } catch {
    /* keep empty */
  }
  const brand = text(product?.brand);
  const retailer = clean(meta.get("og:site_name"), 120) ?? (host || null);

  const imgRaw = text(asArray(product?.image)[0]) ?? clean(meta.get("og:image"), 1000);
  let image_url: string | null = null;
  if (imgRaw) {
    try {
      const abs = new URL(imgRaw, pageUrl).href;
      image_url = isSafeHttpUrl(abs) ? abs : null;
    } catch {
      image_url = null;
    }
  }

  // Only product-describing fields feed the attribute rules (never the whole page).
  const statedText = [name, brand, description, text(product?.color), text(product?.material), text(product?.category)]
    .filter(Boolean)
    .join(" . ")
    .slice(0, 3000);

  return {
    found: !blockedPage && Boolean(name),
    blockedPage,
    name: blockedPage ? null : name,
    retailer,
    description: blockedPage ? null : description,
    image_url: blockedPage ? null : image_url,
    price: blockedPage ? null : priceOf(product),
    attributes: blockedPage ? extractAttributes("") : extractAttributes(statedText),
  };
}
