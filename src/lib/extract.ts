/**
 * Deterministic text → attribute rules. Shared by live-search normalisation and the
 * screenshot reader (OCR). An attribute is only returned when exactly one distinct value
 * is explicitly stated; ambiguous or missing text stays null (unknown). Client-safe.
 */
type Rule = [RegExp, string];

const CATEGORY: Rule[] = [
  [/\btotes?\b/i, "Tote"],
  [/\b(shoulder\s+bags?|hobo|baguette)\b/i, "Shoulder Bag"],
  [/\b(cross[\s-]?body|crossover|messenger|camera\s+bag)\b/i, "Crossbody"],
  [/\bsatchels?\b/i, "Satchel"],
  [/\bbucket(\s+bags?)?\b/i, "Bucket Bag"],
  [/\btop[\s-]?handle\b/i, "Top-Handle"],
];
const COLOR: Rule[] = [
  [/\b(black|jet black|onyx|noir|ebony)\b/i, "Black"],
  [/\b(brown|chocolate|espresso|cognac|chestnut|mocha|walnut|cocoa|coffee|tobacco)\b/i, "Brown"],
  [/\b(tan|camel|caramel)\b/i, "Tan"],
  [/\b(white|ivory|off[\s-]white)\b/i, "White"],
  [/\b(beige|cream|taupe|sand|oatmeal|nude)\b/i, "Beige"],
  [/\b(red|burgundy|cherry|crimson|scarlet|maroon|oxblood)\b/i, "Red"],
  [/\b(blue|navy|denim|jeans|cobalt|sapphire|indigo)\b/i, "Blue"],
  [/\b(green|olive|sage|emerald|moss)\b/i, "Green"],
  [/\b(gr[ae]y|charcoal|slate|graphite)\b/i, "Gray"],
  [/\b(pink|blush|fuchsia)\b/i, "Pink"],
];
const MATERIAL: Rule[] = [
  [/\b(vegan|faux|pu|synthetic|imitation|artificial|man[\s-]?made)[\s-]leather\b|\b(pleather|leatherette)\b/i, "Vegan Leather"],
  // Leather by another name. "faux cowhide" is not leather.
  [/(?<!\b(?:faux|vegan|fake|synthetic)[\s-])\b(cowhide|lambskin|calfskin|sheepskin)\b/i, "Leather"],
  // Plain "leather" must not fire on "vegan/faux/PU leather".
  // "leather-look" / "leather-like" imitate leather, so they don't state real leather.
  [/(?<!\b(?:vegan|faux|pu|synthetic|imitation|artificial|man[\s-]?made)[\s-])\bleather\b(?![\s-]*(?:look|like)\b)/i, "Leather"],
  // "faux suede" is not suede.
  [/(?<!\b(?:faux|vegan)[\s-])\bsuede\b/i, "Suede"],
  [/\bcanvas\b/i, "Canvas"],
  [/\bnylon\b/i, "Nylon"],
];
const STYLE: Rule[] = [
  [/\bstructured\b/i, "Structured"],
  [/\bslouch(y)?\b/i, "Slouchy"],
  [/\bminimal(ist)?\b/i, "Minimalist"],
  [/\bclassic\b/i, "Classic"],
  [/\bcasual\b/i, "Casual"],
];
const SILHOUETTE: Rule[] = [
  [/\bstructured\b/i, "Structured"],
  [/\bslouch(y)?\b/i, "Slouchy"],
  [/\bboxy\b/i, "Boxy"],
  [/\brounded\b/i, "Rounded"],
  [/\btrapezoid\b/i, "Trapezoid"],
];
const HARDWARE: Rule[] = [
  // "rose gold" is a different finish from Gold.
  [/(?<!\brose[\s-])\b(?:gold|golden)[\s-]?(tone\b|hardware\b|plated\b)/i, "Gold"],
  [/\bsilver[\s-]?(tone\b|hardware\b|plated\b)/i, "Silver"],
  [/\bbrass(\s+hardware\b|[\s-]?tone\b)/i, "Brass"],
  [/\bblack\s+hardware\b/i, "Black"],
];
const CLOSURE: Rule[] = [
  [/\bzip(per|ped|-top|\s+top|-around|\s+around|\s+closure)?\b/i, "Zipper"],
  [/\bmagnetic\b/i, "Magnetic Snap"],
  [/\bbuckle\b/i, "Buckle"],
  [/\bopen[\s-]top\b/i, "Open Top"],
  [/\bdrawstring\b/i, "Drawstring"],
];

/** Returns a value only when exactly one distinct value is explicitly supported by the text. */
function detect(text: string, rules: Rule[]): string | null {
  const found = new Set<string>();
  for (const [re, value] of rules) if (re.test(text)) found.add(value);
  return found.size === 1 ? [...found][0] : null;
}

/** Size words only count when they plainly describe the bag ("medium leather tote", "size: large"). */
function detectSize(text: string): string | null {
  const found = new Set<string>();
  // "Large Capacity Crossbody Bag" describes capacity, not the bag's size class, so it is excluded.
  const re =
    /\b(mini|small|medium|large)\b(?!\W+capacity\b)(?:\W+\w+){0,2}?\W+(?:bag|tote|handbag|satchel|crossbody|purse)\b|\b(mini|small|medium|large)\s+size\b|\bsize\W{0,3}(mini|small|medium|large)\b/gi;
  for (const m of text.matchAll(re)) {
    const word = (m[1] ?? m[2] ?? m[3]).toLowerCase();
    found.add(word[0].toUpperCase() + word.slice(1));
  }
  return found.size === 1 ? [...found][0] : null;
}

export function extractAttributes(text: string) {
  return {
    category: detect(text, CATEGORY),
    color: detect(text, COLOR),
    material: detect(text, MATERIAL),
    style: detect(text, STYLE),
    silhouette: detect(text, SILHOUETTE),
    hardware: detect(text, HARDWARE),
    closure: detect(text, CLOSURE),
    size: detectSize(text),
  };
}

export const BAG_WORD =
  /\b(bag|tote|satchel|cross[\s-]?body|hobo|bucket|shoulder|handbag|purse|clutch|backpack|baguette|messenger)\b/i;

/** Accessories that mention bags but aren't bags (wallets, straps, charms, organizer inserts…). */
export const ACCESSORY_WORD =
  /\b(strap|charms?|wallets?|organizers?|inserts?|liners?|key\s?chains?|key\s?rings?|card\s?holders?|coin\s+purse|phone\s+case|dust\s+bag|bag\s+hanger|shaper|replacement|pattern|sewing)\b/i;

/**
 * Best-effort product name from OCR lines: a short, mostly-alphabetic line that mentions a bag word,
 * otherwise the first plausible title-like line. Returns "" when nothing looks like a title.
 */
export function guessName(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/[|_~=]+/g, " ").replace(/\s+/g, " ").trim())
    .filter((l) => {
      if (l.length < 6 || l.length > 80) return false;
      if (l.split(" ").length < 2) return false;
      if (/[$€£]|\d{2,}|https?:|www\.|add to|cart|checkout|sign in|menu/i.test(l)) return false;
      const letters = (l.match(/[a-z]/gi) ?? []).length;
      return letters / l.length > 0.7;
    });
  return lines.find((l) => BAG_WORD.test(l)) ?? lines[0] ?? "";
}
