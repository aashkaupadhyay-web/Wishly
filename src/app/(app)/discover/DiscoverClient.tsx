"use client";

import { useMemo, useState } from "react";
import { ProductImage } from "@/components/ProductImage";
import { ATTRIBUTE_LABELS, OPTIONS } from "@/lib/config";
import { defaultPreferences, isKnown } from "@/lib/engine/match";
import { parseRequest, type NlResult } from "@/lib/nlsearch";
import { readImageFile, readText } from "@/lib/ocr-client";
import { formatPrice, parsePriceInput } from "@/lib/price";
import { rowToProduct, type WishlistRow } from "@/lib/products";
import { updatesFromAttributes, updatesFromText, wordsFromUrl } from "@/lib/sources";
import { ATTRIBUTES, type Attribute, type PreferenceMode, type Preferences, type Recommendation } from "@/lib/types";

type Rec = Recommendation & { resultId: string | null };
interface Response {
  searchId: string | null;
  live: { status: string; message: string | null; query: string; count: number; detail?: string };
  considered: number;
  excluded: { mustFail: number; unknownRequired: number; sameProduct: number; duplicate: number };
  notice: string | null;
  recommendations: Rec[];
  liveRecommendations: Rec[];
  liveUnconfirmed?: Rec[];
  liveStats: { fetched: number; passed: number; unconfirmed?: number; hasMustHaves: boolean };
}

/** Details that live Google Shopping titles rarely state. */
const LIVE_RARE: Attribute[] = ["silhouette", "hardware", "closure", "size"];

const MODES: { mode: PreferenceMode; label: string }[] = [
  { mode: "must", label: "Must-have" },
  { mode: "prefer", label: "Prefer" },
  { mode: "ignore", label: "Don't care" },
];

export function DiscoverClient({ items, initialId, liveAvailable, aiParse, linkReader = false }: { items: WishlistRow[]; initialId: string; liveAvailable: boolean; aiParse: boolean; linkReader?: boolean }) {
  const [itemId, setItemId] = useState(initialId);
  const row = items.find((i) => i.id === itemId)!;
  const original = useMemo(() => rowToProduct(row), [row]);
  const [prefs, setPrefs] = useState<Preferences>(() => defaultPreferences(rowToProduct(row)));
  const [budgetMode, setBudgetMode] = useState<PreferenceMode>("ignore");
  const [budgetText, setBudgetText] = useState(() => {
    const pr = rowToProduct(row).price;
    return pr ? String(pr) : "";
  });
  const budgetMax = parsePriceInput(budgetText);
  const [includeLive, setIncludeLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Response | null>(null);
  const [saved, setSaved] = useState<Record<string, "saving" | "saved">>({});
  const [feedback, setFeedback] = useState<Record<string, "helpful" | "not_helpful">>({});

  function pickItem(id: string) {
    setItemId(id);
    const next = rowToProduct(items.find((i) => i.id === id)!);
    setPrefs(defaultPreferences(next));
    setBudgetMode("ignore");
    setBudgetText(next.price ? String(next.price) : "");
    setData(null);
    setError(null);
  }

  const setPref = (a: Attribute, patch: Partial<Preferences[Attribute]>) =>
    setPrefs((p) => ({ ...p, [a]: { ...p[a], ...patch } }));

  const [nlText, setNlText] = useState("");
  type NlView = NlResult & { source?: "ai" | "rules"; fallback?: string | null; /** Where it was read from, when not typed text. */ origin?: string };
  const [nl, setNl] = useState<NlView | null>(null);
  const [nlBusy, setNlBusy] = useState(false);
  // Other ways to adjust preferences: a screenshot (read in the browser) or the words in a link's address.
  const [shotPct, setShotPct] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);

  async function applyDescription(e: React.FormEvent) {
    e.preventDefault();
    setNlBusy(true);
    let result: NlView;
    try {
      const res = await fetch("/api/parse-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: nlText }),
      });
      if (!res.ok) throw new Error("request failed");
      result = await res.json();
    } catch {
      result = { ...parseRequest(nlText), source: "rules", fallback: null }; // offline / server error: built-in rules
    }
    setNlBusy(false);
    applyResult(result);
  }

  /** Screenshot: read its text locally (nothing uploaded, nothing sent to AI) and set what it clearly states to Prefer. */
  async function applyScreenshot(file: File | undefined) {
    if (!file) return;
    setShotPct(0);
    try {
      const src = await readImageFile(file);
      const text = await readText(src, setShotPct);
      applyResult({
        ...updatesFromText(text, "I couldn't read any bag details in that image. Try a clearer screenshot or type your changes instead."),
        source: "rules",
        origin: "Read from your screenshot in your browser. It was not uploaded.",
      });
    } catch (e) {
      console.error("[screenshot]", e);
      const detail = typeof e === "string" ? e : e instanceof Error ? e.message : "";
      setNl({ updates: {}, notes: [`Couldn't read that screenshot${detail ? ` (${detail.slice(0, 120)})` : ""}. Try typing your changes instead.`], source: "rules" });
    } finally {
      setShotPct(null);
    }
  }

  /**
   * Link: the server reads the page's public product details when link reading is on; otherwise (or if the
   * site blocks it) we use the words in the web address. Either way the controls show what was understood.
   */
  async function applyLink(e: React.SyntheticEvent) {
    e.preventDefault();
    const words = wordsFromUrl(linkText);
    if (words === null) {
      setNl({ updates: {}, notes: ["Enter a valid public http(s) link, like https://retailer.com/black-leather-tote."], source: "rules" });
      return;
    }
    const emptyNote = "That link doesn't say much about the bag. Try typing the details or uploading a screenshot.";
    const fromAddress = (note?: string): NlView => {
      const r = updatesFromText(words, emptyNote);
      return {
        ...r,
        notes: note ? [note, ...r.notes] : r.notes,
        source: "rules",
        origin: "Read from the words in the link's address (the page itself wasn't read).",
      };
    };
    setLinkBusy(true);
    try {
      const res = await fetch("/api/read-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: linkText.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) throw new Error(json?.error ?? "request failed");
      if (json.source === "page") {
        let host = "";
        try { host = new URL(linkText.trim()).hostname.replace(/^www\./, ""); } catch { /* validated above */ }
        applyResult({
          ...updatesFromAttributes(json.attributes ?? {}, emptyNote),
          source: "rules",
          origin: `Read from the product page${host ? ` at ${host}` : ""}${json.name ? `: "${String(json.name).slice(0, 80)}"` : ""}. Pages can be wrong or incomplete, so check the controls.`,
        });
      } else {
        applyResult(fromAddress(json.note ?? undefined));
      }
    } catch {
      applyResult(fromAddress());
    } finally {
      setLinkBusy(false);
    }
  }

  function applyResult(result: NlView) {
    setNl(result);
    if (result.budget) {
      setBudgetMode(result.budget.mode);
      setBudgetText(String(result.budget.max ?? ""));
    }
    setPrefs((p) => {
      const next = { ...p };
      for (const a of ATTRIBUTES) {
        const u = result.updates[a];
        if (u) next[a] = u.mode === "ignore" ? { mode: "ignore", value: p[a].value } : u;
      }
      return next;
    });
  }

  /** One click: stop scoring on details live listings rarely state. Must-haves are never touched. */
  const focusForLive = () =>
    setPrefs((p) => {
      const next = { ...p };
      for (const a of LIVE_RARE) if (next[a].mode === "prefer") next[a] = { ...next[a], mode: "ignore" };
      return next;
    });

  async function search() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wishlistItemId: itemId, preferences: prefs, includeLive,
          budget: { mode: budgetMode, max: budgetMax },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Search failed");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  async function save(rec: Rec) {
    const key = rec.product.id ?? rec.product.name;
    setSaved((s) => ({ ...s, [key]: "saving" }));
    const p = rec.product;
    const res = await fetch("/api/wishlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_name: p.name, retailer: p.retailer, product_url: p.product_url, image_url: p.image_url,
        category: p.category, subcategory: p.subcategory, color: p.color, material: p.material, style: p.style,
        silhouette: p.silhouette, hardware: p.hardware, closure: p.closure, size: p.size, shape: p.shape,
        description: p.description, price: p.price ?? null, catalog_product_id: p.source === "catalog" ? p.id : null,
      }),
    });
    setSaved((s) => {
      const n = { ...s };
      if (res.ok) n[key] = "saved";
      else delete n[key];
      return n;
    });
    if (!res.ok) setError("Couldn't save that product. Please try again.");
  }

  async function sendFeedback(rec: Rec, type: "helpful" | "not_helpful") {
    if (!rec.resultId) return;
    const prev = feedback[rec.resultId];
    setFeedback((f) => ({ ...f, [rec.resultId!]: type }));
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resultId: rec.resultId, type }),
    });
    if (!res.ok)
      setFeedback((f) => {
        const n = { ...f };
        if (prev) n[rec.resultId!] = prev;
        else delete n[rec.resultId!];
        return n;
      });
  }

  const valuesFor = (a: Attribute) => {
    const base = OPTIONS[a].filter((o) => o !== "Other");
    const cur = original[a];
    return cur && isKnown(cur) && !base.includes(cur) ? [cur, ...base] : base;
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl">Discover alternatives</h1>
        <p className="text-ink/75">Pick a saved product, tell us what matters, and we&apos;ll find the closest matches.</p>
      </div>

      {/* 1. Pick the product */}
      <section aria-label="Choose a product" className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {items.map((i) => (
          <button key={i.id} onClick={() => pickItem(i.id)} aria-pressed={i.id === itemId}
            className={`card flex w-40 shrink-0 flex-col overflow-hidden text-left transition ${i.id === itemId ? "ring-2 ring-clay-500" : "opacity-80 hover:opacity-100"}`}>
            <div className="aspect-[5/4]"><ProductImage product={rowToProduct(i)} /></div>
            <span className="line-clamp-2 p-2 text-xs font-medium">{i.product_name}</span>
          </button>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        {/* 2. Preferences */}
        <section className="card h-fit space-y-4 p-5" aria-labelledby="prefs-h">
          <div>
            <h2 id="prefs-h" className="font-display text-xl">What matters to you?</h2>
            <p className="text-xs text-ink/75">
              <strong>Must-have</strong>: confirmed matches only (unknown is excluded). <strong>Prefer</strong>: earns points. <strong>Don&apos;t care</strong>: ignored.
            </p>
          </div>
          <form onSubmit={applyDescription} className="space-y-2 rounded-xl bg-sand/60 p-3">
            <label htmlFor="nl" className="label">Describe changes to your preferences (optional)</label>
            <div className="flex gap-2">
              <input id="nl" className="input" maxLength={300} placeholder="e.g. make it brown suede, must have a zipper, under $200" value={nlText} onChange={(e) => setNlText(e.target.value)} />
              <button className="btn-ghost shrink-0 !px-3" disabled={!nlText.trim() || nlBusy}>{nlBusy ? "…" : "Apply"}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-ink/65">Or:</span>
              <label className={`btn-ghost cursor-pointer !px-3 !py-1 text-xs ${shotPct !== null ? "pointer-events-none opacity-60" : ""}`}>
                {shotPct !== null ? `Reading screenshot… ${shotPct}%` : "Upload a screenshot"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={shotPct !== null}
                  onChange={(e) => { applyScreenshot(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <button type="button" className="btn-ghost !px-3 !py-1 text-xs" aria-expanded={linkOpen} onClick={() => setLinkOpen((o) => !o)}>
                Add a link
              </button>
            </div>
            {linkOpen && (
              <div className="flex gap-2">
                <label htmlFor="nl-link" className="sr-only">Product link</label>
                <input id="nl-link" className="input" inputMode="url" placeholder="https://retailer.com/black-leather-tote" value={linkText}
                  onChange={(e) => setLinkText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") applyLink(e); }} />
                <button type="button" className="btn-ghost shrink-0 !px-3" disabled={!linkText.trim() || linkBusy} onClick={applyLink}>{linkBusy ? "Reading…" : "Read link"}</button>
              </div>
            )}
            <p className="text-xs text-ink/65">
              {aiParse
                ? "Typed changes are interpreted by AI (Google Gemini, free tier): only the text you type is sent to Google. "
                : "Typed changes are interpreted with built-in rules (no AI). "}
              Screenshots are read in your browser and never uploaded.{" "}
              {linkReader
                ? "For a link, our server fetches that one public page to read its product details (we never log in, store the page, or work around blocks); if the site blocks it, we use the words in the address. "
                : "For a link we only read the words in the address (the page isn't opened). "}
              Words like &ldquo;must&rdquo;, &ldquo;prefer&rdquo; and &ldquo;don&apos;t care about size&rdquo; set the level; the controls below show what we understood, and you can still change them.
            </p>
            {nl && (
              <div role="status" className="space-y-1 text-xs">
                <p className="text-ink/65">{nl.origin ?? (nl.source === "ai" ? "Interpreted by AI." : "Interpreted with built-in rules.")}</p>
                {nl.fallback && <p className="text-amber-800">{nl.fallback}</p>}
                {(Object.keys(nl.updates).length > 0 || nl.budget) && (
                  <p className="text-green-900">
                    Understood:{" "}
                    {[
                      ...ATTRIBUTES.filter((a) => nl.updates[a]).map((a) => {
                        const u = nl.updates[a]!;
                        return `${ATTRIBUTE_LABELS[a]} ${u.mode === "ignore" ? "(don't care)" : `${u.value} (${u.mode === "must" ? "must-have" : "prefer"})`}`;
                      }),
                      ...(nl.budget && nl.budget.max ? [`Budget up to ${formatPrice(nl.budget.max)} (${nl.budget.mode === "must" ? "must-have" : "prefer"})`] : []),
                    ].join(" · ")}
                  </p>
                )}
                {nl.notes.map((n) => <p key={n} className="text-amber-800">{n}</p>)}
              </div>
            )}
          </form>
          <ul className="space-y-3">
            {ATTRIBUTES.map((a) => {
              const p = prefs[a];
              return (
                <li key={a} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{ATTRIBUTE_LABELS[a]}</span>
                    <select aria-label={`${ATTRIBUTE_LABELS[a]} value`} className="input !w-auto !py-1 text-xs" value={p.value ?? ""}
                      onChange={(e) => setPref(a, { value: e.target.value || null })}>
                      <option value="">{isKnown(original[a]) ? "—" : "Unknown on original"}</option>
                      {valuesFor(a).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <div role="radiogroup" aria-label={`${ATTRIBUTE_LABELS[a]} importance`} className="grid grid-cols-3 gap-1 rounded-full bg-sand p-0.5">
                    {MODES.map((m) => (
                      <button key={m.mode} role="radio" aria-checked={p.mode === m.mode} type="button"
                        onClick={() => setPref(a, { mode: m.mode })}
                        className={`rounded-full px-2 py-1 text-xs font-medium transition ${p.mode === m.mode ? (m.mode === "must" ? "bg-clay-600 text-white" : m.mode === "prefer" ? "bg-ink text-cream" : "bg-white shadow-sm") : "text-ink/75 hover:text-ink"}`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {p.mode !== "ignore" && !p.value && (
                    <p className="text-xs text-amber-700">Choose a value, or this will be ignored.</p>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="space-y-1.5 border-t border-ink/10 pt-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="budget" className="text-sm font-medium">Budget (max price)</label>
              <div className="relative w-28">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-ink/60">$</span>
                <input id="budget" inputMode="decimal" className="input !py-1 !pl-5 text-xs" placeholder="e.g. 200" value={budgetText}
                  onChange={(e) => setBudgetText(e.target.value)} />
              </div>
            </div>
            <div role="radiogroup" aria-label="Budget importance" className="grid grid-cols-3 gap-1 rounded-full bg-sand p-0.5">
              {MODES.map((m) => (
                <button key={m.mode} role="radio" aria-checked={budgetMode === m.mode} type="button" onClick={() => setBudgetMode(m.mode)}
                  className={`rounded-full px-2 py-1 text-xs font-medium transition ${budgetMode === m.mode ? (m.mode === "must" ? "bg-clay-600 text-white" : m.mode === "prefer" ? "bg-ink text-cream" : "bg-white shadow-sm") : "text-ink/75 hover:text-ink"}`}>
                  {m.label}
                </button>
              ))}
            </div>
            {budgetMode !== "ignore" && budgetMax === null && (
              <p className="text-xs text-amber-700">Enter a maximum price (numbers only), or this will be ignored.</p>
            )}
            {budgetMode === "must" && budgetMax !== null && (
              <p className="text-xs text-ink/65">Products over this price, or with no known price, are excluded.</p>
            )}
            <p className="text-xs text-ink/65">Catalog prices are sample prices for demo products. Live prices come from Google Shopping and may have changed.</p>
          </div>

          <div className="space-y-2 border-t border-ink/10 pt-4">
            <label className={`flex items-start gap-2 text-sm ${liveAvailable ? "" : "opacity-60"}`}>
              <input type="checkbox" className="mt-1 accent-clay-600" disabled={!liveAvailable} checked={includeLive && liveAvailable} onChange={(e) => setIncludeLive(e.target.checked)} />
              <span>
                Also search Google Shopping (live)
                <span className="block text-xs text-ink/65">
                  {liveAvailable ? "Uses one of this app's limited monthly searches. Repeats are cached." : "Live search is off. Using the built-in catalog."}
                </span>
              </span>
            </label>
            {includeLive && liveAvailable && LIVE_RARE.some((a) => prefs[a].mode === "prefer") && (
              <div className="rounded-lg bg-sand/70 p-3 text-xs text-ink/80" role="note">
                Google Shopping titles rarely state{" "}
                {LIVE_RARE.filter((a) => prefs[a].mode === "prefer").map((a) => ATTRIBUTE_LABELS[a].toLowerCase()).join(", ")}, so live
                scores look low when you prefer them.
                <button type="button" className="mt-1 block font-medium text-clay-600 underline" onClick={focusForLive}>
                  Focus on what listings usually state
                </button>
              </div>
            )}
            <button className="btn-primary w-full" onClick={search} disabled={busy}>
              {busy ? "Searching…" : data ? "Update results" : "Find alternatives"}
            </button>
          </div>
        </section>

        {/* 3. Results */}
        <section aria-live="polite" className="space-y-5">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {!data && !busy && (
            <div className="card flex h-full min-h-60 flex-col items-center justify-center gap-2 p-8 text-center text-ink/75">
              <p className="font-display text-xl text-ink">Ready when you are</p>
              <p className="max-w-sm text-sm">We&apos;re starting from <strong>{original.name}</strong>. Adjust the preferences, then hit &ldquo;Find alternatives&rdquo;.</p>
            </div>
          )}
          {busy && (
            <div className="grid gap-4 md:grid-cols-3" aria-busy="true">
              {[0, 1, 2].map((i) => <div key={i} className="card h-72 animate-pulse bg-sand" />)}
            </div>
          )}
          {data && !busy && (
            <>
              {data.live.message && includeLive && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                  {data.live.message}
                  {data.live.detail && <span className="mt-0.5 block text-xs text-amber-900/70">Details: {data.live.detail}</span>}
                </p>
              )}
              {data.live.count > 0 && (
                <p className="text-xs text-ink/65">Included {data.live.count} live results for “{data.live.query}”{data.live.status === "cached" ? " (cached)" : ""}.</p>
              )}
              {data.notice && <p className="rounded-lg bg-sand px-3 py-2 text-sm" role="status">{data.notice}</p>}

              {includeLive && data.live.count > 0 && data.liveStats.hasMustHaves && (
                <p className="text-sm text-ink/80" role="status">
                  {data.liveStats.passed === 0
                    ? `None of the ${data.liveStats.fetched} live results met your must-have requirements (live listings often don't state attributes like material or closure).${(data.liveStats.unconfirmed ?? 0) > 0 ? " Listings that only lack a stated detail are shown below as unconfirmed." : ""} Or change a must-have to Prefer.`
                    : `${data.liveStats.passed} of ${data.liveStats.fetched} live results met your requirements.`}
                </p>
              )}

              {[
                { title: "From Google Shopping", list: data.liveRecommendations },
                { title: data.liveRecommendations.length || data.liveUnconfirmed?.length ? "From the sample catalog" : null, list: data.recommendations },
                {
                  title: "Google Shopping: couldn't confirm every must-have",
                  note: "These listings don't state every detail you require, so they are NOT confirmed matches. None contradict a must-have we could read. Open the listing to check before you rely on one.",
                  unconfirmed: true,
                  list: data.liveUnconfirmed ?? [],
                },
              ]
                .filter((sec) => sec.list.length > 0)
                .map((sec) => (
              <div key={sec.title ?? "main"} className="space-y-3">
                {sec.title && <h2 className="font-display text-xl">{sec.title}</h2>}
                {sec.note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="note">{sec.note}</p>}
              <div className="grid gap-4 md:grid-cols-3">
                {sec.list.map((rec, idx) => {
                  const key = rec.product.id ?? rec.product.name;
                  return (
                    <article key={key} className="card flex flex-col overflow-hidden">
                      <div className="relative aspect-[5/4] bg-sand">
                        <ProductImage product={rec.product} />
                        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold shadow">#{idx + 1}</span>
                        <span className="absolute right-2 top-2 rounded-full bg-ink/80 px-2 py-0.5 text-[10px] uppercase tracking-wide text-cream">
                          {rec.product.source === "serpapi" ? "Live" : "Catalog"}
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col gap-3 p-4">
                        <div>
                          <h3 className="font-medium leading-snug">{rec.product.name}</h3>
                          <p className="text-sm text-ink/75">{rec.product.retailer ?? "Unknown retailer"}</p>
                          <p className="mt-0.5 text-sm font-semibold">
                            {rec.price !== null ? formatPrice(rec.price) : <span className="font-normal text-ink/60">Price unknown</span>}
                            {rec.price !== null && (
                              <span className="ml-1 text-xs font-normal text-ink/60">{rec.product.source === "serpapi" ? "(Google Shopping, may have changed)" : "(sample price)"}</span>
                            )}
                          </p>
                        </div>
                        <div>
                          {sec.unconfirmed ? (
                            <p className="text-sm font-semibold text-amber-900">
                              Not confirmed: {[...rec.cells.filter((c) => c.mode === "must" && c.status === "unknown").map((c) => ATTRIBUTE_LABELS[c.attribute]), ...(rec.budget?.mode === "must" && rec.budget.status === "unknown" ? ["Price"] : [])].join(", ")}
                            </p>
                          ) : rec.score === null ? (
                            <p className="text-sm font-semibold">Meets all your must-haves</p>
                          ) : (
                            <>
                              <p className="text-sm"><span className="text-2xl font-semibold">{Math.round(rec.score)}%</span> <span className="text-ink/75">similarity</span></p>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand" role="progressbar" aria-valuenow={Math.round(rec.score)} aria-valuemin={0} aria-valuemax={100} aria-label="Similarity score">
                                <div className="h-full rounded-full bg-clay-500" style={{ width: `${rec.score}%` }} />
                              </div>
                            </>
                          )}
                        </div>
                        {rec.coverage.total > 0 && (
                          <p className="rounded-lg bg-sand/70 px-2.5 py-1.5 text-xs text-ink/80">
                            <strong>{rec.coverage.confirmed} of {rec.coverage.total}</strong> preferred details confirmed
                            {rec.coverage.confirmed > 0 && <> · <strong>{rec.coverage.matches} of {rec.coverage.confirmed}</strong> match</>}
                            {rec.coverage.confirmed < rec.coverage.total && (
                              <span className="block text-ink/65">
                                The score gives unconfirmed details no points.
                                {rec.confirmedScore !== null && rec.score !== null && rec.confirmedScore > rec.score && (
                                  <> On the details we could confirm, it matches <strong>{Math.round(rec.confirmedScore)}%</strong>.</>
                                )}
                              </span>
                            )}
                          </p>
                        )}
                        <p className="text-sm text-ink/80">{rec.explanation}</p>
                        <div className="flex flex-wrap gap-1 text-xs">
                          {rec.matched.map((a) => <span key={a} className="rounded-full bg-green-100 px-2 py-0.5 text-green-900">✓ {ATTRIBUTE_LABELS[a]}</span>)}
                          {rec.differences.map((a) => <span key={a} className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">≠ {ATTRIBUTE_LABELS[a]}</span>)}
                          {rec.unknown.map((a) => <span key={a} className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">? {ATTRIBUTE_LABELS[a]}</span>)}
                          {rec.budget && (
                            <span className={`rounded-full px-2 py-0.5 ${rec.budget.status === "match" ? "bg-green-100 text-green-900" : rec.budget.status === "differ" ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-600"}`}>
                              {rec.budget.status === "match" ? "✓" : rec.budget.status === "differ" ? "≠" : "?"} Budget
                            </span>
                          )}
                        </div>
                        <div className="mt-auto space-y-2 pt-1">
                          <div className="flex gap-2">
                            <button className="btn-primary flex-1 !py-1.5" disabled={saved[key] === "saving" || saved[key] === "saved"} onClick={() => save(rec)}>
                              {saved[key] === "saved" ? "Saved ✓" : saved[key] === "saving" ? "Saving…" : "♡ Save"}
                            </button>
                            {rec.product.product_url && (
                              <a className="btn-ghost !py-1.5" href={rec.product.product_url} target="_blank" rel="noopener noreferrer nofollow">View ↗</a>
                            )}
                          </div>
                          {rec.resultId && (
                            <div className="flex items-center gap-2 text-xs text-ink/75" role="group" aria-label="Was this helpful?">
                              <span>Helpful?</span>
                              {(["helpful", "not_helpful"] as const).map((t) => (
                                <button key={t} aria-pressed={feedback[rec.resultId!] === t} onClick={() => sendFeedback(rec, t)}
                                  className={`rounded-full border px-2 py-0.5 ${feedback[rec.resultId!] === t ? "border-ink bg-ink text-cream" : "border-ink/15 hover:border-ink/40"}`}>
                                  {t === "helpful" ? "👍 Yes" : "👎 No"}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <CompareTable original={original.name} originalPrice={original.price ?? null} recs={sec.list} />
              </div>
                ))}

              <p className="text-xs text-ink/65">
                Considered {data.considered} products. Excluded: {data.excluded.mustFail} failed a must-have (including budget), {data.excluded.unknownRequired} couldn&apos;t confirm a must-have, {data.excluded.sameProduct + data.excluded.duplicate} same/duplicate.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function CompareTable({ original, originalPrice, recs }: { original: string; originalPrice: number | null; recs: Rec[] }) {
  return (
    <section aria-label="Side-by-side comparison" className="card overflow-x-auto">
      <h3 className="px-5 pt-4 font-display text-lg">Side-by-side</h3>
      <table className="mt-2 w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-ink/65">
            <th className="px-5 py-2 font-semibold">Attribute</th>
            <th className="px-3 py-2 font-semibold">Original<span className="block truncate font-normal normal-case text-ink/75">{original}</span></th>
            {recs.map((r, i) => <th key={i} className="px-3 py-2 font-semibold">#{i + 1}<span className="block max-w-[10rem] truncate font-normal normal-case text-ink/75">{r.product.name}</span></th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-ink/5">
            <td className="px-5 py-2 text-ink/75">Similarity</td>
            <td className="px-3 py-2 text-ink/55">—</td>
            {recs.map((r, i) => <td key={i} className="px-3 py-2 font-semibold">{r.score === null ? "Not scored" : `${Math.round(r.score)}%`}</td>)}
          </tr>
          <tr className="border-t border-ink/5">
            <td className="px-5 py-2">
              Price
              {recs[0]?.budget && recs[0].budget.mode !== "ignore" && (
                <span className="ml-2 rounded-full bg-sand px-1.5 py-0.5 text-[10px] uppercase text-ink/75">{recs[0].budget.mode === "must" ? "must" : "prefer"} ≤ {formatPrice(recs[0].budget.max)}</span>
              )}
            </td>
            <td className="px-3 py-2">{originalPrice !== null ? formatPrice(originalPrice) : <span className="text-ink/55">Unknown</span>}</td>
            {recs.map((r, i) => {
              const st = r.budget?.status;
              const tone = st === "match" ? "bg-green-50 text-green-900" : st === "differ" ? "bg-amber-50 text-amber-900" : st === "unknown" ? "bg-gray-50 text-gray-500" : "";
              return <td key={i} className={`px-3 py-2 ${tone}`}>{r.price !== null ? formatPrice(r.price) : "Unknown"}</td>;
            })}
          </tr>
          {ATTRIBUTES.map((a, row) => {
            const first = recs[0].cells[row];
            return (
              <tr key={a} className="border-t border-ink/5">
                <td className="px-5 py-2">
                  {ATTRIBUTE_LABELS[a]}
                  {first.mode !== "ignore" && (
                    <span className="ml-2 rounded-full bg-sand px-1.5 py-0.5 text-[10px] uppercase text-ink/75">{first.mode === "must" ? "must" : "prefer"}</span>
                  )}
                </td>
                <td className="px-3 py-2">{first.original ?? <span className="text-ink/55">Unknown</span>}</td>
                {recs.map((r, i) => {
                  const c = r.cells[row];
                  const tone = c.status === "match" ? "bg-green-50 text-green-900" : c.status === "differ" ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-500";
                  return (
                    <td key={i} className={`px-3 py-2 ${tone}`}>
                      {c.candidate ?? "Unknown"}
                      {c.mustSatisfied && <span className="ml-1 text-xs" title="Must-have satisfied">✓ required</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-5 py-3 text-xs text-ink/65">Green = matches your target · Amber = differs · Grey = not confirmed. Ranked by similarity score, highest first.</p>
    </section>
  );
}
