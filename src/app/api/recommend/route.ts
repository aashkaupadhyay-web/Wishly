import { NextResponse } from "next/server";
import { jsonError, readJson, requireUser, sameOrigin } from "@/lib/api";
import { recommend } from "@/lib/engine/match";
import { loadCatalog, rowToProduct, type WishlistRow } from "@/lib/products";
import { buildQuery } from "@/lib/serpapi/query";
import { liveConfig, supabaseDeps } from "@/lib/serpapi/runtime";
import { liveSearch, type LiveResult } from "@/lib/serpapi/search";
import type { Preferences, Product } from "@/lib/types";
import { recommendRequestSchema } from "@/lib/validation";

// Google Shopping can take several seconds; give the whole request room on Vercel.
export const maxDuration = 30;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Bad origin", 403);
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const parsed = recommendRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Invalid request", 422);
  const { wishlistItemId, includeLive, budget } = parsed.data;
  const preferences = parsed.data.preferences as Preferences;

  const { data: row } = await auth.supabase
    .from("wishlist_items")
    .select("*")
    .eq("id", wishlistItemId)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (!row) return jsonError("Not found", 404);
  const original = rowToProduct(row as WishlistRow);

  // Source A: seeded catalog (always available).
  const candidates: Product[] = await loadCatalog(auth.supabase);

  // Source B: live Google Shopping, optional and quota-limited. Failure never blocks Source A.
  let live: Pick<LiveResult, "status" | "message" | "query" | "detail"> & { count: number } = {
    status: "disabled",
    message: "Live search is turned off. Showing results from the built-in catalog.",
    query: "",
    count: 0,
  };
  const cfg = liveConfig();
  if (includeLive) {
    if (!cfg.available) {
      live.status = cfg.reason === "disabled" ? "disabled" : "not_configured";
      live.message =
        cfg.reason === "disabled"
          ? "Live search is turned off. Showing results from the built-in catalog."
          : "Live search is not configured. Showing results from the built-in catalog.";
    } else {
      try {
        const res = await liveSearch(buildQuery(original, preferences), supabaseDeps());
        candidates.push(...res.products);
        live = { status: res.status, message: res.message, query: res.query, count: res.products.length, detail: res.detail };
        if (res.status === "error") console.error("[live-search]", res.detail);
      } catch {
        live = { status: "error", message: "Live search didn't respond. Showing results from the built-in catalog.", query: "", count: 0 };
      }
    }
  }

  // ONE engine for both sources.
  const full = recommend(original, candidates, preferences, Number.POSITIVE_INFINITY, budget);
  // When live results are included they lead the page, so the two sources are ranked separately:
  // top 3 live ("liveTop") and top 3 catalog ("top"). Without live results, "top" is the overall ranking.
  const liveOn = includeLive && live.count > 0;
  const isLive = (r: { product: { source?: string } }) => r.product.source === "serpapi";
  const top = (liveOn ? full.recommendations.filter((r) => !isLive(r)) : full.recommendations).slice(0, 3);
  // Same ranking, just sliced: the best live matches that didn't make the overall top 3.
  const liveTop = full.recommendations.filter((r) => isLive(r) && !top.includes(r)).slice(0, 3);
  // Live listings that only failed because they don't STATE a must-have. Shown apart, labeled unconfirmed, never as matches.
  const liveUnconfirmed = full.unconfirmed.filter((r) => r.product.source === "serpapi").slice(0, 3);
  const livePassed = full.recommendations.filter((r) => r.product.source === "serpapi").length;
  const result = { ...full, recommendations: [...top, ...liveTop] };

  // Persist the search + results (best effort; the user still gets results if this fails).
  let searchId: string | null = null;
  let resultIds: (string | null)[] = result.recommendations.map(() => null);
  const { data: search } = await auth.supabase
    .from("recommendation_searches")
    .insert({
      user_id: auth.user.id,
      wishlist_item_id: wishlistItemId,
      source: includeLive && live.count > 0 ? "catalog+live" : "catalog",
      preferences: budget ? { ...preferences, budget } : preferences,
    })
    .select("id")
    .single();
  if (search && result.recommendations.length) {
    searchId = search.id;
    const { data: saved } = await auth.supabase
      .from("recommendation_results")
      .insert(
        result.recommendations.map((r) => ({
          search_id: search.id,
          product_data: r,
          similarity_score: r.score,
          explanation: r.explanation,
        })),
      )
      .select("id"); // RETURNING preserves insert order
    if (saved && saved.length === result.recommendations.length) resultIds = saved.map((s) => s.id);
  }

  return NextResponse.json({
    searchId,
    live,
    considered: result.considered,
    excluded: result.excluded,
    notice: full.recommendations.length < 3 ? full.notice : null,
    liveStats: {
      fetched: live.count,
      passed: livePassed,
      unconfirmed: full.unconfirmed.filter((r) => r.product.source === "serpapi").length,
      hasMustHaves:
        Object.values(preferences).some((p) => p.mode === "must" && Boolean(p.value)) ||
        Boolean(budget && budget.mode === "must" && budget.max),
    },
    recommendations: top.map((r, i) => ({ ...r, resultId: resultIds[i] })),
    liveRecommendations: liveTop.map((r, i) => ({ ...r, resultId: resultIds[top.length + i] })),
    liveUnconfirmed: liveUnconfirmed.map((r) => ({ ...r, resultId: null })),
  });
}
