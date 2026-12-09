import { describe, expect, it } from "vitest";
import { decide, dropMessage, matchListing, titleSimilarity, watchQuery } from "@/lib/pricewatch";
import type { Product } from "@/lib/types";
import { watchCreateSchema, watchPatchSchema } from "@/lib/validation";

const listing = (over: Partial<Product>): Product => ({
  source: "serpapi", name: "Atlas Black Leather Tote Bag", retailer: "ExampleShop", product_url: "https://shop.example/atlas",
  image_url: null, category: "Tote", subcategory: null, color: "Black", material: "Leather", style: null, silhouette: null,
  hardware: null, closure: null, size: null, shape: null, description: null, price: 150, ...over,
});

const watch = { listing_title: "Atlas Black Leather Tote Bag", listing_url: "https://shop.example/atlas", listing_retailer: "ExampleShop" };

describe("matching the watched listing", () => {
  it("matches by the same link (www and trailing slash do not matter)", () => {
    const hit = matchListing(watch, [listing({ name: "Totally different title", product_url: "https://www.shop.example/atlas/" })]);
    expect(hit).not.toBeNull();
  });

  it("falls back to same retailer + near-identical title", () => {
    const hit = matchListing(watch, [listing({ product_url: "https://shop.example/other-link", name: "Atlas Black Leather Tote Bag", price: 99 })]);
    expect(hit?.price).toBe(99);
  });

  it("never matches a look-alike: different retailer, or a different title", () => {
    expect(matchListing(watch, [listing({ product_url: "https://other.example/x", retailer: "OtherShop" })])).toBeNull();
    expect(matchListing(watch, [listing({ product_url: "https://shop.example/x", name: "Atlas Brown Suede Crossbody Bag" })])).toBeNull();
  });

  it("title similarity is symmetric-ish and bounded", () => {
    expect(titleSimilarity("black leather tote", "black leather tote")).toBe(1);
    expect(titleSimilarity("black leather tote", "green canvas satchel")).toBe(0);
    expect(titleSimilarity("", "tote")).toBe(0);
  });

  it("builds a short, clean query from the listing title", () => {
    expect(watchQuery("Atlas® Black Leather Tote — Women's (2024) Zip-Top Bag Gold Hardware Large Capacity Extra Words")).toBe(
      "atlas black leather tote women s 2024 zip top bag gold hardware",
    );
  });
});

describe("deciding whether to alert", () => {
  it("alerts once when the price is at or below the target", () => {
    expect(decide(120, false, true, 120)).toEqual({ status: "ok", notify: true, rearm: false });
    expect(decide(120, false, true, 99)).toMatchObject({ notify: true });
    expect(decide(120, true, true, 99)).toMatchObject({ notify: false, rearm: false });
  });

  it("does not alert above target, and re-arms after the price climbs back", () => {
    expect(decide(120, false, true, 121)).toEqual({ status: "ok", notify: false, rearm: false });
    expect(decide(120, true, true, 121)).toEqual({ status: "ok", notify: false, rearm: true });
  });

  it("never alerts without a confirmed listing and price", () => {
    expect(decide(120, false, false, null)).toEqual({ status: "not_found", notify: false, rearm: false });
    expect(decide(120, false, true, null)).toEqual({ status: "no_price", notify: false, rearm: false });
  });

  it("the message carries the price, target and a staleness caveat", () => {
    const m = dropMessage("My Bag", 99, 120, "ExampleShop");
    expect(m.title).toContain("My Bag");
    expect(m.body).toContain("$99");
    expect(m.body).toContain("$120");
    expect(m.body).toMatch(/can lag/);
  });
});

describe("request validation", () => {
  const ok = {
    wishlistItemId: "11111111-1111-4111-8111-111111111111",
    targetPrice: 120,
    listing: { title: "Atlas", url: "https://shop.example/a", retailer: "ExampleShop", price: 150 },
  };
  it("accepts a sane watch and rejects bad prices and unsafe links", () => {
    expect(watchCreateSchema.safeParse(ok).success).toBe(true);
    expect(watchCreateSchema.safeParse({ ...ok, targetPrice: 0 }).success).toBe(false);
    expect(watchCreateSchema.safeParse({ ...ok, targetPrice: 1e9 }).success).toBe(false);
    expect(watchCreateSchema.safeParse({ ...ok, listing: { ...ok.listing, url: "javascript:alert(1)" } }).success).toBe(false);
    expect(watchCreateSchema.safeParse({ ...ok, listing: { ...ok.listing, url: "http://127.0.0.1/x" } }).success).toBe(false);
  });
  it("patch needs something to change", () => {
    expect(watchPatchSchema.safeParse({}).success).toBe(false);
    expect(watchPatchSchema.safeParse({ active: false }).success).toBe(true);
    expect(watchPatchSchema.safeParse({ targetPrice: -3 }).success).toBe(false);
  });
});
