import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { fetchPage, REASON_TEXT } from "@/lib/linkreader/fetch";
import { readPage } from "@/lib/linkreader/page";
import { linkReaderEnabled } from "@/lib/linkreader/runtime";
import { extractAttributes } from "@/lib/extract";
import { mergeAttributes, wordsFromUrl } from "@/lib/sources";
import { isSafeHttpUrl } from "@/lib/validation";

export const maxDuration = 15;

const schema = z.object({ url: z.string().trim().max(2048).refine(isSafeHttpUrl, "Enter a valid public http(s) link") });

// Best-effort per-instance throttle: each call makes an outbound request on the user's behalf.
const hits = new Map<string, number[]>();
const LIMIT = 10;
const WINDOW_MS = 60_000;
function throttled(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

/**
 * Reads the public product details of ONE page the signed-in user pasted (link-preview style).
 * Always answers 200 with a usable result: if the page can't be read, it falls back to the words in
 * the address and says why. Never returns raw HTML, and never stores or logs the URL.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Enter a valid public http(s) link", 422);
  const { url } = parsed.data;

  const fromAddress = extractAttributes(wordsFromUrl(url) ?? "");
  const addressOnly = (note: string | null) =>
    NextResponse.json({ source: "address", attributes: fromAddress, name: null, retailer: null, description: null, image_url: null, price: null, note });

  if (!linkReaderEnabled()) return addressOnly("Reading pages is switched off, so only the words in the address were used.");
  if (throttled(auth.user.id)) return addressOnly("Too many links at once; only the words in the address were used.");

  const page = await fetchPage(url);
  if (!page.ok) {
    console.error("[read-link]", new URL(url).hostname, page.reason); // host + reason only, never the full URL
    return addressOnly(`${REASON_TEXT[page.reason]} Used the words in the address instead.`);
  }
  const info = readPage(page.html, page.finalUrl);
  if (!info.found) {
    console.error("[read-link]", new URL(url).hostname, info.blockedPage ? "bot-wall page" : "no product details");
    return addressOnly(
      info.blockedPage
        ? "The site showed a verification page instead of the product (we don't try to get around that). Used the words in the address instead."
        : "That page didn't share any product details. Used the words in the address instead.",
    );
  }
  return NextResponse.json({
    source: "page",
    name: info.name,
    retailer: info.retailer,
    description: info.description,
    image_url: info.image_url,
    price: info.price,
    attributes: mergeAttributes(info.attributes, fromAddress),
    note: null,
  });
}
