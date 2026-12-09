# Setup, configuration and deployment (full walkthrough)

Never paste real keys into chat, issues, commits or screenshots. `.env.local` is git-ignored.

## 1. Supabase (free plan)

1. Create a project. When asked about **Data access**: keep **Enable Data API** on; keep **Enable RLS on new tables automatically** on; also tick **Grant API access to new tables automatically** (the migrations and tests assume Supabase's default grants to `anon`/`authenticated`/`service_role`; without them the app fails with "permission denied").
2. **SQL Editor**, run in order, waiting for "Success" each time:
   1. `supabase/migrations/20260101000000_schema.sql`
   2. `supabase/migrations/20260101000100_rls_and_functions.sql`
   3. `supabase/migrations/20261208000000_share_token_visible.sql` (lets owners re-display share links; safe to repeat; on an existing project run just this one)
   4. `supabase/migrations/20261209000000_prices.sql` (adds the price columns; safe to repeat; on an existing project run it, then re-run `seed.sql` so catalog prices load, then `delete from serpapi_cache;` so cached live results gain prices)
   5. `supabase/migrations/20261210000000_price_watch.sql` (price alerts: watches, in-app notifications and the tracker credit cap; safe to repeat; on an existing project run just this one)
   6. `supabase/seed.sql` (150 catalog rows; idempotent, so re-running it after the catalog grows adds the new rows and leaves existing ids untouched; regenerate with `npm run seed:sql`).
3. **Authentication, Sign In / Providers, User Signups:**
   - Email provider on.
   - **Confirm email: off** for demos (Supabase's built-in email sender is limited to a handful of emails/hour on the free plan; "email rate limit exceeded" means you hit it). If on, add custom SMTP (Resend/Brevo free tiers) for real users.
   - **Allow anonymous sign-ins: on** (guest mode). Leave "Allow manual linking" off.
   - Captcha is recommended by Supabase for anonymous sign-ins but not implemented.
4. **Authentication, URL Configuration:** Site URL = your Vercel URL (or `http://localhost:3000` locally). Redirect URLs: `<site>/auth/callback` for each site you use.
5. **Project Settings, API Keys:** copy the **Project URL**, the **publishable/anon** key and the **secret/service_role** key. The Project URL must be the bare `https://<ref>.supabase.co` (no `/rest/v1/`, no trailing slash, no quotes).

## 2. Environment variables

| Variable | Visibility | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | bare project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | publishable/anon key (safe with RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **private** | server only; needed for live-search quota/cache and share links. Mark Sensitive in Vercel |
| `SERPAPI_KEY` | **private** | optional; mark Sensitive |
| `CRON_SECRET` | **private** | any long random string. Vercel Cron sends it to `/api/cron/check-prices` (daily, see `vercel.json`); without it the weekly price check is disabled. Mark Sensitive |
| `ENABLE_SERPAPI` | private | exactly `true` to enable live search; anything else disables it |
| `ENABLE_LINK_READER` | private | **on by default**; set `false` to stop the server fetching pasted product pages (see 4c); off = address words only |
| `SERPAPI_MONTHLY_LIMIT` | private | optional; can only lower the 250 ceiling |

`NEXT_PUBLIC_*` values are baked into the build: **redeploy after changing them.** Locally: `Copy-Item .env.example .env.local`, fill it in, `npm run dev`.

## 3. Vercel (Hobby)

1. Import `aashkaupadhyay-web/Wishly` as a Next.js project.
2. Add the environment variables above (Production, and Preview if you use previews).
3. Deploy. Afterwards put the Vercel URL into Supabase Site URL and Redirect URLs.
4. Pushes to `main` normally redeploy. If one doesn't, Deployments, **Create Deployment**, branch `main` (we saw auto-deploy not firing; suspected commit-author mismatch on Hobby).
5. Function limits: `/api/recommend` sets `maxDuration = 30`; the SerpAPI request has a 20 s timeout.

## 4. SerpAPI (optional)

1. Free account (250 searches/month); copy the API key.
2. Set `SERPAPI_KEY` and `ENABLE_SERPAPI=true` in Vercel, redeploy. Settings then shows status, used and remaining.
3. The app's counter resets on the 1st of each month 00:00 UTC; SerpAPI's own allowance may follow your billing date, so the SerpAPI dashboard is the source of truth.
4. Turn live search off for everyone with `ENABLE_SERPAPI=false` and a redeploy.
5. The 250 pool is shared by all users including guests. Each *new* query costs 1 credit; repeats are cached 14 days. Clear the cache with `delete from serpapi_cache;`.

## 4b. AI parsing for "Describe changes to your preferences" (optional, Gemini free tier)

1. Create a free API key in Google AI Studio (no card). Keep it secret; never paste it in chat.
2. In Vercel add `GEMINI_API_KEY` (Sensitive) and `ENABLE_AI_PARSE=true`, then redeploy. For the optional "Read photo with AI" button on the save-a-product page, also set `ENABLE_AI_VISION=true` (same key; the model must accept images, and the default does). The image goes to Google only when the user clicks that button and is never stored. To measure the AI features, run `$env:GEMINI_API_KEY="..."; npm.cmd run eval` locally and read `docs/EVALUATION.md` (photo scoring needs your own labeled photos in `eval/images/`). Optionally set `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). Google renames and retires models and free-tier availability varies, so if you see "AI unavailable (AI HTTP 404/403/429)" under the box, check the model list and your quota in AI Studio and change `GEMINI_MODEL`.
3. When off or failing, the box silently uses the built-in rule parser and says which one it used.
4. Privacy: only the typed text goes to Google. Per Google's terms, content sent through unpaid/free-tier Gemini API usage may be used to improve their products, so don't type anything sensitive. Screenshots, wishlists and account data are never sent.
5. Free tier limits are per Google project and can change; the route also throttles to 12 requests/minute per user per server instance.

## 4c. Link reader (optional)

1. Nothing to set: it is on by default and uses no key or paid service. To turn it off, set `ENABLE_LINK_READER=false` in Vercel and redeploy.
2. What it does: when a signed-in user pastes a link (Save a product, or Add a link on Discover), the server fetches that single public page and reads the product details the page states about itself (schema.org Product data, Open Graph tags, the title; a clear USD price if present). Those go through the same word rules as everything else, so anything not stated stays Unknown.
3. Safety limits (all in `src/lib/linkreader/`, covered by `tests/linkreader.test.ts`): public internet addresses only (loopback, private ranges, cloud-metadata 169.254.x.x, etc. are refused, including via redirects, IPv6 forms and DNS tricks), ports 80/443 only, at most 3 redirects, 6 s timeout, 1 MB, HTML only, no cookies or login, 10 links per minute per user per server instance, nothing stored, the full URL is never logged (host and reason only).
4. It never tries to get around a block. Sites that return 403/429/503 or a "verify you are human" page are reported as blocked and we fall back to the words in the address. Many large retailers do this, so expect mixed results. Some retailers' terms forbid automated access; you accepted that trade-off.
5. Vercel Hobby limits apply (the route has `maxDuration = 15`).

## 5. GitHub

Repo: https://github.com/aashkaupadhyay-web/Wishly (public, MIT). Add contributors under the **repository's** Settings, Collaborators, Add people (not account settings). Commit identity is a placeholder noreply address; set your own with `git config user.name/email` (a GitHub no-reply address keeps your real email private).

## 6. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Invalid path specified in request URL" on sign-up | `NEXT_PUBLIC_SUPABASE_URL` has a path; use the bare URL, redeploy |
| "email rate limit exceeded" | Supabase built-in email limit; turn Confirm email off or add SMTP |
| "Guest mode isn't enabled" | turn on Allow anonymous sign-ins |
| Live checkbox greyed out | read Settings status: `ENABLE_SERPAPI` not `true`, missing `SERPAPI_KEY`, or missing service-role key; redeploy after changes |
| "Live search didn't respond" | the notice now includes `Details:` (HTTP status, timeout, quota-check error); also see Vercel runtime logs |
| "temporarily unavailable" | the monthly 250 is used up; catalog still works |
| Live results never appear in the top 3 | by design they appear in their own "From Google Shopping" section |
| Low live similarity (30-40%) | listings rarely state hardware/closure/size; see the coverage line; use "Focus on what listings usually state" |
| Permission denied errors | "Grant API access to new tables" was off at project creation, or migrations weren't run in order |
| `tsc` errors from `.next/types` | delete `.next` and rebuild |
