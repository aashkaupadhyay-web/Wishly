-- Price tracking: watches + in-app notifications + a separate monthly credit cap for the checker.
-- Safe to run more than once.
--
-- * price_watches: one watch per wishlist item. The user picks WHICH Google Shopping listing is the
--   same bag (so we never guess a match later) and sets a target price by hand.
-- * notifications: in-app only. Only the server (service role) can create them.
-- * The checker is a scheduled server job (service role). It spends SerpAPI credits through
--   reserve_tracker_search(), which counts against the app-wide 250 AND a separate tracker cap
--   (default 60), so tracking can never starve live search.

-- ---------- price_watches ----------
create table if not exists public.price_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  wishlist_item_id uuid not null unique references public.wishlist_items (id) on delete cascade,
  target_price numeric(10,2) not null check (target_price > 0 and target_price <= 100000),
  -- The listing the user confirmed is the same product.
  listing_title text not null check (char_length(listing_title) between 1 and 300),
  listing_url text check (listing_url is null or listing_url ~* '^https?://'),
  listing_retailer text,
  active boolean not null default true,
  -- Written only by the checker (service role).
  last_price numeric(10,2) check (last_price is null or (last_price >= 0 and last_price <= 100000)),
  last_checked_at timestamptz,
  last_status text check (last_status is null or last_status in ('ok', 'not_found', 'no_price', 'error')),
  alerted_at timestamptz,          -- set when an alert fired; cleared when the price rises above target again
  created_at timestamptz not null default now()
);
create index if not exists price_watches_due_idx on public.price_watches (last_checked_at nulls first) where active;

-- ---------- notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  wishlist_item_id uuid references public.wishlist_items (id) on delete cascade,
  kind text not null check (kind in ('price_drop')),
  title text not null check (char_length(title) <= 200),
  body text not null check (char_length(body) <= 500),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.price_watches enable row level security;
alter table public.notifications enable row level security;

drop policy if exists watches_select_own on public.price_watches;
drop policy if exists watches_insert_own on public.price_watches;
drop policy if exists watches_update_own on public.price_watches;
drop policy if exists watches_delete_own on public.price_watches;
create policy watches_select_own on public.price_watches for select to authenticated using (user_id = auth.uid());
create policy watches_insert_own on public.price_watches for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.wishlist_items w where w.id = wishlist_item_id and w.user_id = auth.uid())
  );
create policy watches_update_own on public.price_watches for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy watches_delete_own on public.price_watches for delete to authenticated using (user_id = auth.uid());

-- Users create a watch with the listing they picked (plus its current price) and may later change only the
-- target and the on/off switch. alerted_at, last_status and later price reads belong to the checker.
revoke insert, update on public.price_watches from anon, authenticated;
grant insert (user_id, wishlist_item_id, target_price, listing_title, listing_url, listing_retailer, last_price, last_checked_at, last_status)
  on public.price_watches to authenticated;
grant update (target_price, active) on public.price_watches to authenticated;
-- Changing the target re-arms the alert: the trigger below clears alerted_at (users can't write it directly).

create or replace function public.price_watches_reset_alert() returns trigger
language plpgsql as $$
begin
  if new.target_price is distinct from old.target_price then
    new.alerted_at := null;
  end if;
  return new;
end $$;
drop trigger if exists price_watches_reset_alert on public.price_watches;
create trigger price_watches_reset_alert before update on public.price_watches
  for each row execute function public.price_watches_reset_alert();

drop policy if exists notifications_select_own on public.notifications;
drop policy if exists notifications_update_own on public.notifications;
drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete_own on public.notifications for delete to authenticated using (user_id = auth.uid());
-- No insert policy: only the service role (the checker) creates notifications.
revoke insert, update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------- tracker credit cap ----------
alter table public.serpapi_usage add column if not exists tracker_reserved integer not null default 0 check (tracker_reserved >= 0);

-- Like reserve_serpapi_search, one guarded UPDATE: increments the app-wide counter (hard ceiling 250)
-- and the tracker counter (ceiling p_tracker_limit, itself capped at 60) together or not at all.
create or replace function public.reserve_tracker_search(p_tracker_limit integer default 60)
returns table (allowed boolean, used integer)
language plpgsql security definer set search_path = public as $$
declare
  m date := (date_trunc('month', now() at time zone 'utc'))::date;
  v integer;
begin
  insert into public.serpapi_usage (month_start, searches_reserved) values (m, 0)
  on conflict (month_start) do nothing;

  update public.serpapi_usage
     set searches_reserved = searches_reserved + 1,
         tracker_reserved = tracker_reserved + 1,
         updated_at = now()
   where month_start = m
     and searches_reserved < 250
     and tracker_reserved < least(greatest(p_tracker_limit, 0), 60)
  returning searches_reserved into v;

  if found then
    return query select true, v;
  else
    return query select false, (select u.searches_reserved from public.serpapi_usage u where u.month_start = m);
  end if;
end $$;

revoke all on function public.reserve_tracker_search(integer) from public, anon, authenticated;
grant execute on function public.reserve_tracker_search(integer) to service_role;
