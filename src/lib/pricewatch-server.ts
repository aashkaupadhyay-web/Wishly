import "server-only";
import { createAdminClient } from "./supabase/admin";
import { RECHECK_DAYS, TRACKER_MONTHLY_LIMIT, decide, dropMessage, matchListing, watchQuery } from "./pricewatch";
import { liveConfig, supabaseDeps } from "./serpapi/runtime";
import { liveSearch } from "./serpapi/search";

export interface CheckSummary {
  checked: number;
  alerts: number;
  stoppedBecause: "quota" | "time" | "not_configured" | null;
}

interface WatchRow {
  id: string;
  user_id: string;
  wishlist_item_id: string;
  target_price: number | string;
  listing_title: string;
  listing_url: string | null;
  listing_retailer: string | null;
  alerted_at: string | null;
}

/**
 * Scheduled job (service role, server only). For each watch that hasn't been read in RECHECK_DAYS:
 * one fresh SerpAPI search (cache bypassed, credit reserved first, counted against the tracker cap),
 * find the user's confirmed listing, store its price, and create ONE in-app alert when it is at or
 * below the user's target. Never retries; stops when the tracker budget is spent.
 */
export async function runPriceChecks(opts: { maxWatches?: number; deadlineMs?: number } = {}): Promise<CheckSummary> {
  const summary: CheckSummary = { checked: 0, alerts: 0, stoppedBecause: null };
  if (!liveConfig().available) return { ...summary, stoppedBecause: "not_configured" };

  const admin = createAdminClient();
  const started = Date.now();
  const since = new Date(Date.now() - RECHECK_DAYS * 86_400_000).toISOString();
  const { data: due } = await admin
    .from("price_watches")
    .select("id, user_id, wishlist_item_id, target_price, listing_title, listing_url, listing_retailer, alerted_at")
    .eq("active", true)
    .or(`last_checked_at.is.null,last_checked_at.lt.${since}`)
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .limit(opts.maxWatches ?? 8);

  const base = supabaseDeps();
  const deps = {
    ...base,
    cacheGet: async () => null, // a price check must be fresh, never a 14-day-old cached search
    async reserve() {
      const { data, error } = await admin.rpc("reserve_tracker_search", { p_tracker_limit: TRACKER_MONTHLY_LIMIT });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      return { allowed: Boolean(row?.allowed), used: Number(row?.used ?? 0) };
    },
  };

  for (const w of (due ?? []) as WatchRow[]) {
    if (Date.now() - started > (opts.deadlineMs ?? 45_000)) return { ...summary, stoppedBecause: "time" };
    const res = await liveSearch(watchQuery(w.listing_title), deps);
    if (res.status === "quota_exhausted") return { ...summary, stoppedBecause: "quota" };
    summary.checked++;
    const now = new Date().toISOString();

    if (res.status !== "ok") {
      // A credit may have been spent; record the attempt so we don't hammer, and try again next week.
      await admin.from("price_watches").update({ last_checked_at: now, last_status: "error" }).eq("id", w.id);
      continue;
    }

    const hit = matchListing(w, res.products);
    const target = Number(w.target_price);
    const price = hit && typeof hit.price === "number" ? hit.price : null;
    const d = decide(target, w.alerted_at !== null, hit !== null, price);
    await admin
      .from("price_watches")
      .update({ last_checked_at: now, last_status: d.status, ...(price !== null ? { last_price: price } : {}), ...(d.rearm ? { alerted_at: null } : {}) })
      .eq("id", w.id);

    if (d.notify && price !== null) {
      // Claim the alert first (only one concurrent run can flip alerted_at from null).
      const { data: claimed } = await admin.from("price_watches").update({ alerted_at: now }).eq("id", w.id).is("alerted_at", null).select("id");
      if (claimed && claimed.length > 0) {
        const { data: item } = await admin.from("wishlist_items").select("product_name").eq("id", w.wishlist_item_id).maybeSingle();
        const msg = dropMessage(item?.product_name ?? w.listing_title, price, target, w.listing_retailer);
        await admin.from("notifications").insert({ user_id: w.user_id, wishlist_item_id: w.wishlist_item_id, kind: "price_drop", ...msg });
        summary.alerts++;
      }
    }
  }
  return summary;
}
