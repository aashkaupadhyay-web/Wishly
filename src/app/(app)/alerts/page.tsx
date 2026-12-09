import Link from "next/link";
import { formatPrice } from "@/lib/price";
import { createClient } from "@/lib/supabase/server";
import { MarkRead } from "./MarkRead";

export const metadata = { title: "Alerts · Wishly" };

interface Note { id: string; wishlist_item_id: string | null; title: string; body: string; read_at: string | null; created_at: string }
interface Watch {
  id: string; wishlist_item_id: string; target_price: number; listing_title: string; listing_retailer: string | null;
  active: boolean; last_price: number | null; last_checked_at: string | null; alerted_at: string | null;
  wishlist_items: { product_name: string } | null;
}

export default async function AlertsPage() {
  const supabase = await createClient();
  const [notes, watches] = await Promise.all([
    supabase.from("notifications").select("id, wishlist_item_id, title, body, read_at, created_at").order("created_at", { ascending: false }).limit(30),
    supabase.from("price_watches").select("id, wishlist_item_id, target_price, listing_title, listing_retailer, active, last_price, last_checked_at, alerted_at, wishlist_items(product_name)").order("created_at", { ascending: false }),
  ]);
  const setUp = !notes.error && !watches.error;
  const list = (notes.data ?? []) as unknown as Note[];
  const tracked = (watches.data ?? []) as unknown as Watch[];
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Alerts</h1>
          <p className="text-ink/75">Price drops on products you&apos;re tracking. Checked about once a week.</p>
        </div>
        {unread > 0 && <MarkRead />}
      </div>

      {!setUp && <p className="card p-5 text-sm text-ink/75">Price alerts aren&apos;t set up on this server yet.</p>}

      {setUp && (
        <>
          <section aria-label="Notifications" className="space-y-3">
            {list.length === 0 ? (
              <div className="card p-6 text-center text-ink/75">No alerts yet. Open a saved product and choose &ldquo;Track price&rdquo; to get one.</div>
            ) : (
              <ul className="space-y-2">
                {list.map((n) => (
                  <li key={n.id} className={`card p-4 ${n.read_at ? "opacity-70" : "ring-2 ring-clay-500"}`}>
                    <p className="font-medium">
                      {n.title}
                      {!n.read_at && <span className="ml-2 rounded-full bg-clay-600 px-2 py-0.5 text-xs text-white">New</span>}
                    </p>
                    <p className="text-sm text-ink/80">{n.body}</p>
                    <p className="mt-1 text-xs text-ink/60">
                      {new Date(n.created_at).toLocaleString()}
                      {n.wishlist_item_id && <> · <Link className="underline" href={`/wishlist/${n.wishlist_item_id}`}>open product</Link></>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Tracked products" className="space-y-3">
            <h2 className="font-display text-2xl">Tracking</h2>
            {tracked.length === 0 ? (
              <p className="text-sm text-ink/75">You aren&apos;t tracking anything yet.</p>
            ) : (
              <ul className="space-y-2">
                {tracked.map((w) => (
                  <li key={w.id} className="card flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                    <div>
                      <Link className="font-medium hover:underline" href={`/wishlist/${w.wishlist_item_id}`}>{w.wishlist_items?.product_name ?? w.listing_title}</Link>
                      <p className="text-ink/70">
                        Target {formatPrice(Number(w.target_price))} · last seen {w.last_price !== null ? formatPrice(Number(w.last_price)) : "no price yet"}
                        {w.last_checked_at ? ` (${new Date(w.last_checked_at).toLocaleDateString()})` : ""}
                      </p>
                    </div>
                    <span className="flex gap-1.5 text-xs">
                      {w.alerted_at && <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-900">Target reached</span>}
                      {!w.active && <span className="rounded-full bg-sand px-2 py-0.5">Paused</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
