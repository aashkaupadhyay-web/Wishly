import { isKnown } from "../engine/match";
import type { Attribute, Preferences, Product } from "../types";

/** Builds a short Google Shopping query from the original product and the user's preferences. */
export function buildQuery(original: Product, prefs: Preferences): string {
  const wanted = (attr: Attribute): string | null => {
    const p = prefs[attr];
    if (p.mode === "ignore") return null;
    const v = p.value ?? original[attr];
    return isKnown(v) ? (v as string).toLowerCase() : null;
  };

  // Soft style words ("minimalist", "classic", "casual") are rarely in retailer titles, so they only
  // narrow Google's results to nothing useful. Keep them only when required (or genuinely common).
  const COMMON_STYLE = new Set(["structured", "slouchy"]);
  const styleFor = (attr: "style" | "silhouette") => {
    const v = wanted(attr);
    return v && (prefs[attr].mode === "must" || COMMON_STYLE.has(v)) ? v : null;
  };
  const style = styleFor("style") ?? styleFor("silhouette");
  // [phrase, required]. When the query is too long, optional words are dropped first so a must-have
  // (which the engine will insist on) is never the word that gets cut.
  const isMust = (a: Attribute) => prefs[a].mode === "must";
  const parts: [string | null, boolean][] = [
    [wanted("color"), isMust("color")],
    [style, isMust("style") || isMust("silhouette")],
    [wanted("material"), isMust("material")],
    [wanted("category"), isMust("category")],
    ["handbag", true],
    // Closure is a narrow detail; only search on it when it's a must-have.
    [isMust("closure") ? wanted("closure") : null, true],
    [isMust("hardware") ? wanted("hardware") : null, true],
    [isMust("size") ? wanted("size") : null, true],
  ];

  const MAX_WORDS = 9;
  const wordsOf = (phrase: string) => phrase.split(/\s+/).filter(Boolean);
  const requiredWords = new Set<string>();
  for (const [phrase, required] of parts) if (phrase && required) wordsOf(phrase).forEach((w) => requiredWords.add(w));
  // Keep every required word, then fill the remaining room with optional words in their usual order.
  let room = Math.max(0, MAX_WORDS - requiredWords.size);
  const words: string[] = [];
  for (const [phrase] of parts) {
    if (!phrase) continue;
    for (const w of wordsOf(phrase)) {
      if (words.includes(w)) continue;
      if (requiredWords.has(w)) words.push(w);
      else if (room > 0) {
        words.push(w);
        room--;
      }
    }
  }
  return words.join(" ");
}

export const cacheKeyFor = (query: string) => query.toLowerCase().replace(/\s+/g, " ").trim();
