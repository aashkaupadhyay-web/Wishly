import { describe, expect, it } from "vitest";
import { describedProduct } from "@/lib/describe";
import { parseRequest } from "@/lib/nlsearch";

describe("Describe it: typed text -> product form values", () => {
  it("fills only what the text states and builds a plain starting name", () => {
    const d = describedProduct(parseRequest("black leather tote with gold hardware and a zipper, medium"));
    expect(d.fields).toMatchObject({ color: "Black", material: "Leather", category: "Tote", hardware: "Gold", closure: "Zipper", size: "Medium" });
    expect(d.fields.style).toBeUndefined();
    expect(d.name).toBe("Black leather tote");
    expect(d.filled).toEqual(expect.arrayContaining(["color", "material", "category", "hardware", "closure", "size"]));
  });

  it("ignores don't-care and budgets (they don't describe a product)", () => {
    const d = describedProduct(parseRequest("black tote, don't care about size, under $200"));
    expect(d.fields).toEqual({ color: "Black", category: "Tote" });
    expect(d.name).toBe("Black tote");
  });

  it("treats must/prefer wording the same: both are values for the product", () => {
    expect(describedProduct(parseRequest("must be suede")).fields.material).toBe("Suede");
  });

  it("returns nothing (and no invented name) when nothing is recognised", () => {
    const d = describedProduct(parseRequest("something nice please"));
    expect(d).toEqual({ fields: {}, name: "", filled: [] });
  });

  it("accepts the AI interpreter's shape too (already whitelisted by the server)", () => {
    const d = describedProduct({ updates: { color: { mode: "prefer", value: "Blue" }, size: { mode: "ignore", value: null } } });
    expect(d.fields).toEqual({ color: "Blue" });
    expect(d.name).toBe("Blue");
  });
});
