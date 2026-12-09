# Change log

Newest last. Commit hashes are on `main`.

## 2026-11-18: initial build (`7049ab8`, merged with the GitHub-created LICENSE in `a204a00`)

Full MVP: Next.js 15 + Supabase auth and RLS; 44-bag seeded catalog; wishlist (URL and screenshot flows, edit/delete); deterministic engine (hard filters, weighted scoring, ranking, explanations); comparison table; helpful/not-helpful feedback; SerpAPI integration with atomic 250/month quota in SQL, caching, normalisation, kill switch; revocable hashed share links; Settings with quota display; README and tests (engine, SerpAPI mocks, and real-migration RLS/quota/share tests in PGlite).

First deployment issues fixed along the way: `node:crypto` imported into a client component (split `share.ts` / `share-server.ts`); "invalid path" on sign-up caused by `/rest/v1/` on the Supabase URL env var; email rate limit (turn off Confirm email).

## `9d13bfd`: live results get their own section

Catalog bags (fully attributed) always outranked live listings, so live results never reached the top 3. One ranking, two slices: "Top matches overall" and "From Google Shopping", each with a comparison table, plus a note on how many live results passed the must-haves.

## 2026-11-24

- `635b60f` **Guest mode:** "Continue as guest" via Supabase anonymous sign-ins, guest banner, sign-out warning, "Save my account" upgrade form in Settings, stale-guest cleanup SQL. (Initially blocked guests from live search.)
- `48c3e48` **Guests can use live search** (user's decision; they draw on the shared 250 pool).
- `4c01a08` **Live-search diagnostics:** failures show a short non-secret `Details:` reason; request timeout raised to 20 s and route `maxDuration` to 30 s. This fixed "Live search didn't respond" (most likely a timeout; the real error was never captured).
- `2d6992d` **Screenshot auto-fill:** in-browser OCR (Tesseract.js) reads the screenshot, shared text rules (`src/lib/extract.ts`) pre-fill name and attributes, user confirms. Verified on the sample screenshot in a browser.
- `ad2d785` **Live relevance (no extra credits):** ties follow Google's order, accessories/non-bags dropped, broader color/bag-type/closure vocabulary (adds Blue/Green/Gray/Pink), shorter queries (soft style words and prefer-only closure omitted), must-have pass count hidden when no must-haves.
- `7a01202` **Coverage + live shortcut:** each card shows "N of M preferred details confirmed · K of N match" (explains low live scores); the confirmed match rate breaks score ties; one-click "Focus on what listings usually state" sets silhouette/hardware/closure/size to Don't care when live search is on.
- `89008ae`, `3df020d`: `CLAUDE.md` and `docs/`.
- **Pink theme:** light pink background, maroon text, deeper rose accents. The palette lives in `tailwind.config.ts` (tokens `cream` = background, `ink` = text, `sand` = soft panels, `clay` = accents; names kept so every component follows). Faded text shades (`text-ink/40..70`) were bumped to `/55..80` for contrast on pink. Also fixed: bag illustrations now draw Blue, Green, Gray and Pink bags in those colors (they were falling back to grey). Gotcha: edit source files with UTF-8-safe tools (Node or the editor); a PowerShell 5.1 `Set-Content` pass corrupted `·`, `…` and `↗` once and had to be reverted from git.
- **Catalog grown from 44 to 150 bags.** The 44 originals keep their ids; 106 more are generated deterministically (fixed PRNG seed in `src/data/catalog.ts`) with forced coverage of bag types and colors, sane category rules (e.g. mini bags are mini, drawstring buckets have drawstrings), and about 1 in 12 "limited listings" with unconfirmed attributes. To load them, re-run `supabase/seed.sql` in the Supabase SQL editor (safe to repeat). Tests check uniqueness and minimum counts per attribute value.
- **"Describe it" tab on Save a product (2026-12-09, user request):** the typed-text interpreter (AI if `ENABLE_AI_PARSE`, otherwise rules, via the existing `/api/parse-request`) now also pre-fills the product form. `src/lib/describe.ts` keeps only stated attributes (ignores don't-care and budgets), builds a plain starting name ("Black leather tote"), and the typed wording goes into the editable description. Verified in a browser through a temporary page (rules path); the AI path is the same route as Discover.
- **Link reader (2026-12-10, user request, reverses the original no-scraping rule):** `ENABLE_LINK_READER` (initially opt-in; made ON by default the same day at the user's request, `false` turns it off). `/api/read-link` fetches one pasted public page (SSRF-guarded: public IPs only checked in the socket lookup, for IP literals and on the connected address; ports 80/443; 3 redirects re-validated; 6 s; 1 MB; HTML only; no cookies; honest User-Agent) and reads Product JSON-LD / Open Graph / title. Used by Discover "Add a link" and Save a product "Paste a link" (which now pre-fills name, retailer, image, USD price and attributes). Blocked sites fall back to address words with a reason. A bug found while testing: the first allow-list also blocked every public IPv4 address (Node matches IPv4 against ::ffff:0:0/96), and Node skips the lookup guard for IP-literal hosts; both fixed and covered by tests. CLAUDE.md and DECISIONS.md updated.
- **Discover: screenshot and link options (2026-12-09, user request):** besides typing, you can upload a screenshot (read in the browser with the same OCR as Save a product, never uploaded, never sent to AI) or add a link (first version: only the words in the address were read; since 2026-12-10 the optional link reader can read the page itself). Both set clearly stated attributes to Prefer and leave the rest alone. Browser OCR helpers moved to `src/lib/ocr-client.ts`; rules in `src/lib/sources.ts`.
- **Renamed (2026-12-09):** the Discover box "Describe what you want" is now "Describe changes to your preferences" (it adjusts the controls below it, so the old name read as redundant). Same behaviour. Older entries below use the old name.
- **Optional AI parsing (Gemini free tier)** for the "Describe what you want" box, with whitelisted validation and automatic fallback to the rules; user explicitly approved sending the typed text to Google.
- **Natural-language preferences:** "Describe what you want" box on Discover (rule-based, no credits). Also removed "rose" (Pink) and "silver bag/tote" (Gray) from the color rules because they misfire on phrases like "rose gold hardware". Note: OneDrive can lock `.next` during local builds (EBUSY/EINVAL); delete `.next` and rebuild.

## 2026-12-06: evaluation harness

- **Evaluation harness** (`eval/`, `npm run eval`, `docs/EVALUATION.md`): 50 hand-labeled "describe what you want" cases (basic, modes, synonyms, multi, unsupported, adversarial, noisy) and 40 listing titles (10+ traps) scored on precision, recall, invented/wrong values and note recall. Rules always run; the Gemini preference-parser row appears when `GEMINI_API_KEY` is set (run with `npm.cmd` in PowerShell if script execution is blocked). Rules baseline is a regression floor in `tests/eval.test.ts`.
- **Bugs the first run found** (before: 4 invented attributes on the 40 titles, precision 96.9%; after: 0, 100%): "Rose Gold Hardware" read as Gold, "Leather-Look" as Leather, "Faux Suede" as Suede, "Large Capacity" as size Large. If you use live search, run `delete from serpapi_cache;` so stale normalised results are dropped.
- **Label correction after seeing results:** injection cases `a01`/`a02` no longer expect a "can't express this" note (they are not shopper requests, so by the labeling rule the parser has nothing to report). Note recall went 54.5% -> 66.7% partly because of this, not because the parser improved.
- **Decision (user): evaluation first.** An AI reader for live listing titles was designed and built, then removed the same day at the user's request so the project starts with measurement. The design is in `docs/DECISIONS.md` as a deferred candidate.

## 2026-12-06 (later): AI photo reading

- **"Read photo with AI"** on the save-a-product page (`src/lib/ai/vision.ts`, `/api/read-image`, `ENABLE_AI_VISION`). Chosen by the user from a list of AI ideas. Opt-in per click; downsized in the browser; payload checked server-side (type, size, magic bytes); Gemini vision called once; only "clear" answers with whitelisted values for category, color, material, silhouette, hardware and closure are kept; `ProductForm` fills only EMPTY fields (edits are never overwritten); nothing stored or logged. Size and style are never requested; Vegan Leather is not offered.
- Shared Gemini call moved to `src/lib/ai/gemini.ts` (text parse behaviour unchanged, now accepts image parts).
- `npm run eval` gained a photo section that scores the reader on your own labeled photos in `eval/images/` (none yet).
- **Decision (user):** allow a second AI use, strictly as input reading; the AI hard rule is now "exactly two places". Rank/score/explain stay AI-free. The original brief (`docs/REQUIREMENTS.md`: "Screenshot save: no external AI") is unchanged and is deliberately superseded here.

## Decisions made with the user along the way

- Live search checkbox is opt-in per search.
- Keep passwords and add guest mode (not guest-only).
- Guests may use live search.
- Build the coverage line and live shortcut (options 1 and 3); skip per-listing detail enrichment (costs extra credits).
- Publish the repo as public under `aashkaupadhyay-web/Wishly`.

## 2026-12-08: share links can be shown again

- Owners can now copy their share links any time under **Shared Wishlist** (user request). The token is stored in a new owner-only column, with a check constraint tying it to its hash. **Requires running `supabase/migrations/20261208000000_share_token_visible.sql` in the Supabase SQL editor** (safe to repeat). Until then the app falls back to the old behavior (link shown once) instead of breaking sharing.
- Links created before the migration still work but show a note instead of an address. Create a new link if you need one you can copy.
- Security tradeoff recorded in `docs/DECISIONS.md`: a database leak or backup would now expose live links.

## 2026-12-09: pricing

- Prices on result cards, the compare table, wishlist cards and detail pages, the save/edit form (optional) and shared wishlists.
- **Budget preference** on Discover (max price + Must-have / Prefer / Don't care), also read from "Describe what you want" by both the rule parser and the optional Gemini parser.
- Live Google Shopping prices are read (single USD amount only). Catalog bags got clearly labeled **sample** prices.
- **Requires** running `supabase/migrations/20261209000000_prices.sql`, re-running `supabase/seed.sql`, and `delete from serpapi_cache;`. The app still works before that (no prices saved yet).
- Eval gold labels changed: u04 ("under $200 black tote") now expects a prefer budget of 200 instead of an "unsupported" note; a03 expects a prefer budget of 10. The scorer counts the budget like one more attribute.
- Reverses the original "no prices" rule; see `docs/DECISIONS.md`. Price tracking, alerts and checkout remain out of scope.

## 2026-12-09: listing accuracy (free changes)

- Wider title vocabulary in `src/lib/extract.ts`: more color names (oxblood, slate, fuchsia, moss...), leather by another name (cowhide, lambskin, calfskin), synthetic leather wording (pleather, leatherette, "synthetic leather" is Vegan Leather, never Leather), gold/silver-plated and brass-tone hardware, "crossover" bags. Traps added to the gold titles (faux cowhide, synthetic leather); gold set is now 46 titles.
- Live query: when too long, optional words are dropped before must-haves (previously the last words were cut, which could be a must-have size or closure).
- Result cards: when some preferred details are unconfirmed, the card also shows the match rate on the confirmed details (only when it is higher than the headline score). The headline score is unchanged: unconfirmed still earns nothing.
- Not done: dropping live results that contradict a preference (the engine already excludes must-have conflicts and scores prefer conflicts lower); real-title labeling needs exported `serpapi_cache` rows.

## 2026-12-09: live results under must-haves

- Live listings that only lack a stated must-have (and contradict nothing) now appear in a separate, clearly labeled "couldn't confirm every must-have" section instead of disappearing. Confirmed matches and the exclusion rules are unchanged; contradictions are still excluded. See `docs/DECISIONS.md`.

- **Live results lead the page (2026-12-09, user request).** With live search on and live results returned, Discover shows "From Google Shopping" first, then "From the sample catalog", then any unconfirmed live listings. Each source is ranked separately (top 3 each, same engine); the old combined "Top matches overall" is only used when live results are absent. Unconfirmed live listings stay below confirmed catalog matches on purpose.

## 2026-12-10: price alerts

- **Track price** on a saved product: pick the matching Google Shopping listing, set a target price, get an in-app alert (Alerts page + nav badge) when it's reached. Checked about weekly by a daily Vercel Cron; each check is one SerpAPI credit under a separate 60/month tracker cap; max 5 tracked products per user.
- **Requires** running `supabase/migrations/20261210000000_price_watch.sql`, adding a `CRON_SECRET` env var in Vercel and redeploying (so `vercel.json`'s cron is registered). Without them the app still works; the Track panel simply shows nothing useful.
- No email/SMS/push, no price history chart. See `docs/DECISIONS.md`.
