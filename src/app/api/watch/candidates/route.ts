import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { watchQuery } from "@/lib/pricewatch";
import { liveConfig, supabaseDeps } from "@/lib/serpapi/runtime";
import { liveSearch } from "@/lib/serpapi/search";

export const maxDuration = 30;
const schema = z.object({ wishlistItemId: z.string().uuid() });

// Each new query can cost a credit (repeats are cached), so keep one user from hammering it.
const hits = new Map<string, number[]>();
function throttled(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 5;
}

/** Finds Google Shopping listings (with a price) so the user can confirm which one is the same product. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Invalid request", 422);
  if (!liveConfig().available) return jsonError("Live search is off, so prices can't be tracked right now.", 503);
  if (throttled(auth.user.id)) return jsonError("Too many searches. Try again in a minute.", 429);

  const { data: item } = await auth.supabase
    .from("wishlist_items")
    .select("product_name")
    .eq("id", parsed.data.wishlistItemId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!item) return jsonError("Not found", 404);

  const res = await liveSearch(watchQuery(item.product_name), supabaseDeps());
  if (res.status !== "ok" && res.status !== "cached") return jsonError(res.message ?? "Live search didn't respond.", 502);
  const listings = res.products
    .filter((p) => typeof p.price === "number")
    .slice(0, 10)
    .map((p) => ({ title: p.name, url: p.product_url, retailer: p.retailer, price: p.price as number, image_url: p.image_url }));
  return NextResponse.json({ listings, cached: res.status === "cached" });
}
