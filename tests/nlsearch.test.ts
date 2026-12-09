import { describe, expect, it } from "vitest";
import { parseRequest } from "@/lib/nlsearch";

describe("natural-language preferences (rules, no AI)", () => {
  it("turns a simple description into preferences", () => {
    const { updates } = parseRequest("black leather tote with a zipper");
    expect(updates.color).toEqual({ mode: "prefer", value: "Black" });
    expect(updates.material).toEqual({ mode: "prefer", value: "Leather" });
    expect(updates.category).toEqual({ mode: "prefer", value: "Tote" });
    expect(updates.closure).toEqual({ mode: "prefer", value: "Zipper" });
    expect(updates.size).toBeUndefined();
  });

  it("reads must / prefer / don't-care cues per clause", () => {
    const { updates } = parseRequest("must be leather, prefer black, don't care about size");
    expect(updates.material).toEqual({ mode: "must", value: "Leather" });
    expect(updates.color).toEqual({ mode: "prefer", value: "Black" });
    expect(updates.size).toEqual({ mode: "ignore", value: null });
  });

  it("applies a cue to every attribute in its clause", () => {
    const { updates } = parseRequest("I need a medium crossbody in brown suede");
    expect(updates).toMatchObject({
      size: { mode: "must", value: "Medium" },
      category: { mode: "must", value: "Crossbody" },
      color: { mode: "must", value: "Brown" },
      material: { mode: "must", value: "Suede" },
    });
  });

  it("understands 'any color' and later clauses override earlier ones", () => {
    expect(parseRequest("any color").updates.color).toEqual({ mode: "ignore", value: null });
    const { updates } = parseRequest("black tote, only brown");
    expect(updates.color).toEqual({ mode: "must", value: "Brown" });
  });

  it("does not guess at exclusions or ranges", () => {
    const neg = parseRequest("not leather, black");
    expect(neg.updates.material).toBeUndefined();
    expect(neg.updates.color).toEqual({ mode: "prefer", value: "Black" });
    expect(neg.notes.join(" ")).toMatch(/Exclusions/);
    const range = parseRequest("medium or larger tote");
    expect(range.updates.size).toBeUndefined();
    expect(range.notes.join(" ")).toMatch(/ranges/);
  });

  it("leaves ambiguous values unknown and explains when nothing is understood", () => {
    expect(parseRequest("black and brown tote").updates.color).toEqual({ mode: "prefer", value: "Brown" }); // later clause wins, never a blend
    const none = parseRequest("something nice please");
    expect(none.updates).toEqual({});
    expect(none.notes[0]).toMatch(/couldn't find/);
    expect(parseRequest("   ").notes[0]).toMatch(/Type what/);
  });

  it("reads a budget: prefer by default, must only with must wording in the same clause", () => {
    const cases = [
      ["under $200 black tote", "prefer", 200],
      ["black leather tote, must be under $149.99", "must", 149.99],
      ["a tote up to 300 dollars", "prefer", 300],
      ["budget of $1,250 and a satchel", "prefer", 1250],
      ["$120 or less", "prefer", 120],
      ["black tote, leather only, under $200", "prefer", 200],
      ["max $90, zipper", "prefer", 90],
      ["I need a crossbody under 150 dollars", "must", 150],
    ] as const;
    for (const [text, mode, max] of cases) {
      expect(parseRequest(text).budget, text).toEqual({ mode, max });
    }
  });

  it("does not invent a budget from vague words or unrelated numbers", () => {
    const cheap = parseRequest("cheap black tote");
    expect(cheap.budget).toBeUndefined();
    expect(cheap.updates.color).toEqual({ mode: "prefer", value: "Black" });
    expect(cheap.notes.join(" ")).toMatch(/need a number/);
    expect(parseRequest("tote for 5 days").budget).toBeUndefined();
  });
});
