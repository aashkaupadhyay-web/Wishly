import { extractAttributes } from "./extract";
import { ATTRIBUTES, type Attribute, type AttributePreference, type PreferenceMode } from "./types";

/**
 * "Describe what you want" → preference settings. Plain rules, no AI: split into clauses,
 * pick up a cue word per clause (must / prefer / don't care), and reuse the shared attribute
 * extractor for the values. Anything not understood is reported, never guessed.
 */
export interface NlResult {
  updates: Partial<Record<Attribute, AttributePreference>>;
  notes: string[];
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
  const text = input.toLowerCase().replace(/\s+/g, " ").trim();
  const updates: NlResult["updates"] = {};
  const notes: string[] = [];
  if (!text) return { updates, notes: ["Type what you're looking for first."] };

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
  if (Object.keys(updates).length === 0 && notes.length === 0)
    notes.push("I couldn't find any details I recognise (color, material, bag type, style, hardware, closure or size). Try e.g. \"black leather tote with a zipper\".");
  return { updates, notes };
}
