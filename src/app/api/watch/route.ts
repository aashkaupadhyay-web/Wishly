import { NextResponse } from "next/server";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { MAX_WATCHES_PER_USER } from "@/lib/pricewatch";
import { watchCreateSchema } from "@/lib/validation";

/** Start tracking a saved product at the listing the user confirmed. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const parsed = watchCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid input", 422);
  const { wishlistItemId, targetPrice, listing } = parsed.data;

  const { count, error: countError } = await auth.supabase.from("price_watches").select("id", { count: "exact", head: true });
  if (countError) return jsonError("Price tracking isn't set up yet.", 503);
  if ((count ?? 0) >= MAX_WATCHES_PER_USER)
    return jsonError(`You can track up to ${MAX_WATCHES_PER_USER} products. Remove one first.`, 409);

  const now = new Date().toISOString();
  const { data, error } = await auth.supabase
    .from("price_watches")
    .insert({
      user_id: auth.user.id,
      wishlist_item_id: wishlistItemId,
      target_price: targetPrice,
      listing_title: listing.title,
      listing_url: listing.url,
      listing_retailer: listing.retailer,
      // The user just saw this price in a fresh search, so the first weekly check can wait.
      last_price: listing.price,
      last_checked_at: listing.price === null ? null : now,
      last_status: listing.price === null ? null : "ok",
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("That product is already being tracked.", 409);
    if (error.code === "42501") return jsonError("Not found", 404); // RLS: not the caller's item
    return jsonError("Could not start tracking", 500);
  }
  return NextResponse.json({ id: data.id }, { status: 201 });
}
