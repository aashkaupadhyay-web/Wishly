# Architecture

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind v3 · Supabase (Postgres, Auth, RLS) · Vercel · SerpAPI Google Shopping (optional) · Tesseract.js (in-browser OCR) · Vitest (+ PGlite for SQL tests).

## Request flow

```
Browser ──(anon key + user session cookie)──> Supabase (RLS enforces per-user access)
Browser ──> Next.js API routes ──> Supabase as the user (RLS applies)
                              └─> Supabase as service role ONLY for: SerpAPI quota/cache, shared-link read
Next.js server ──> SerpAPI (server-side only, key never reaches the browser)
```

- `middleware.ts` refreshes the session and redirects signed-out users away from `/discover /wishlist /shared /settings`. API routes also check auth themselves.
- Guests use Supabase **anonymous sign-ins**: a real user row with `is_anonymous = true`, same `authenticated` role, so the same RLS applies. A guest can upgrade in Settings (`updateUser`) and keeps their data (same user id).

## Data model (supabase/migrations)

| Table | Purpose |
|---|---|
| `profiles` | one row per auth user (created by trigger) |
| `catalog_products` | seeded sample bags, read-only for users |
| `wishlist_items` | a user's saved products (own rows only) |
| `recommendation_searches` / `_results` / `_feedback` | history + helpful/not-helpful, owned via the search |
| `shared_wishlists` / `shared_wishlist_items` | share links; **only a SHA-256 hash of the token is stored** |
| `serpapi_usage` | per-month (UTC) counter; no client policies, service role only |
| `serpapi_cache` | normalised live results, 14-day TTL; service role only |

SQL functions (service role only): `reserve_tracker_search(limit)` (like the above, plus a tracker cap of 60), `reserve_serpapi_search(limit)` (atomic guarded UPDATE, hard cap 250) and `get_shared_wishlist(token_hash)` (returns only whitelisted columns for non-revoked links).

## Recommendation pipeline (`src/lib/engine/match.ts`)

1. Candidates = catalog (+ live results normalised to the same `Product` type).
2. `hardFilter`: drop the original, duplicates, must-have failures, and must-haves whose attribute is unknown.
3. `scoreCandidate`: earned weight on **Prefer** attributes / total weight of preferred attributes x 100. Unknown earns 0. Weights in `config.ts`.
4. `coverageOf`: transparency numbers (how many preferred details the listing confirms, and how many of those match). Its match rate breaks score ties.
5. Rank: score, matched count, confirmed rate, fewer unknowns, Google's own order (live), then name.
6. `explain`: deterministic sentence from the comparison cells.

`/api/recommend` runs the engine once over everything with no limit, then returns the **top 3 overall** plus the **top 3 live** (so live results aren't crowded out by fully-attributed catalog items).

## Live search (`src/lib/serpapi`)

`buildQuery` (short query; soft style words and prefer-only closure omitted) -> `liveSearch` (cache check -> atomic reserve -> one fetch, 20 s timeout, no retry) -> `normalizeSerpResults` (drops accessories/non-bags, keeps one clean USD price (`readUsdPrice`; ranges and other currencies become unknown), keeps Google's rank, extracts attributes via `src/lib/extract.ts`). Failures return a status plus a short non-secret `detail`.

## Screenshots

Chosen in the browser, rasterised on a canvas, OCR'd with Tesseract.js (engine downloaded from a CDN on first use), then `extractAttributes` + `guessName` pre-fill the form. The image is not uploaded by default. If `ENABLE_AI_VISION` is on, an optional "Read photo with AI" button downsizes the image in the browser and POSTs it to `/api/read-image`, which validates the payload (type, size, magic bytes), calls Gemini vision once, keeps only whitelisted "clear" answers for the attributes a photo can show, and returns them; `ProductForm` applies them to empty fields only. Nothing is stored or logged. The image is kept by default (changed 2026-12-09, user request) as a downscaled data URL in `image_url`; the user can uncheck "Keep this image" to discard it.

## Price alerts

On a saved product the user clicks "Track price": one live search lists Google Shopping listings that show a price, and the user picks which one is the same product and types a target price (`price_watches`, max 5 per user, RLS per owner; users can only change the target and on/off). A daily Vercel Cron calls `/api/cron/check-prices` (needs `CRON_SECRET`). `runPriceChecks` (service role) takes active watches not read in 6 days, so each is read about weekly. It does a fresh search (cache bypassed), reserves a credit through `reserve_tracker_search` (counts toward the app's 250 and a separate 60/month tracker cap), finds the confirmed listing (same link, or same retailer and near-identical title; never a look-alike), stores the price, and inserts ONE `notifications` row when the price is at or below the target. The alert re-arms when the price climbs back above the target or the user changes the target. Alerts show as a badge on the Alerts nav link and on the Alerts page. Pure rules live in `src/lib/pricewatch.ts`.

## Link reader

`/api/read-link` (signed-in users, `ENABLE_LINK_READER`) fetches ONE pasted public page: `fetchPage` (`src/lib/linkreader/fetch.ts`) validates the target, follows at most 3 redirects re-validating every hop, and requests through `nodeRequest`, whose socket lookup (`safeLookup` in `net.ts`) only ever returns public IPs, with extra checks for IP-literal hosts and the connected address. `readPage` (`page.ts`) reads schema.org Product JSON-LD, Open Graph and the title, and runs only those product fields through `extractAttributes`. The route merges page attributes with the words in the address (`mergeAttributes`) and always answers 200 with a usable result, falling back to address words plus a reason. Used by Discover's "Add a link" and Save a product's "Paste a link".

## Sharing

Owner selects items -> API creates a 32-byte random token and stores both the token (owner-readable only, so the link can be re-displayed under Shared Wishlist) and its SHA-256 hash (the lookup key). Links created before migration `20261208000000` have no stored token: they work but can't be shown again. `/s/[token]` calls `get_shared_wishlist` via the service role and renders only whitelisted fields. Revoking sets `revoked_at`; the link then returns nothing.
