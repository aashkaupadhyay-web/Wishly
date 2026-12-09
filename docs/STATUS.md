# Status

_Last updated: 2026-11-24._

## Verified

- Lint, TypeScript, production build, and 57 automated tests pass (`npm test`):
  - engine: filtering, scoring, ranking, explanations, coverage, tie-breaks;
  - SerpAPI: normalisation, query building, quota/cache/failure handling (mocked; spends no credits), URL safety;
  - extraction rules for live search and screenshots;
  - SQL: the real migrations and seed run in PGlite with Supabase-style roles to check RLS isolation, the atomic quota function (250 cap under concurrency, UTC month reset) and the share-link access path.
- Manually confirmed on the deployed site: sign-in, discovery from the catalog, live Google Shopping results (after raising the timeout), guest mode setup, and the Discover live section.
- The real OCR engine reads the sample screenshot in a browser and pre-fills name + all eight attributes.

## Not verified / known limitations

- **AI parsing has never been run against the real Gemini API** (no key was available in development). It is covered by mocked tests only. The default model name (`gemini-3.5-flash-lite`) and free-tier availability come from Google's docs, which were inconsistent; if it fails the UI shows the reason and uses the rules. Gemini request shape: `generateContent` with JSON mime type, key in `x-goog-api-key`.

- **Eval gold sets were drafted by Claude** and need team review; they are small (50 + 40) and find failure modes rather than estimating accuracy. The 40 titles were written by us, not sampled from real Google Shopping; the rules read ~94% of what they state, so real listings may behave differently. To measure that, label 30-50 real titles (from `serpapi_cache` in Supabase, which costs no credits) and add them to `eval/title-cases.ts`.
- **Link reader** (on by default; `ENABLE_LINK_READER=false` disables): the fetcher was verified against a local server (refused), neutral public test sites (worked over http/https, redirects, non-HTML, 403) and mocked SSRF cases, but it has not been tried on real retailer pages or inside the deployed app. Expect many retailers to block it. Throttle is per server instance.
- **AI photo reading** (`ENABLE_AI_VISION`) has never been run against the real Gemini API or real photos (covered by mocked tests only). Whether the default model accepts images on your free tier is unverified. Photo accuracy is unmeasured until 15-20 labeled photos are added to `eval/images/`. A photo can't show size or style, and leather vs vegan leather look alike, so those are deliberately not suggested. The throttle is per server instance, so it is a best-effort guard for the free quota.
- The Gemini row of `docs/EVALUATION.md` is empty until the eval is run with a real `GEMINI_API_KEY`.
- OCR on arbitrary user screenshots (quality varies; text only, not images; retailer is not guessed).
- **Prices:** catalog prices are invented sample prices; live prices come from Google Shopping, may be up to 14 days stale (cache) and only a single USD amount is read. The pricing UI has not been exercised in a real browser session yet.
- **Price alerts** have only been tested with unit and database tests, never against the real Google Shopping or the real Vercel Cron. Open questions: how often a saved listing is still returned by a name-based search (if not, the alert says "couldn't find it"), and whether Google's link for a listing stays stable between checks.
- Live results confirm few attributes, so similarity scores are low by design; coverage shows why.
- Google may return results that ignore soft query words (e.g. leather bags for a nylon search).
- Free tiers: Supabase pauses idle projects and rate-limits auth email; Vercel Hobby is non-commercial; SerpAPI is 250 searches/month and its reset date may not match the app's UTC calendar-month counter.
- Vercel did not auto-deploy some pushes (suspected commit-author mismatch); deploy manually from the dashboard if needed.
- Commits are authored as a placeholder identity (`Wishly <wishly@users.noreply.github.com>`).
- No CAPTCHA on guest sign-ins.
- Screenshot flow, guest upgrade and sharing have not been exercised end-to-end by automated browser tests.

## Ideas not built

- Per-key SerpAPI quotas / multiple keys.
- Product-detail enrichment for live results (costs extra credits per listing).
- AI reading of live listing titles (Gemini fills attributes the rules miss, with a verified quote per value). Designed and prototyped, then removed to start with evaluation; see `docs/DECISIONS.md`.
- CAPTCHA for anonymous sign-ins.
- Resetting the quota counter on SerpAPI's own billing date.
