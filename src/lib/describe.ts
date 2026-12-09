import type { NlResult } from "./nlsearch";
import { ATTRIBUTES, type Attribute } from "./types";

/**
 * "Describe it" on the Save-a-product page: turn the interpreter's result (the same one the Discover
 * box uses) into starting values for the product form. Only attributes the text actually stated are
 * filled; "don't care" and budgets don't describe a product, so they are ignored. Everything stays
 * editable and nothing is saved until the user confirms.
 */
export interface DescribedProduct {
  fields: Partial<Record<Attribute, string>>;
  /** A plain starting name built from what was stated, e.g. "Black leather tote". Empty if nothing was. */
  name: string;
  filled: Attribute[];
}

export function describedProduct(result: Pick<NlResult, "updates">): DescribedProduct {
  const fields: DescribedProduct["fields"] = {};
  for (const a of ATTRIBUTES) {
    const u = result.updates[a];
    if (u && u.mode !== "ignore" && u.value) fields[a] = u.value;
  }
  const words = [fields.color, fields.material, fields.category].filter((w): w is string => Boolean(w));
  const raw = words.join(" ").toLowerCase();
  const name = raw ? raw[0].toUpperCase() + raw.slice(1) : "";
  return { fields, name, filled: ATTRIBUTES.filter((a) => fields[a]) };
}
