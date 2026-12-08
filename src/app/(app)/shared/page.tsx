import { createClient } from "@/lib/supabase/server";
import { SharedClient, type ShareRow } from "./SharedClient";

export const metadata = { title: "Shared Wishlist · Wishly" };

const BASE = "id, created_at, revoked_at, shared_wishlist_items(wishlist_items(product_name))";

export default async function SharedPage() {
  const supabase = await createClient();
  // RLS limits this to the signed-in owner's links. `token` exists after migration 20261208000000;
  // until it is applied, fall back to the old query so the page still works (links just can't be shown).
  let res = await supabase.from("shared_wishlists").select(`${BASE}, token`).order("created_at", { ascending: false });
  if (res.error) res = (await supabase.from("shared_wishlists").select(BASE).order("created_at", { ascending: false })) as unknown as typeof res;
  const data = res.data as unknown as { id: string; created_at: string; revoked_at: string | null; token?: string | null; shared_wishlist_items: unknown }[] | null;

  const shares: ShareRow[] = (data ?? []).map((s) => {
    const items = (s.shared_wishlist_items as { wishlist_items: { product_name: string } | null }[]) ?? [];
    return {
      id: s.id,
      created_at: s.created_at,
      revoked_at: s.revoked_at,
      token: s.token ?? null,
      names: items.map((i) => i.wishlist_items?.product_name).filter((n): n is string => Boolean(n)),
    };
  });
  return <SharedClient shares={shares} />;
}
