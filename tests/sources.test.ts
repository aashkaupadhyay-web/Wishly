import { describe, expect, it } from "vitest";
import { updatesFromText, wordsFromUrl } from "@/lib/sources";

describe("preferences from a screenshot's text", () => {
  it("sets stated attributes to Prefer, and nothing else", () => {
    const r = updatesFromText("Atlas Structured Work Tote\nBlack leather with gold-tone hardware\nZip-top closure. Size: medium", "none");
    expect(r.updates).toMatchObject({
      category: { mode: "prefer", value: "Tote" },
      color: { mode: "prefer", value: "Black" },
      material: { mode: "prefer", value: "Leather" },
      hardware: { mode: "prefer", value: "Gold" },
      closure: { mode: "prefer", value: "Zipper" },
      size: { mode: "prefer", value: "Medium" },
    });
    expect(Object.values(r.updates).every((u) => u?.mode === "prefer")).toBe(true);
    expect(r.notes).toEqual([]);
  });

  it("explains when nothing is recognised instead of guessing", () => {
    const r = updatesFromText("lorem ipsum dolor", "Nothing readable.");
    expect(r.updates).toEqual({});
    expect(r.notes).toEqual(["Nothing readable."]);
  });

  it("leaves ambiguous text unknown", () => {
    expect(updatesFromText("black and brown tote", "x").updates.color).toBeUndefined();
  });
});

describe("words from a link (never fetches the page)", () => {
  it("reads the words in the address", () => {
    expect(wordsFromUrl("https://shop.example/women/black-leather-tote-bag/p/12345?ref=abc")).toBe("women black leather tote bag p");
    const r = updatesFromText(wordsFromUrl("https://example.com/maison-larue/atlas-structured-work-tote")!, "x");
    expect(r.updates).toMatchObject({ category: { value: "Tote" }, style: { value: "Structured" } });
  });

  it("handles encoded characters and trailing junk", () => {
    expect(wordsFromUrl("https://x.example/Vegan%20Leather%20Satchel/")).toBe("Vegan Leather Satchel");
    expect(wordsFromUrl("https://x.example/%E0%A4%A")).toBeTruthy(); // malformed escape must not throw
  });

  it("rejects anything that isn't a safe public http(s) link", () => {
    for (const bad of ["javascript:alert(1)", "ftp://x.com/a", "http://localhost/black-tote", "http://169.254.169.254/x", "not a url", ""])
      expect(wordsFromUrl(bad), bad).toBeNull();
  });
});
