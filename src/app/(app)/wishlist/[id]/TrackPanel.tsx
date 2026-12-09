"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatPrice, parsePriceInput } from "@/lib/price";

export interface WatchView {
  id: string;
  target_price: number;
  listing_title: string;
  listing_url: string | null;
  listing_retailer: string | null;
  active: boolean;
  last_price: number | null;
  last_checked_at: string | null;
  last_status: string | null;
  alerted_at: string | null;
}
interface Listing { title: string; url: string | null; retailer: string | null; price: number; image_url: string | null }

const STATUS: Record<string, string> = {
  not_found: "Couldn't find that listing on the last check.",
  no_price: "The listing didn't show a price on the last check.",
  error: "The last check didn't work. It will try again next week.",
};

export function TrackPanel({ itemId, watch, available, atLimit }: { itemId: string; watch: WatchView | null; available: boolean; atLimit: boolean }) {
  const router = useRouter();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [targetText, setTargetText] = useState(watch ? String(watch.target_price) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = parsePriceInput(targetText);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      return json;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function findListings() {
    const json = await call("/api/watch/candidates", "POST", { wishlistItemId: itemId });
    if (json) {
      setListings(json.listings);
      setPicked(null);
    }
  }

  async function start() {
    if (picked === null || !listings || target === null) return;
    const l = listings[picked];
    const json = await call("/api/watch", "POST", {
      wishlistItemId: itemId, targetPrice: target,
      listing: { title: l.title, url: l.url, retailer: l.retailer, price: l.price },
    });
    if (json) router.refresh();
  }

  async function patch(values: { targetPrice?: number; active?: boolean }) {
    if (!watch) return;
    if (await call(`/api/watch/${watch.id}`, "PATCH", values)) router.refresh();
  }

  async function remove() {
    if (!watch || !confirm("Stop tracking this price?")) return;
    if (await call(`/api/watch/${watch.id}`, "DELETE")) router.refresh();
  }

  return (
    <section className="space-y-3" aria-labelledby="track-h">
      <h2 id="track-h" className="font-display text-2xl">Price alert</h2>
      <div className="card space-y-3 p-5">
        {watch ? (
          <>
            <p className="text-sm">
              Tracking <strong>{watch.listing_title}</strong>
              {watch.listing_retailer ? ` at ${watch.listing_retailer}` : ""}
              {watch.listing_url && <> · <a className="underline" href={watch.listing_url} target="_blank" rel="noopener noreferrer nofollow">view listing ↗</a></>}
            </p>
            <p className="text-sm text-ink/80">
              Last seen: <strong>{watch.last_price !== null ? formatPrice(watch.last_price) : "no price yet"}</strong>
              {watch.last_checked_at && <> on {new Date(watch.last_checked_at).toLocaleDateString()}</>}. Your target: <strong>{formatPrice(watch.target_price)}</strong>.
              {watch.alerted_at && <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-900">Target reached</span>}
              {!watch.active && <span className="ml-1 rounded-full bg-sand px-2 py-0.5 text-xs">Paused</span>}
            </p>
            {watch.last_status && STATUS[watch.last_status] && <p className="text-xs text-amber-800">{STATUS[watch.last_status]}</p>}
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label" htmlFor="target">Alert me at or below (US$)</label>
                <input id="target" inputMode="decimal" className="input !w-36" value={targetText} onChange={(e) => setTargetText(e.target.value)} />
              </div>
              <button className="btn-ghost" disabled={busy || target === null || target === watch.target_price} onClick={() => target !== null && patch({ targetPrice: target })}>Save target</button>
              <button className="btn-ghost" disabled={busy} onClick={() => patch({ active: !watch.active })}>{watch.active ? "Pause" : "Resume"}</button>
              <button className="btn-ghost" disabled={busy} onClick={remove}>Stop tracking</button>
            </div>
            <p className="text-xs text-ink/65">Checked about once a week, so an alert can lag a sale. Prices come from Google Shopping and may differ from the store.</p>
          </>
        ) : !available ? (
          <p className="text-sm text-ink/75">Price alerts need live Google Shopping search, which is turned off right now.</p>
        ) : atLimit ? (
          <p className="text-sm text-ink/75">You&apos;re tracking the maximum number of products. Stop tracking another one to add this.</p>
        ) : !listings ? (
          <>
            <p className="text-sm text-ink/80">Get an in-app alert when this bag&apos;s price drops to a number you choose. We&apos;ll check about once a week.</p>
            <button className="btn-primary" disabled={busy} onClick={findListings}>{busy ? "Searching…" : "Track price"}</button>
            <p className="text-xs text-ink/65">This runs one Google Shopping search (one of the app&apos;s limited monthly searches; repeats are cached).</p>
          </>
        ) : listings.length === 0 ? (
          <p className="text-sm text-ink/75">No Google Shopping listings with a price were found for this product. Try a more specific product name under Edit details.</p>
        ) : (
          <>
            <p className="text-sm font-medium">Which one is this exact product?</p>
            <ul className="space-y-1.5" role="radiogroup" aria-label="Matching listing">
              {listings.map((l, i) => (
                <li key={i}>
                  <label className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm ${picked === i ? "border-clay-500 bg-sand/60" : "border-ink/10"}`}>
                    <input type="radio" className="mt-1 accent-clay-600" name="listing" checked={picked === i} onChange={() => { setPicked(i); if (!targetText) setTargetText(String(Math.round(l.price * 0.9))); }} />
                    <span className="flex-1">{l.title}<span className="block text-xs text-ink/65">{l.retailer ?? "Unknown retailer"}</span></span>
                    <strong>{formatPrice(l.price)}</strong>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label" htmlFor="target-new">Alert me at or below (US$)</label>
                <input id="target-new" inputMode="decimal" className="input !w-36" placeholder="e.g. 120" value={targetText} onChange={(e) => setTargetText(e.target.value)} />
              </div>
              <button className="btn-primary" disabled={busy || picked === null || target === null} onClick={start}>Start tracking</button>
              <button className="btn-ghost" disabled={busy} onClick={() => setListings(null)}>Cancel</button>
            </div>
            {picked !== null && target !== null && target >= listings[picked].price && (
              <p className="text-xs text-amber-800">Your target is at or above the current price, so you&apos;d be alerted at the next check.</p>
            )}
          </>
        )}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>
    </section>
  );
}
