import { extractAttributes } from "./extract";
import { isValidPrice } from "./price";
import { ATTRIBUTES, type Attribute, type AttributePreference, type BudgetPreference, type PreferenceMode } from "./types";

/**
 * "Describe what you want" → preference settings. Plain rules, no AI: split into clauses,
 * pick up a cue word per clause (must / prefer / don't care), and reuse the shared attribute
 * extractor for the values. Anything not understood is reported, never guessed.
 */
export interface NlResult {
  updates: Partial<Record<Attribute, AttributePreference>>;
  /** A maximum price (USD) the text stated, if any. */
  budget?: BudgetPreference;
  notes: string[];
}

const AMOUNT = String.raw`\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?`;
const UNIT = String.raw`(?:\s*(?:dollars?|bucks|usd))?`;
/** "under $200", "less than 150", "up to 300 dollars", "budget of $250", "max $120", "$200 or less". */
const BUDGET_RES: RegExp[] = [
  new RegExp(String.raw`\b(?:under|below|less than|up to|at most|no more than|not more than|within|max(?:imum)?(?: of| price)?|budget(?: is| of)?)\s*${AMOUNT}${UNIT}`, "g"),
  new RegExp(String.raw`${AMOUNT}${UNIT}\s*(?:or less|or under|or below|and under|max(?:imum)?|tops)\b`, "g"),
];
const PRICE_WORDS = /\b(cheap|cheaper|affordable|inexpensive|expensive|pricey|budget[- ]friendly|low[- ]cost)\b/;

/** Pulls a maximum price out of the text and returns the text with that phrase removed. */
function extractBudget(text: string): { budget?: BudgetPreference; rest: string } {
  let rest = text;
  let best: { max: number; start: number; end: number } | null = null;
  for (const re of BUDGET_RES) {
    for (const m of text.matchAll(re)) {
      const max = Number(`${m[1].replace(/,/g, "")}${m[2] ?? ""}`);
      if (isValidPrice(max) && max > 0 && !best) best = { max, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length };
      rest = rest.replace(m[0], " ");
    }
  }
  if (!best) return { rest };
  // Wording like "must" or "only" in the SAME clause as the price makes it a hard limit.
  const delim = /[,;.!?]\s|\band\b|\bbut\b/g;
  let from = 0;
  let to = text.length;
  for (const d of text.matchAll(delim)) {
    const at = d.index ?? 0;
    if (at < best.start) from = at + d[0].length;
    else if (at >= best.end) { to = at; break; }
  }
  const mode: PreferenceMode = MUST.test(text.slice(from, to)) ? "must" : "prefer";
  return { budget: { mode, max: best.max }, rest };
}

const MUST = /\b(must|needs?|has to|have to|required?|only|definitely|non[- ]negotiable|essential|got to)\b/;
const IGNORE = /\b(don'?t care|do not care|doesn'?t matter|does not matter|no preference|whatever|any|either)\b/;
const NEGATION = /\b(not|no|without|avoid|except|never|isn'?t|aren'?t|don'?t want)\b/;

const ATTR_WORDS: [RegExp, Attribute][] = [
  [/\bcolou?rs?\b/, "color"],
  [/\bmaterials?\b|\bfabric\b/, "material"],
  [/\bstyles?\b/, "style"],
  [/\bsilhouette\b|\bshape\b/, "silhouette"],
  [/\bhardware\b/, "hardware"],
  [/\bclosures?\b/, "closure"],
  [/\bsize\b/, "size"],
  [/\bbag type\b|\btype\b|\bcategory\b/, "category"],
];

/** Looser size words, only used here where the user is describing the bag directly. */
function nlSize(clause: string): string | null {
  const found = new Set<string>();
  if (/\b(mini|tiny)\b/.test(clause)) found.add("Mini");
  if (/\b(small|compact)\b/.test(clause)) found.add("Small");
  if (/\b(medium|mid[- ]?size(d)?)\b/.test(clause)) found.add("Medium");
  if (/\b(large|big|oversized)\b/.test(clause)) found.add("Large");
  return found.size === 1 ? [...found][0] : null;
}

export function parseRequest(input: string): NlResult {
  const full = input.toLowerCase().replace(/\s+/g, " ").trim();
  const updates: NlResult["updates"] = {};
  const notes: string[] = [];
  if (!full) return { updates, notes: ["Type what you're looking for first."] };

  // Price first: "$149.99" contains a "." that would otherwise split clauses, and the amount isn't an attribute.
  const { budget, rest } = extractBudget(full);
  const text = rest.replace(/\s+/g, " ").trim();
  if (!budget && PRICE_WORDS.test(full))
    notes.push('Words like "cheap" or "affordable" need a number. Try "under $150" and set a budget below.');

  let sawNegation = false;
  let sawRange = false;
  const clauses = text.split(/[,;.!?]|\band\b|\bbut\b|\bwith\b|\bplus\b/).map((c) => c.trim()).filter(Boolean);

  for (const clause of clauses) {
    if (NEGATION.test(clause) && !IGNORE.test(clause)) {
      sawNegation = true;
      continue;
    }
    const mode: PreferenceMode = IGNORE.test(clause) ? "ignore" : MUST.test(clause) ? "must" : "prefer";
    const found = extractAttributes(clause);
    const SIZE_WORD = "mini|tiny|small|compact|medium|large|big|larger|bigger|smaller";
    const isRange = new RegExp(`\\b(${SIZE_WORD})\\b.*\\b(or|to)\\b.*\\b(${SIZE_WORD})\\b`).test(clause);
    if (isRange) sawRange = true;
    const size = isRange ? null : nlSize(clause);
    const values: Partial<Record<Attribute, string | null>> = { ...found, size: isRange ? null : (size ?? found.size) };

    if (mode === "ignore") {
      // "don't care about size", "any color": ignore the attributes named or implied.
      for (const [re, attr] of ATTR_WORDS) if (re.test(clause)) updates[attr] = { mode: "ignore", value: null };
      for (const attr of ATTRIBUTES) if (values[attr]) updates[attr] = { mode: "ignore", value: null };
      continue;
    }
    for (const attr of ATTRIBUTES) {
      const v = values[attr];
      if (v) updates[attr] = { mode, value: v };
    }
  }

  if (sawNegation)
    notes.push('Exclusions like "not leather" or "no gold hardware" aren\'t supported. Pick the value you want, or set that attribute to Don\'t care.');
  if (sawRange) notes.push('Size ranges like "medium or larger" aren\'t supported. Pick one size, or set size to Don\'t care.');
  if (Object.keys(updates).length === 0 && !budget && notes.length === 0)
    notes.push("I couldn't find any details I recognise (color, material, bag type, style, hardware, closure, size or a price limit). Try e.g. \"black leather tote with a zipper under $200\".");
  return budget ? { updates, budget, notes } : { updates, notes };
}
