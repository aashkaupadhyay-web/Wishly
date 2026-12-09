import { extractAttributes } from "./extract";
import type { NlResult } from "./nlsearch";
import { ATTRIBUTES, type Attribute } from "./types";
import { isSafeHttpUrl } from "./validation";

/**
 * Other ways to adjust Discover preferences besides typing: text read from a screenshot, or the words
 * in a product link's web address. Both use the same deterministic word rules as live search. A value
 * is only set when the text states it clearly; everything else is left alone.
 */

/** Stated attributes become "prefer" settings (never must-have: the user didn't say "must"). */
export function updatesFromAttributes(found: Partial<Record<Attribute, string | null>>, emptyNote: string): NlResult {
  const updates: NlResult["updates"] = {};
  for (const a of ATTRIBUTES) if (found[a]) updates[a] = { mode: "prefer", value: found[a]! };
  return { updates, notes: Object.keys(updates).length ? [] : [emptyNote] };
}

export const updatesFromText = (text: string, emptyNote: string): NlResult => updatesFromAttributes(extractAttributes(text), emptyNote);

/** Page details first; fill any attribute the page didn't state from the words in the address. */
export function mergeAttributes(
  page: Partial<Record<Attribute, string | null>>,
  fromAddress: Partial<Record<Attribute, string | null>>,
): Partial<Record<Attribute, string | null>> {
  const out: Partial<Record<Attribute, string | null>> = {};
  for (const a of ATTRIBUTES) out[a] = page[a] || fromAddress[a] || null;
  return out;
}

/**
 * The words in a link's address, e.g. https://shop.example/black-leather-tote -> "black leather tote".
 * This never touches the network; it is the fallback when the page itself can't be read (or the link
 * reader is switched off). Returns null for anything that isn't a safe public http(s) URL.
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
