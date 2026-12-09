/** Client-safe price helpers. All prices are US dollars. */
export const MAX_PRICE = 100_000;

export const isValidPrice = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_PRICE;

/** "$129", "$1,299", "$24.50". Whole-dollar amounts drop the cents. */
export function formatPrice(price: number): string {
  const whole = Number.isInteger(price);
  return `$${price.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** Parses user-typed money ("$1,299.50", "120") to a number, or null if it isn't a sensible price. */
export function parsePriceInput(v: unknown): number | null {
  if (typeof v === "number") return isValidPrice(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v !== "string") return null;
  const cleaned = v.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return isValidPrice(n) ? n : null;
}
