-- Prices (USD): shown on results, stored on saved items, and usable as a budget preference.
--
-- catalog_products.price holds SAMPLE prices for the fictional catalog (re-run supabase/seed.sql after
-- this migration to fill them). wishlist_items.price is optional and entered by the user. Live Google
-- Shopping prices are never stored in these tables (they live in the 14-day serpapi_cache).
--
-- The public shared-wishlist function now also returns the price. Its return type changes, so it is
-- dropped and recreated (same grants: service role only). Safe to run more than once.

alter table public.catalog_products add column if not exists price numeric(10, 2)
  check (price is null or (price >= 0 and price <= 100000));
alter table public.wishlist_items add column if not exists price numeric(10, 2)
  check (price is null or (price >= 0 and price <= 100000));

drop function if exists public.get_shared_wishlist(text);
create function public.get_shared_wishlist(p_token_hash text)
returns table (
  product_name text, retailer text, product_url text, image_url text, category text, subcategory text,
  color text, material text, style text, silhouette text, hardware text, closure text, size text,
  shape text, description text, price numeric
)
language sql stable security definer set search_path = public as $$
  select w.product_name, w.retailer, w.product_url, w.image_url, w.category, w.subcategory,
         w.color, w.material, w.style, w.silhouette, w.hardware, w.closure, w.size, w.shape, w.description,
         w.price
    from public.shared_wishlists sw
    join public.shared_wishlist_items si on si.shared_wishlist_id = sw.id
    join public.wishlist_items w on w.id = si.wishlist_item_id and w.user_id = sw.owner_user_id
   where sw.token_hash = p_token_hash and sw.revoked_at is null
   order by w.created_at desc;
$$;

revoke all on function public.get_shared_wishlist(text) from public, anon, authenticated;
grant execute on function public.get_shared_wishlist(text) to service_role;
