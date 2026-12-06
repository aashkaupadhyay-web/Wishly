import { describe, expect, it } from "vitest";
import { OPTIONS } from "@/lib/config";
import { extractAttributes } from "@/lib/extract";
import { parseRequest } from "@/lib/nlsearch";
import { ATTRIBUTES } from "@/lib/types";
import { scoreParserCase, scoreTitleCase, summarizeParser, summarizeTitles, type TitlePrediction } from "../eval/metrics";
import { PARSER_CASES } from "../eval/parser-cases";
import { TITLE_CASES } from "../eval/title-cases";

describe("gold sets are well-formed", () => {
  it("have unique ids and only vocabulary values (a typo in a label would silently skew scores)", () => {
    for (const set of [PARSER_CASES.map((c) => c.id), TITLE_CASES.map((c) => c.id)]) expect(new Set(set).size).toBe(set.length);
    for (const c of PARSER_CASES)
      for (const [attr, p] of Object.entries(c.expected)) {
        if (p.mode === "ignore") expect(p.value, c.id).toBeNull();
        else expect(OPTIONS[attr as keyof typeof OPTIONS], `${c.id}.${attr}`).toContain(p.value);
      }
    for (const c of TITLE_CASES)
      for (const a of ATTRIBUTES) if (c.gold[a]) expect(OPTIONS[a], `${c.id}.${a}`).toContain(c.gold[a]);
  });

  it("cover the failure modes we claim to test", () => {
    const groups = new Set(PARSER_CASES.map((c) => c.group));
    for (const g of ["basic", "modes", "synonyms", "multi", "unsupported", "adversarial", "noisy"]) expect(groups).toContain(g);
    expect(TITLE_CASES.filter((c) => c.trap).length).toBeGreaterThanOrEqual(10);
  });
});

describe("metrics", () => {
  const c = PARSER_CASES.find((x) => x.id === "m01")!; // color/material/category all "must"
  it("requires attribute, mode AND value to match", () => {
    const ok = scoreParserCase(c, { updates: { color: { mode: "must", value: "Black" }, material: { mode: "must", value: "Leather" }, category: { mode: "must", value: "Tote" } }, notes: [] });
    expect(ok.exact).toBe(true);
    const wrongMode = scoreParserCase(c, { updates: { color: { mode: "prefer", value: "Black" }, material: { mode: "must", value: "Leather" }, category: { mode: "must", value: "Tote" } }, notes: [] });
    expect(wrongMode.wrong).toEqual(["color"]);
    expect(wrongMode.exact).toBe(false);
  });
  it("separates invented attributes from wrong ones", () => {
    const s = scoreParserCase(c, { updates: { hardware: { mode: "must", value: "Gold" } }, notes: [] });
    expect(s.invented).toEqual(["hardware"]);
    expect(s.fn).toBe(3);
  });
  it("classifies title cells as correct / missed / wrong / invented", () => {
    const t = TITLE_CASES.find((x) => x.id === "t39")!; // Tote, Black, Leather, Medium
    const none = Object.fromEntries(ATTRIBUTES.map((a) => [a, null])) as TitlePrediction;
    const s = scoreTitleCase(t, { ...none, category: "Tote", color: "Brown", hardware: "Gold" });
    expect(s.correct).toEqual(["category"]);
    expect(s.wrong).toEqual(["color"]);
    expect(s.invented).toEqual(["hardware"]);
    expect(s.missed.sort()).toEqual(["material", "size"]);
    const sum = summarizeTitles([s]);
    expect(sum.falseClaims).toBe(2);
  });
});

describe("rules baseline (regression floor; the numbers are reported in docs/EVALUATION.md)", () => {
  it("preference parser: precision stays perfect and recall doesn't regress", () => {
    const s = summarizeParser(PARSER_CASES.map((c) => scoreParserCase(c, parseRequest(c.text))));
    expect(s.precision).toBe(1); // the rules never guess
    expect(s.recall).toBeGreaterThanOrEqual(0.9);
    expect(s.inventedCount).toBe(0);
  });

  it("listing extraction: no invented or wrong values on the gold titles (including the traps)", () => {
    const scores = TITLE_CASES.map((c) => scoreTitleCase(c, extractAttributes(c.title) as TitlePrediction));
    const s = summarizeTitles(scores);
    expect(scores.filter((x) => x.wrong.length || x.invented.length).map((x) => x.id)).toEqual([]);
    expect(s.recall).toBeGreaterThanOrEqual(0.9);
  });

  it("rule fixes found by the evaluation hold", () => {
    expect(extractAttributes("Rose Gold Hardware Satchel").hardware).toBeNull();
    expect(extractAttributes("Gold Hardware Satchel").hardware).toBe("Gold");
    expect(extractAttributes("Leather-Look Tote").material).toBeNull();
    expect(extractAttributes("Leather Tote").material).toBe("Leather");
    expect(extractAttributes("Faux Suede Hobo").material).toBeNull();
    expect(extractAttributes("Suede Hobo").material).toBe("Suede");
    expect(extractAttributes("Large Capacity Crossbody Bag").size).toBeNull();
    expect(extractAttributes("Large Tote Bag").size).toBe("Large");
  });
});
