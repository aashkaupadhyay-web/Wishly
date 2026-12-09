# Wishly: project guide for Claude Code and contributors

Wishly is a free-tier shopping assistant for **handbags**: save products from any retailer, say which attributes are must-have / prefer / don't-care, and get ranked alternatives from a built-in catalog plus optional live Google Shopping (SerpAPI). Deployed on Vercel + Supabase. Repo: https://github.com/aashkaupadhyay-web/Wishly

Docs, read before changing behaviour:

- `docs/REQUIREMENTS.md`: the full original product brief (what must and must not exist).
- `docs/ARCHITECTURE.md`: how it fits together (data model, pipeline, flows).
- `docs/DECISIONS.md`: why things are the way they are.
- `docs/SETUP.md`: complete Supabase / Vercel / SerpAPI / GitHub setup, env vars, troubleshooting table.
- `docs/STATUS.md`: what's verified, known limits, ideas not built.
- `docs/CHANGELOG.md`: history of changes and the decisions made with the user.

## Hard rules (from the original product brief; don't break these)

- **$0 budget.** No paid AI/APIs, no paid plans. Only free tiers (Supabase, Vercel Hobby, SerpAPI free = 250 searches/month).
- **AI is allowed in exactly two places** (both optional, free-tier Google Gemini, in `src/lib/ai/`), only as *input reading*. (The original brief said one; the user approved the second on 2026-12-06. See `docs/DECISIONS.md`.)
  1. **"Describe changes to your preferences" → preference settings** (`/api/parse-request`, `ENABLE_AI_PARSE` + `GEMINI_API_KEY`), used on **Discover** and, since 2026-12-09, on the **Save a product page's "Describe it" tab** (same route, same flag: typed text fills the editable product form via `src/lib/describe.ts`; no new AI surface): sends only the typed text, output validated against whitelists, falls back to the rule parser (`src/lib/nlsearch.ts`) on any failure.
  2. **"Read photo with AI" on the save-a-product page** (`vision.ts`, `/api/read-image`, `ENABLE_AI_VISION` + `GEMINI_API_KEY`): the image is sent to Google **only when the user clicks the button**, is never stored or logged, and only suggests attributes a photo can show (never size or style). Only answers labeled "clear" are kept, values are whitelisted, and suggestions fill only EMPTY form fields; the user confirms before saving. Without the flag or on any failure the in-browser OCR flow is unchanged.
  - **AI must never rank, score, explain, or judge products.** Output is always untrusted and validated.
  - Measure changes with `npm run eval` (`eval/`, report in `docs/EVALUATION.md`). Add a gold case for every bug found.
- **Price tracking credit use is capped at 60/month inside the 250** (`reserve_tracker_search`, hard-coded in SQL), max 5 watches per user, each re-checked about weekly. The cron route needs `CRON_SECRET` and is disabled without it. The checker is the one place besides share links where the service role reads cross-user rows; it only touches `price_watches`, the item name, and writes `notifications`.
- **SerpAPI is optional and capped at 250 searches/month for the whole app** (not per user). The cap is enforced atomically in SQL (`reserve_serpapi_search`) and hard-coded at 250. Reserve a credit *before* calling, count failures, never retry, check cache *before* reserving. The app must work with no key / `ENABLE_SERPAPI=false`.
- **One recommendation engine** (`src/lib/engine/match.ts`) for both catalog and live results. Never fork it.
- **Never treat unknown as a match.** Unknown / "Other" earn no points and fail must-haves. (Live listings that fail only because a must-have is unstated are shown in a separate, labeled "unconfirmed" section, never as matches.) Don't infer attributes the text doesn't state.
- **Prices are display + budget only** (changed 2026-12-08 at the user's request; see `docs/DECISIONS.md`). A price may be read from Google Shopping (USD, one clean amount only), stored, shown, and used as a budget preference (max price, must / prefer / don't care) in the one engine. Unknown price never matches a budget. Catalog prices are clearly labeled SAMPLE prices. Price tracking exists in ONE narrow form (added 2026-12-10): a user-confirmed Google Shopping listing, a manual target price, a weekly server check, and an IN-APP alert. Still forbidden: price history charts, emails/SMS/push, checkout, purchasing, crawling or bulk-scraping retailer sites (the single-page link reader below is the only page fetching allowed). `docs/REQUIREMENTS.md` ("no prices") is superseded on this point.
- **Secrets stay server-side.** `SERPAPI_KEY` and `SUPABASE_SERVICE_ROLE_KEY` never go in client code, `NEXT_PUBLIC_*`, logs, or the repo. Don't print or paste keys.
- **URL safety:** only http(s) URLs (`isSafeHttpUrl` in `src/lib/validation.ts`). **Server-side fetching of a user's link exists in exactly one place: the link reader** (`/api/read-link`, `src/lib/linkreader/`, added 2026-12-10 at the user's request, reversing the original "no scraping / no URL fetching" rule). It is **on by default** (changed 2026-12-10, user request) and is switched off with `ENABLE_LINK_READER=false`; signed-in users only, one pasted page per request, and must keep ALL of its guards: public IP addresses only (checked inside the socket's DNS lookup AND for IP-literal hosts AND on the connected address), ports 80/443 only, at most 3 redirects with every hop re-validated, 6 s timeout, 1 MB cap, HTML only, no cookies/login, honest User-Agent, per-user throttle, nothing stored, the full URL never logged, and it never tries to get around a block (403/429/bot walls fall back to the words in the address). Don't add crawling, bulk fetching, JavaScript rendering, proxies or header spoofing. Any change to `net.ts`/`fetch.ts` needs the SSRF tests in `tests/linkreader.test.ts` to keep passing.
- RLS on every user-owned table. Every API route authenticates itself (`requireUser`).

## Commands

```powershell
npm install
npm run dev          # http://localhost:3000 (needs .env.local, see .env.example)
npm run lint
npm run typecheck
npm test             # vitest: engine, serpapi, extract, and db (real migrations in PGlite)
npm run build
npm run seed:sql     # regenerate supabase/seed.sql from src/data/catalog.ts
```

Before declaring a change done: lint, typecheck, tests and a production build should all pass. If `tsc` complains about `.next/types/...` after deleting a page, delete `.next` and rebuild.

## Layout

```
src/app/(app)/        signed-in pages: discover, wishlist (+new, [id]), shared, settings
src/app/api/          wishlist, recommend, feedback, share (+[id])
src/app/s/[token]/    public read-only share page (service-role + SQL function)
src/app/login, auth/callback, setup
src/lib/engine/match.ts    filtering, scoring, ranking, explanations, coverage
src/lib/config.ts          weights, option lists, equivalences, SerpAPI constants (tune here)
src/lib/extract.ts         deterministic text -> attributes (live search AND screenshot OCR)
src/lib/serpapi/           query builder, normalizer, quota+cache search client, Supabase runtime deps
src/lib/validation.ts      zod schemas + URL safety
src/data/catalog.ts        150 sample bags: 44 hand-written + 106 deterministically generated (source of supabase/seed.sql)
supabase/migrations/       schema, RLS, SQL functions (run in order)
supabase/maintenance/      optional SQL housekeeping (stale guests)
tests/                     vitest suites
```

## Gotchas learned the hard way

- **Next route files may only export HTTP handlers** (plus config like `maxDuration`). Put helpers elsewhere.
- **Client components must not import server-only code or `node:crypto`.** That's why `src/lib/share.ts` (client-safe) and `src/lib/share-server.ts` (hashing) are split.
- `NEXT_PUBLIC_*` values are baked in at **build** time: after changing them in Vercel you must redeploy. `NEXT_PUBLIC_SUPABASE_URL` must be the bare project URL (no `/rest/v1/`).
- Vercel auto-deploy from pushes has been unreliable here (suspected commit-author mismatch on Hobby). If a push doesn't deploy, use Create Deployment on `main`.
- Supabase's built-in email is heavily rate-limited; "Confirm email" is best off for demos. Guest mode needs "Allow anonymous sign-ins" enabled in Supabase.
- Cached live searches (`serpapi_cache`, 14 days) keep old normalised data; clear with `delete from serpapi_cache;` after changing extraction rules.
- Tailwind v3 and ESLint 8 are deliberate (Next 15 setup). `next lint` is deprecated but works.
- Windows dev machine: Git lives at `C:\Program Files\Git\cmd` and may not be on a session's PATH.

## Working agreements

- Keep it simple; this is an MVP. No new infrastructure or paid services without asking.
- Add or update tests with behaviour changes (`tests/`). The SQL/RLS tests run the real migrations in PGlite, so keep migrations plain Postgres.
- Don't commit or push unless asked. End commit messages with the Co-Authored-By line used in this repo's history.
- Never commit `.env*` (only `.env.example`).
