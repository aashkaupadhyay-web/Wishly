import type { Product } from "@/lib/types";

/**
 * Seeded sample catalog (sample data: retailers and URLs are illustrative).
 * `null` means "not confirmed", which the engine treats as unknown (never as a match).
 * supabase/seed.sql is generated from this file: `npm run seed:sql`.
 */
type Row = [
  name: string,
  retailer: string,
  category: string,
  subcategory: string | null,
  color: string | null,
  material: string | null,
  style: string | null,
  silhouette: string | null,
  hardware: string | null,
  closure: string | null,
  size: string | null,
  shape: string | null,
  description: string,
];

const ROWS: Row[] = [
  // ---- Totes ----
  ["Atlas Structured Work Tote", "Maison Larue", "Tote", "Work tote", "Black", "Leather", "Structured", "Structured", "Gold", "Zipper", "Medium", "Rectangular", "Smooth full-grain leather with a rigid base and laptop sleeve."],
  ["Harbor Everyday Tote", "Harbor Goods", "Tote", "Everyday tote", "Tan", "Canvas", "Casual", "Slouchy", "Brass", "Open Top", "Large", "Rectangular", "Heavy cotton canvas with leather handles."],
  ["Alder Boxy Tote", "Alder Row", "Tote", null, "Black", "Vegan Leather", "Structured", "Boxy", "Silver", "Zipper", "Medium", "Square", "Vegan leather tote with a boxy frame."],
  ["Northfield Slouch Tote", "Northfield & Co", "Tote", "Slouchy tote", "Brown", "Leather", "Slouchy", "Slouchy", "Gold", "Magnetic Snap", "Large", "Trapezoid", "Soft pebbled leather that holds its drape."],
  ["Juniper Minimal Tote", "Juniper Lane", "Tote", "Minimalist tote", "Beige", "Leather", "Minimalist", "Structured", "Silver", "Magnetic Snap", "Medium", "Rectangular", "Clean-lined tote in vegetable-tanned leather."],
  ["Pine Nylon Shopper", "Pine & Pearl", "Tote", "Shopper", "Black", "Nylon", "Casual", "Slouchy", "Black", "Zipper", "Large", "Rectangular", "Lightweight water-resistant nylon shopper."],
  ["Verona Structured Tote", "Casa Verona", "Tote", "Work tote", "Black", "Leather", "Structured", "Structured", "Silver", "Zipper", "Medium", "Rectangular", "Saffiano-textured leather with silver-tone hardware."],
  ["Mori Square Tote", "Atelier Mori", "Tote", null, "Red", "Leather", "Classic", "Boxy", "Gold", "Zipper", "Small", "Square", "Compact square tote in a bold red."],
  ["Larue Carryall Tote", "Maison Larue", "Tote", "Carryall", "Brown", "Suede", "Slouchy", "Slouchy", "Brass", "Open Top", "Large", "Trapezoid", "Suede carryall with an interior pocket."],
  ["Alder Mini Tote", "Alder Row", "Tote", "Mini tote", "White", "Vegan Leather", "Minimalist", "Structured", "Gold", "Magnetic Snap", "Mini", "Rectangular", "Mini tote with a detachable strap."],

  // ---- Shoulder bags ----
  ["Northfield Classic Shoulder Bag", "Northfield & Co", "Shoulder Bag", null, "Black", "Leather", "Classic", "Structured", "Gold", "Zipper", "Medium", "Rectangular", "Timeless shoulder bag with a zip-top closure."],
  ["Pine Baguette Shoulder", "Pine & Pearl", "Shoulder Bag", "Baguette", "Brown", "Leather", "Minimalist", "Rounded", "Gold", "Magnetic Snap", "Small", "Crescent", "Slim baguette that sits under the arm."],
  ["Verona Slouchy Hobo", "Casa Verona", "Shoulder Bag", "Hobo", "Tan", "Leather", "Slouchy", "Slouchy", "Brass", "Zipper", "Medium", "Crescent", "Butter-soft hobo with a zip top."],
  ["Juniper Canvas Shoulder", "Juniper Lane", "Shoulder Bag", null, "Beige", "Canvas", "Casual", "Slouchy", "Silver", "Zipper", "Medium", "Rectangular", "Washed canvas shoulder bag."],
  ["Mori Structured Shoulder", "Atelier Mori", "Shoulder Bag", null, "Black", "Leather", "Structured", "Structured", "Silver", "Zipper", "Medium", "Trapezoid", "Architectural shoulder bag with silver-tone hardware."],
  ["Harbor Nylon Shoulder", "Harbor Goods", "Shoulder Bag", null, "Black", "Nylon", "Casual", "Rounded", "Black", "Zipper", "Small", "Rounded" , "Padded nylon shoulder bag."],
  ["Larue Buckle Shoulder", "Maison Larue", "Shoulder Bag", null, "Brown", "Leather", "Classic", "Structured", "Brass", "Buckle", "Medium", "Rectangular", "Flap shoulder bag with a belt-style buckle."],
  ["Alder Vegan Shoulder", "Alder Row", "Shoulder Bag", null, "Red", "Vegan Leather", "Classic", "Structured", "Gold", "Magnetic Snap", "Small", "Rectangular", "Vegan leather shoulder bag in cherry red."],
  ["Northfield Suede Shoulder", "Northfield & Co", "Shoulder Bag", null, "Tan", "Suede", "Slouchy", "Slouchy", "Gold", "Magnetic Snap", "Medium", "Crescent", "Suede shoulder bag with a gold-tone clasp."],
  ["Pine Mini Shoulder", "Pine & Pearl", "Shoulder Bag", null, "White", "Leather", "Minimalist", "Rounded", "Silver", "Zipper", "Mini", "Rounded", "Mini shoulder bag in smooth white leather."],

  // ---- Crossbody ----
  ["Verona Camera Crossbody", "Casa Verona", "Crossbody", "Camera bag", "Black", "Leather", "Structured", "Boxy", "Gold", "Zipper", "Small", "Rectangular", "Compact camera-style crossbody."],
  ["Juniper Saddle Crossbody", "Juniper Lane", "Crossbody", "Saddle bag", "Tan", "Leather", "Classic", "Rounded", "Brass", "Magnetic Snap", "Small", "Crescent", "Curved flap saddle crossbody."],
  ["Mori Nylon Crossbody", "Atelier Mori", "Crossbody", null, "Black", "Nylon", "Casual", "Slouchy", "Silver", "Zipper", "Mini", "Rectangular", "Travel-friendly nylon crossbody."],
  ["Harbor Canvas Crossbody", "Harbor Goods", "Crossbody", null, "Beige", "Canvas", "Casual", "Slouchy", "Brass", "Buckle", "Small", "Square", "Canvas messenger-style crossbody."],
  ["Larue Envelope Crossbody", "Maison Larue", "Crossbody", "Envelope", "Brown", "Leather", "Minimalist", "Boxy", "Gold", "Magnetic Snap", "Small", "Rectangular", "Slim envelope crossbody."],
  ["Alder Chain Crossbody", "Alder Row", "Crossbody", null, "Red", "Vegan Leather", "Classic", "Structured", "Gold", "Magnetic Snap", "Mini", "Rectangular", "Mini crossbody with a chain strap."],
  ["Northfield Zip Crossbody", "Northfield & Co", "Crossbody", null, "Black", "Leather", "Minimalist", "Rounded", "Silver", "Zipper", "Small", "Rounded", "Round zip-around crossbody."],
  ["Pine Suede Crossbody", "Pine & Pearl", "Crossbody", null, "Brown", "Suede", "Casual", "Slouchy", "Brass", "Drawstring", "Small", null, "Suede pouch crossbody."],

  // ---- Satchels ----
  ["Northfield Doctor Satchel", "Northfield & Co", "Satchel", "Doctor bag", "Brown", "Leather", "Classic", "Structured", "Brass", "Buckle", "Large", "Trapezoid", "Heritage doctor-style satchel."],
  ["Verona Top-Zip Satchel", "Casa Verona", "Satchel", null, "Black", "Leather", "Structured", "Structured", "Gold", "Zipper", "Medium", "Trapezoid", "Structured satchel with a zip-top and gold-tone feet."],
  ["Mori Mini Satchel", "Atelier Mori", "Satchel", "Mini satchel", "Red", "Leather", "Classic", "Structured", "Gold", "Magnetic Snap", "Mini", "Trapezoid", "Mini satchel with a removable strap."],
  ["Juniper Everyday Satchel", "Juniper Lane", "Satchel", null, "Tan", "Leather", "Classic", "Structured", "Brass", "Zipper", "Medium", "Trapezoid", "Everyday satchel in tan leather."],
  ["Larue Vegan Satchel", "Maison Larue", "Satchel", null, "Black", "Vegan Leather", "Structured", "Structured", "Gold", "Zipper", "Medium", "Trapezoid", "Satchel in vegan leather."],
  ["Harbor Canvas Satchel", "Harbor Goods", "Satchel", null, "Beige", "Canvas", "Casual", "Structured", "Brass", "Buckle", "Medium", "Square", "Canvas satchel with leather trim."],

  // ---- Bucket bags ----
  ["Alder Drawstring Bucket", "Alder Row", "Bucket Bag", null, "Brown", "Leather", "Slouchy", "Rounded", "Gold", "Drawstring", "Medium", "Round", "Leather bucket with drawstring top."],
  ["Pine Suede Bucket", "Pine & Pearl", "Bucket Bag", null, "Tan", "Suede", "Slouchy", "Rounded", "Brass", "Drawstring", "Small", "Round", "Soft suede bucket."],
  ["Northfield Mini Bucket", "Northfield & Co", "Bucket Bag", "Mini bucket", "Black", "Leather", "Minimalist", "Rounded", "Silver", "Drawstring", "Mini", "Round", "Mini bucket in black leather."],
  ["Verona Structured Bucket", "Casa Verona", "Bucket Bag", null, "Black", "Leather", "Structured", "Structured", "Gold", "Zipper", "Medium", "Round", "Structured bucket with a zip top."],

  // ---- Top-handle ----
  ["Mori Top-Handle Bag", "Atelier Mori", "Top-Handle", null, "Black", "Leather", "Structured", "Structured", "Gold", "Zipper", "Medium", "Trapezoid", "Top-handle bag with detachable shoulder strap."],
  ["Larue Kelly-Style Top Handle", "Maison Larue", "Top-Handle", null, "Brown", "Leather", "Classic", "Structured", "Gold", "Buckle", "Small", "Trapezoid", "Top-handle flap bag with a turn-lock buckle."],
  ["Juniper Mini Top Handle", "Juniper Lane", "Top-Handle", "Mini", "White", "Leather", "Minimalist", "Boxy", "Silver", "Magnetic Snap", "Mini", "Rectangular", "Mini top-handle."],
  ["Alder Vegan Top Handle", "Alder Row", "Top-Handle", null, "Beige", "Vegan Leather", "Classic", "Structured", "Gold", "Magnetic Snap", "Small", "Trapezoid", "Vegan leather top-handle."],
  ["Harbor Unlabeled Leather Bag", "Harbor Goods", "Tote", null, null, "Leather", null, null, null, "Zipper", null, null, "Listing with limited details (several attributes unconfirmed)."],
  ["Pine Unlabeled Black Bag", "Pine & Pearl", "Shoulder Bag", null, "Black", null, null, "Structured", null, null, "Medium", null, "Listing with limited details (material and closure unconfirmed)."],
];

// ---------------------------------------------------------------------------------------------
// Generated extension (106 bags). Deterministic: fixed PRNG seed, so the output (and seed.sql) is
// identical on every run. The hand-written rows above keep their IDs; these continue after them.
// Coverage is forced by cycling category and color; the PRNG fills in the rest within sane rules.
// ---------------------------------------------------------------------------------------------
const GENERATED_COUNT = 106;

function mulberry32(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RETAILERS = [
  "Maison Larue", "Northfield & Co", "Alder Row", "Casa Verona", "Pine & Pearl", "Juniper Lane", "Atelier Mori",
  "Harbor Goods", "Oakline Studio", "Rue Margaux", "Fenwick & Finch", "Saltmarsh", "Tessera", "Cedar & Stone",
  "Marlowe Goods", "Ivy Court",
];
// Neutral names only: nothing that implies a color, material or bag type.
const DESCRIPTORS = [
  "Aria", "Bexley", "Calloway", "Dover", "Elm", "Fable", "Gable", "Hollis", "Iris", "Jasper",
  "Kestrel", "Linden", "Marais", "Nova", "Orchard", "Palmer", "Quill", "Rowan", "Sutton", "Thorne",
  "Union", "Vale", "Wren", "Yarrow", "Zephyr", "Avalon", "Brook", "Cove", "Drift", "Echo",
  "Fenn", "Grove", "Haven", "Isle", "Juno", "Knoll", "Lark", "Meadow", "Nell", "Oak", "Pier",
  "Quincy", "Ridge", "Summit", "Tidal", "Upland", "Vista", "Willow", "Alma", "Briar", "Cleo", "Dune", "Eden",
];

const COLORS = ["Black", "Brown", "Tan", "White", "Beige", "Red", "Blue", "Green", "Gray", "Pink"];
const HARDWARE = ["Gold", "Silver", "Brass", "Black"];
const MATERIALS: [string, number][] = [["Leather", 0.38], ["Vegan Leather", 0.16], ["Suede", 0.1], ["Canvas", 0.18], ["Nylon", 0.18]];
const STYLE_BY_SIL: Record<string, string[]> = {
  Structured: ["Structured", "Classic", "Minimalist"],
  Slouchy: ["Slouchy", "Casual"],
  Boxy: ["Minimalist", "Structured", "Classic"],
  Rounded: ["Minimalist", "Casual", "Slouchy", "Classic"],
  Trapezoid: ["Classic", "Structured"],
};

interface CatSpec {
  types: [sub: string | null, word: string][];
  closures: string[];
  sil: string[];
  sizes: string[];
  shapes: string[];
}
const SPEC: Record<string, CatSpec> = {
  Tote: {
    types: [["Work tote", "Tote"], ["Everyday tote", "Tote"], ["Shopper", "Shopper"], ["Carryall", "Carryall"], [null, "Tote"], ["Weekender tote", "Weekender"]],
    closures: ["Zipper", "Open Top", "Magnetic Snap"], sil: ["Structured", "Slouchy", "Boxy", "Trapezoid"],
    sizes: ["Small", "Medium", "Large", "Large", "Medium"], shapes: ["Rectangular", "Square", "Trapezoid"],
  },
  "Shoulder Bag": {
    types: [["Hobo", "Hobo"], ["Baguette", "Baguette"], ["Flap bag", "Shoulder Bag"], [null, "Shoulder Bag"]],
    closures: ["Zipper", "Magnetic Snap", "Buckle"], sil: ["Structured", "Slouchy", "Rounded", "Boxy"],
    sizes: ["Mini", "Small", "Medium", "Medium"], shapes: ["Crescent", "Rectangular", "Round"],
  },
  Crossbody: {
    types: [["Camera bag", "Camera Bag"], ["Saddle bag", "Saddle Bag"], ["Envelope", "Envelope Crossbody"], [null, "Crossbody"], ["Phone crossbody", "Phone Crossbody"]],
    closures: ["Zipper", "Magnetic Snap", "Buckle", "Drawstring"], sil: ["Boxy", "Rounded", "Slouchy", "Structured"],
    sizes: ["Mini", "Small", "Small"], shapes: ["Rectangular", "Square", "Round", "Crescent"],
  },
  Satchel: {
    types: [["Doctor bag", "Doctor Satchel"], ["Mini satchel", "Mini Satchel"], [null, "Satchel"]],
    closures: ["Zipper", "Buckle", "Magnetic Snap"], sil: ["Structured", "Trapezoid"],
    sizes: ["Mini", "Small", "Medium", "Large"], shapes: ["Trapezoid", "Rectangular", "Square"],
  },
  "Bucket Bag": {
    types: [[null, "Bucket Bag"], ["Mini bucket", "Mini Bucket"], ["Drawstring bucket", "Drawstring Bucket"]],
    closures: ["Drawstring", "Zipper", "Magnetic Snap"], sil: ["Rounded", "Slouchy", "Structured"],
    sizes: ["Mini", "Small", "Medium"], shapes: ["Round", "Trapezoid"],
  },
  "Top-Handle": {
    types: [[null, "Top-Handle Bag"], ["Mini", "Mini Top Handle"], ["Flap top-handle", "Flap Top Handle"], ["Work top-handle", "Work Top Handle"]],
    closures: ["Zipper", "Magnetic Snap", "Buckle"], sil: ["Structured", "Boxy", "Trapezoid"],
    sizes: ["Mini", "Small", "Medium"], shapes: ["Trapezoid", "Rectangular", "Square"],
  },
};
const CATS = Object.keys(SPEC);
const NULLABLE = ["color", "material", "style", "silhouette", "hardware", "closure", "size"] as const;

function generateRows(count: number): Row[] {
  const rnd = mulberry32(20261124);
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  const weighted = (xs: [string, number][]) => {
    let r = rnd();
    for (const [v, w] of xs) if ((r -= w) < 0) return v;
    return xs[0][0];
  };
  const taken = new Set(ROWS.map((r) => r[0]));
  const rows: Row[] = [];

  for (let i = 0; i < count; i++) {
    const category = CATS[i % CATS.length];
    const spec = SPEC[category];
    const [subcategory, word] = pick(spec.types);
    const color = COLORS[(i * 3 + Math.floor(i / 10)) % COLORS.length];
    const material = weighted(MATERIALS);
    const silhouette = pick(spec.sil);
    let styles = STYLE_BY_SIL[silhouette] ?? ["Classic"];
    if (material === "Nylon" || material === "Canvas") {
      const casual = styles.filter((s) => ["Casual", "Minimalist", "Slouchy"].includes(s));
      styles = casual.length ? casual : ["Casual"];
    }
    const style = pick(styles);
    let closure = pick(spec.closures);
    if (word.includes("Drawstring")) closure = "Drawstring";
    let size = pick(spec.sizes);
    if (/Mini|Phone/.test(word)) size = "Mini";
    if (word === "Weekender") size = "Large";
    const hardware = pick(HARDWARE);
    const shape = pick(spec.shapes);

    const retailer = RETAILERS[i % RETAILERS.length];
    let name = `${retailer.split(/[ &]/)[0]} ${DESCRIPTORS[i % DESCRIPTORS.length]} ${word}`;
    for (let n = 2; taken.has(name); n++) name = `${retailer.split(/[ &]/)[0]} ${DESCRIPTORS[i % DESCRIPTORS.length]} ${word} ${n}`;
    taken.add(name);

    const vals: Record<(typeof NULLABLE)[number], string | null> = { color, material, style, silhouette, hardware, closure, size };
    // About 1 in 12 bags is a "limited listing": some attributes are unconfirmed (null).
    const hidden: string[] = [];
    if (rnd() < 0.085) {
      const k = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < k; j++) {
        const a = pick([...NULLABLE]);
        if (vals[a] !== null) {
          vals[a] = null;
          hidden.push(a);
        }
      }
    }

    const desc = hidden.length
      ? `Listing with limited details (${hidden.join(", ")} unconfirmed).`
      : `${material} ${(subcategory ?? word).toLowerCase()} in ${color.toLowerCase()} with ${hardware.toLowerCase()}-tone hardware and a ${closure.toLowerCase()} closure.`;

    rows.push([
      name, retailer, category, subcategory, vals.color, vals.material, vals.style, vals.silhouette,
      vals.hardware, vals.closure, vals.size, shape, desc,
    ]);
  }
  return rows;
}

const ALL_ROWS: Row[] = [...ROWS, ...generateRows(GENERATED_COUNT)];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const uuid = (i: number) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`;

// ---- SAMPLE prices (fictional, like everything in this catalog) ----------------------------------
// Deterministic: category base x material x size x a per-retailer tier x a small per-name jitter,
// rounded to $5. Limited listings (unconfirmed details) also show no price, so the "unknown price"
// path is exercised by real data. These are not real prices.
const PRICE_BASE: Record<string, number> = { Tote: 140, "Shoulder Bag": 160, Crossbody: 120, Satchel: 190, "Bucket Bag": 150, "Top-Handle": 210 };
const PRICE_MATERIAL: Record<string, number> = { Leather: 1.9, Suede: 1.6, "Vegan Leather": 1.0, Canvas: 0.7, Nylon: 0.6 };
const PRICE_SIZE: Record<string, number> = { Mini: 0.8, Small: 0.9, Medium: 1.0, Large: 1.15 };
const strHash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0) / 4294967296; // 0..1
};

function samplePrice(r: Row): number | null {
  if (r[12].startsWith("Listing with limited details")) return null;
  const [name, retailer, category, , , material, , , , , size] = r;
  const tier = 0.85 + strHash(retailer) * 0.5; // 0.85-1.35
  const jitter = 0.92 + strHash(name) * 0.16; // 0.92-1.08
  const raw = (PRICE_BASE[category] ?? 150) * (material ? (PRICE_MATERIAL[material] ?? 1.2) : 1.2) * (size ? (PRICE_SIZE[size] ?? 1) : 1) * tier * jitter;
  return Math.max(25, Math.round(raw / 5) * 5);
}

export const CATALOG: Product[] = ALL_ROWS.map((r, i) => ({
  id: uuid(i),
  source: "catalog" as const,
  name: r[0],
  retailer: r[1],
  product_url: `https://example.com/${slug(r[1])}/${slug(r[0])}`,
  image_url: null, // rendered as an illustration by <ProductImage />
  category: r[2],
  subcategory: r[3],
  color: r[4],
  material: r[5],
  style: r[6],
  silhouette: r[7],
  hardware: r[8],
  closure: r[9],
  size: r[10],
  shape: r[11],
  description: r[12],
  price: samplePrice(r),
}));
