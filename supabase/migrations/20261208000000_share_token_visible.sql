-- Let owners see their share links again.
--
-- Until now only SHA-256(token) was stored, so a link could be shown once at creation. To make it
-- displayable any time, the token itself is stored next to its hash. It is a random 256-bit secret
-- readable only by the owner (existing RLS policy shares_select_own); visitors never touch this
-- table, and get_shared_wishlist() does not return it. Links created before this migration have a
-- null token and keep working, but can't be re-displayed.
--
-- Safe to run more than once.

alter table public.shared_wishlists add column if not exists token text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shared_wishlists_token_matches_hash') then
    -- The stored token must be a well-formed token whose hash is the one used for lookups, so the
    -- address shown to the owner is guaranteed to be the address that works.
    alter table public.shared_wishlists
      add constraint shared_wishlists_token_matches_hash
      check (token is null or (token ~ '^[A-Za-z0-9_-]{43}$' and token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')));
  end if;
end $$;
