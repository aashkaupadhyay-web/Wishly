import { extractAttributes } from "./extract";
import type { NlResult } from "./nlsearch";
import { ATTRIBUTES } from "./types";
import { isSafeHttpUrl } from "./validation";

/**
 * Other ways to adjust Discover preferences besides typing: text read from a screenshot, or the words
 * in a product link's web address. Both use the same deterministic word rules as live search. A value
 * is only set when the text states it clearly; everything else is left alone.
 */

/** Stated attributes become "prefer" settings (never must-have: the user didn't say "must"). */
export function updatesFromText(text: string, emptyNote: string): NlResult {
  const found = extractAttributes(text);
  const updates: NlResult["updates"] = {};
  for (const a of ATTRIBUTES) if (found[a]) updates[a] = { mode: "prefer", value: found[a]! };
  return { updates, notes: Object.keys(updates).length ? [] : [emptyNote] };
}

/**
 * We never open or fetch links. All we can do is read the words in the address itself, e.g.
 * https://shop.example/black-leather-tote -> "black leather tote". Returns null for anything that
 * isn't a safe public http(s) URL.
 */
export function wordsFromUrl(raw: string): string | null {
  const t = raw.trim();
  if (!isSafeHttpUrl(t)) return null;
  let path = new URL(t).pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep the raw path */
  }
  return path.replace(/[-_+/.]+/g, " ").replace(/\b\d+\b/g, " ").replace(/\s+/g, " ").trim();
}
