import { describe, expect, it } from "vitest";
import { CATALOG } from "@/data/catalog";
import { SCORE_WEIGHTS } from "@/lib/config";
import { budgetStatus, coverageOf, defaultPreferences, effectiveBudget, explain, recommend, scoreCandidate, valuesMatch } from "@/lib/engine/match";
import type { Preferences, Product } from "@/lib/types";

const base: Product = {
  source: "wishlist", name: "My Bag", retailer: "Somewhere", product_url: "https://shop.example/my-bag",
  image_url: null, category: "Tote", subcategory: null, color: "Black", material: "Leather", style: "Structured",
  silhouette: null, hardware: "Gold", closure: "Zipper", size: "Medium", shape: null, description: null,
};

const mk = (over: Partial<Product>): Product => ({ ...base, source: "catalog", name: `C-${Math.random()}`, product_url: null, ...over });

/** The example from the brief. */
const prefs: Preferences = {
  category: { mode: "ignore", value: "Tote" },
  color: { mode: "prefer", value: "Black" },
  material: { mode: "must", value: "Leather" },
  style: { mode: "prefer", value: "Structured" },
  silhouette: { mode: "ignore", value: null },
  hardware: { mode: "ignore", value: "Gold" },
  closure: { mode: "must", value: "Zipper" },
  size: { mode: "prefer", value: "Medium" },
};

describe("weights", () => {
  it("the five brief attributes total 100", () => {
    const { color, material, style, silhouette, hardware, size } = SCORE_WEIGHTS;
    expect(color + material + style + silhouette + hardware + size).toBe(100);
  });
});

describe("matching rules", () => {
  it("leather and vegan leather are not equivalent", () => {
    expect(valuesMatch("material", "Leather", "Vegan Leather")).toBe(false);
  });
  it("configured equivalences work, unconfigured do not", () => {
    expect(valuesMatch("color", "Black", "Jet Black")).toBe(true);
    expect(valuesMatch("color", "Black", "Brown")).toBe(false);
    expect(valuesMatch("category", "Tote", "Structured Tote")).toBe(false);
  });
  it("unknown and Other never match, even each other", () => {
    expect(valuesMatch("color", null, null)).toBe(false);
    expect(valuesMatch("color", "Other", "Other")).toBe(false);
  });
});

describe("hard filtering", () => {
  it("enforces must-haves and excludes unknown required attributes", () => {
    const res = recommend(base, [
      mk({ name: "ok" }),
      mk({ name: "wrong material", material: "Suede" }),
      mk({ name: "vegan", material: "Vegan Leather" }),
      mk({ name: "unknown closure", closure: null }),
      mk({ name: "other closure", closure: "Other" }),
    ], prefs, 10);
    expect(res.recommendations.map((r) => r.product.name)).toEqual(["ok"]);
    expect(res.excluded.mustFail).toBe(2);
    expect(res.excluded.unknownRequired).toBe(2);
  });

  it("excludes the original product (by URL or name) and duplicates", () => {
    const res = recommend(base, [
      mk({ name: "same url", product_url: "https://www.shop.example/my-bag/#x" }),
      mk({ name: "My Bag", retailer: "Somewhere" }),
      mk({ name: "dup", product_url: "https://a.example/dup" }),
      mk({ name: "dup2", product_url: "https://a.example/dup" }),
      mk({ name: "Dup", product_url: "https://b.example/other" }),
    ], prefs, 10);
    expect(res.excluded.sameProduct).toBe(2);
    expect(res.excluded.duplicate).toBe(2);
    expect(res.recommendations).toHaveLength(1);
  });

  it("ignores a must-have that has no target value rather than matching everything", () => {
    const p: Preferences = { ...prefs, hardware: { mode: "must", value: null } };
    const res = recommend(base, [mk({ name: "a", hardware: "Silver" })], p);
    expect(res.recommendations).toHaveLength(1);
  });
});

describe("scoring and ranking", () => {
  it("scores only Prefer attributes, normalised by their weights", () => {
    // preferred: color 25 + style 15 + size 15 = 55
    expect(scoreCandidate(mk({}), prefs)).toBe(100);
    expect(scoreCandidate(mk({ style: "Classic" }), prefs)).toBe(72.7); // 40/55
    expect(scoreCandidate(mk({ color: "Brown", style: "Classic" }), prefs)).toBe(27.3); // 15/55
    // hardware is "don't care": a differing value does not change the score
    expect(scoreCandidate(mk({ hardware: "Silver" }), prefs)).toBe(100);
  });

  it("gives no points for unknown attributes", () => {
    expect(scoreCandidate(mk({ size: null }), prefs)).toBe(72.7); // 40/55
  });

  it("ranks by score and returns at most three by default", () => {
    const res = recommend(base, [
      mk({ name: "low", color: "Brown", style: "Classic", size: "Large" }),
      mk({ name: "top" }),
      mk({ name: "mid", style: "Classic" }),
      mk({ name: "mid2", size: "Small" }),
    ], prefs);
    expect(res.recommendations).toHaveLength(3);
    expect(res.recommendations[0].product.name).toBe("top");
    const scores = res.recommendations.map((r) => r.score!);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it("breaks ties by Google's result order before alphabetical", () => {
    const res = recommend(base, [
      mk({ name: "A first alphabetically", source: "serpapi", rank: 7 }),
      mk({ name: "Z but Google's top result", source: "serpapi", rank: 0 }),
    ], prefs, 10);
    expect(res.recommendations.map((r) => r.product.name)).toEqual(["Z but Google's top result", "A first alphabetically"]);
  });

  it("reports coverage and the match rate among confirmed details separately from the score", () => {
    // preferred: color, style, size. This listing only states color + style, and both match.
    const r = recommend(base, [mk({ name: "partial", size: null })], prefs).recommendations[0];
    expect(r.score).toBe(72.7); // unknown size earns nothing
    expect(r.coverage).toEqual({ total: 3, confirmed: 2, matches: 2 });
    expect(r.confirmedScore).toBe(100);
  });

  it("uses the confirmed match rate as a tie-breaker when scores are equal", () => {
    // Both earn only size (15/55). A also states a mismatching color; B states nothing else.
    const a = mk({ name: "A", color: "Brown", style: null });
    const b = mk({ name: "B", color: null, style: null });
    const res = recommend(base, [a, b], prefs, 10);
    expect(res.recommendations[0].score).toBe(res.recommendations[1].score);
    expect(res.recommendations.map((r) => r.product.name)).toEqual(["B", "A"]);
    expect(res.recommendations[0].confirmedScore).toBe(100);
    expect(res.recommendations[1].confirmedScore).toBe(37.5);
  });

  it("returns null scores (not a fake 100) when nothing is preferred", () => {
    const none: Preferences = { ...prefs, color: { mode: "ignore", value: null }, style: { mode: "ignore", value: null }, size: { mode: "ignore", value: null } };
    const res = recommend(base, [mk({ name: "a" })], none);
    expect(res.recommendations[0].score).toBeNull();
    expect(res.recommendations[0].explanation).toMatch(/not scored/);
  });

  it("shows fewer than three honestly with a notice, and a notice for zero", () => {
    const one = recommend(base, [mk({ name: "a" })], prefs);
    expect(one.recommendations).toHaveLength(1);
    expect(one.notice).toMatch(/Only 1/);
    const zero = recommend(base, [mk({ material: "Suede" })], prefs);
    expect(zero.recommendations).toHaveLength(0);
    expect(zero.notice).toMatch(/must-have/);
  });
});

describe("explanations", () => {
  it("reflects the actual comparison", () => {
    const res = recommend(base, [mk({ name: "x", hardware: "Silver", size: "Small" })], {
      ...prefs, hardware: { mode: "prefer", value: "Gold" },
    });
    const r = res.recommendations[0];
    expect(r.explanation).toContain("Matches your preferred black color and structured style");
    expect(r.explanation).toContain("required leather material and zipper closure");
    expect(r.explanation).toContain("main difference is");
    expect(r.matched).toContain("color");
    expect(r.differences).toEqual(expect.arrayContaining(["hardware", "size"]));
  });

  it("flags unconfirmed preferred attributes instead of claiming them", () => {
    const res = recommend(base, [mk({ name: "x", size: null })], prefs);
    expect(res.recommendations[0].explanation).toContain("Not confirmed by the listing: size");
    expect(res.recommendations[0].unknown).toContain("size");
  });

  it("never claims a match when nothing matched", () => {
    const cell = { attribute: "color", mode: "prefer", original: "Black", candidate: null, status: "unknown", mustSatisfied: false } as const;
    expect(explain([{ ...cell, attribute: "color" }], 0)).toMatch(/Not confirmed|No attributes could be confirmed/);
    expect(explain([], null)).toMatch(/haven't chosen any preferences/);
  });
});

describe("defaults and catalog", () => {
  it("defaults to preferring known attributes of the original", () => {
    const d = defaultPreferences(base);
    expect(d.color).toEqual({ mode: "prefer", value: "Black" });
    expect(d.silhouette.mode).toBe("ignore");
  });

  it("catalog is large, unique and diverse across every attribute", () => {
    expect(CATALOG).toHaveLength(150);
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(150);
    expect(new Set(CATALOG.map((c) => c.name)).size).toBe(150);
    expect(new Set(CATALOG.map((c) => c.product_url)).size).toBe(150);
    const count = (key: "category" | "color" | "material" | "hardware" | "closure" | "size" | "silhouette" | "style", value: string) =>
      CATALOG.filter((c) => c[key] === value).length;
    for (const [key, values, min] of [
      ["category", ["Tote", "Shoulder Bag", "Crossbody", "Satchel", "Bucket Bag", "Top-Handle"], 15],
      ["color", ["Black", "Brown", "Tan", "White", "Beige", "Red", "Blue", "Green", "Gray", "Pink"], 8],
      ["material", ["Leather", "Vegan Leather", "Suede", "Canvas", "Nylon"], 10],
      ["hardware", ["Gold", "Silver", "Brass", "Black"], 15],
      ["closure", ["Zipper", "Magnetic Snap", "Buckle", "Open Top", "Drawstring"], 6],
      ["size", ["Mini", "Small", "Medium", "Large"], 10],
      ["silhouette", ["Structured", "Slouchy", "Boxy", "Rounded", "Trapezoid"], 8],
      ["style", ["Structured", "Slouchy", "Minimalist", "Classic", "Casual"], 8],
    ] as const)
      for (const v of values) expect(count(key, v), `${key}=${v}`).toBeGreaterThanOrEqual(min);
    // A realistic share of limited listings (some unknown attributes) for exercising must-have exclusion.
    const limited = CATALOG.filter((c) => [c.color, c.material, c.style, c.silhouette, c.hardware, c.closure, c.size].some((v) => v === null));
    expect(limited.length).toBeGreaterThanOrEqual(6);
    expect(limited.length).toBeLessThan(40);
    // Internal consistency: mini names are mini, drawstring buckets have drawstrings.
    for (const c of CATALOG.filter((c) => /\bMini\b/.test(c.name) && c.size)) expect(["Mini", "Small"]).toContain(c.size);
  });

  it("catalog has enough variety and works end to end", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(30);
    expect(new Set(CATALOG.map((c) => c.category)).size).toBeGreaterThanOrEqual(6);
    const res = recommend(base, CATALOG, prefs);
    expect(res.recommendations.length).toBe(3);
    for (const r of res.recommendations) {
      expect(r.product.material).toBe("Leather");
      expect(r.product.closure).toBe("Zipper");
    }
  });
});

describe("budget (price preference)", () => {
  const none: Preferences = {
    category: { mode: "ignore", value: null }, color: { mode: "ignore", value: null }, material: { mode: "ignore", value: null },
    style: { mode: "ignore", value: null }, silhouette: { mode: "ignore", value: null }, hardware: { mode: "ignore", value: null },
    closure: { mode: "ignore", value: null }, size: { mode: "ignore", value: null },
  };
  const cheap = mk({ name: "Cheap", price: 80 });
  const exact = mk({ name: "Exact", price: 150 });
  const dear = mk({ name: "Dear", price: 300 });
  const noPrice = mk({ name: "NoPrice", price: null });

  it("only counts a usable budget", () => {
    expect(effectiveBudget({ mode: "ignore", max: 100 })).toBeNull();
    expect(effectiveBudget({ mode: "must", max: null })).toBeNull();
    expect(effectiveBudget({ mode: "must", max: 0 })).toBeNull();
    expect(effectiveBudget({ mode: "prefer", max: 100 })).toEqual({ mode: "prefer", max: 100 });
  });

  it("within budget matches (inclusive), over differs, no price is unknown", () => {
    expect(budgetStatus(150, 150)).toBe("match");
    expect(budgetStatus(150.01, 150)).toBe("differ");
    expect(budgetStatus(null, 150)).toBe("unknown");
  });

  it("a must budget excludes over-budget and unknown-price products", () => {
    const r = recommend(base, [cheap, exact, dear, noPrice], none, 10, { mode: "must", max: 150 });
    expect(r.recommendations.map((x) => x.product.name).sort()).toEqual(["Cheap", "Exact"]);
    expect(r.excluded.mustFail).toBe(1);
    expect(r.excluded.unknownRequired).toBe(1);
    expect(r.recommendations[0].budget?.mode).toBe("must");
  });

  it("a prefer budget scores points only for confirmed in-budget prices", () => {
    const b = { mode: "prefer" as const, max: 150 };
    expect(scoreCandidate(cheap, none, b)).toBe(100);
    expect(scoreCandidate(dear, none, b)).toBe(0);
    expect(scoreCandidate(noPrice, none, b)).toBe(0);
    expect(coverageOf(noPrice, none, b).coverage).toMatchObject({ total: 1, confirmed: 0 });
    expect(coverageOf(cheap, none, b).coverage).toMatchObject({ total: 1, confirmed: 1, matches: 1 });
  });

  it("ignore mode or no max changes nothing and reports no budget", () => {
    const r = recommend(base, [cheap, dear], none, 10, { mode: "ignore", max: 10 });
    expect(r.recommendations).toHaveLength(2);
    expect(r.recommendations[0].budget).toBeNull();
    expect(r.recommendations[0].price).not.toBeNull();
  });

  it("explanations mention the budget honestly", () => {
    const r = recommend(base, [dear, noPrice], none, 10, { mode: "prefer", max: 150 });
    const byName = Object.fromEntries(r.recommendations.map((x) => [x.product.name, x.explanation]));
    expect(byName.Dear).toContain("$300");
    expect(byName.NoPrice).toMatch(/price/i);
  });

  it("sample catalog prices exist for most bags, stay in range, and some are unknown", () => {
    const priced = CATALOG.filter((p) => p.price != null);
    expect(priced.length).toBeGreaterThan(CATALOG.length * 0.8);
    expect(priced.length).toBeLessThan(CATALOG.length);
    for (const p of priced) expect(p.price!).toBeGreaterThanOrEqual(25);
  });
});

describe("unconfirmed tier (must-have the listing doesn't state)", () => {
  const mustLeatherZip: Preferences = {
    category: { mode: "ignore", value: null }, color: { mode: "prefer", value: "Black" },
    material: { mode: "must", value: "Leather" }, style: { mode: "ignore", value: null },
    silhouette: { mode: "ignore", value: null }, hardware: { mode: "ignore", value: null },
    closure: { mode: "must", value: "Zipper" }, size: { mode: "ignore", value: null },
  };
  const confirmed = mk({ name: "Confirmed", material: "Leather", closure: "Zipper" });
  const silent = mk({ name: "Silent", material: "Leather", closure: null });
  const contradicts = mk({ name: "Contradicts", material: "Canvas", closure: null });

  it("keeps listings that merely don't state a must-have apart from confirmed matches", () => {
    const r = recommend(base, [confirmed, silent, contradicts], mustLeatherZip, 10);
    expect(r.recommendations.map((x) => x.product.name)).toEqual(["Confirmed"]);
    expect(r.unconfirmed.map((x) => x.product.name)).toEqual(["Silent"]);
    expect(r.excluded).toMatchObject({ mustFail: 1, unknownRequired: 1 });
  });

  it("never lets an unconfirmed listing outrank or join the confirmed list, and a contradiction always excludes", () => {
    const r = recommend(base, [silent, contradicts], mustLeatherZip, 10);
    expect(r.recommendations).toHaveLength(0);
    expect(r.unconfirmed.map((x) => x.product.name)).toEqual(["Silent"]);
    expect(r.unconfirmed[0].unknown).toContain("closure");
    expect(r.notice).toMatch(/must-have/);
  });
});
