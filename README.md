# Exhibit

A daily true crime game. Everyone gets the same real case and plays four rounds against the clock (what happened, who did it, how, and how they were caught), with evidence revealed one exhibit at a time. Each round has 50 seconds; every exhibit opened adds 40. Running out of time costs a heart and restarts the clock. The server keeps the clock (`tick` in `src/lib/game.ts`), so time away from the page still counts. When the case ends, they read what really happened.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # game rules, search-safety checker, storage
npm run check:cases
```

With no Supabase keys, the game runs on in-memory storage with no accounts (data resets on restart). To run with the real database and accounts locally (needs Docker):

```bash
npx supabase start          # local Postgres + Auth + a test email inbox at http://127.0.0.1:54324
npx supabase status -o env  # copy API_URL, PUBLISHABLE_KEY and SECRET_KEY into .env.local (see .env.example)
npm run dev
```

`npm test` also runs the storage tests against the database when `.env.local` has Supabase keys.

In development, if no case is scheduled for today, the most recent case is served so there is always something to play. In production, `draft` cases are never served unless `EXHIBIT_ALLOW_DRAFTS=1` is set (local testing only).

| Env var | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | unset | Supabase project. Unset = no accounts, in-memory storage |
| `SUPABASE_SECRET_KEY` | unset | Server-only key for the database. Never expose it |
| `EXHIBIT_SECRET` | unset | 32+ random characters; signs the anonymous-to-account merge token |
| `NEXT_PUBLIC_GOOGLE_AUTH` | unset | `1` shows "Continue with Google" |
| `EXHIBIT_MIN_SAMPLE` | `50` | Finished plays needed before any percentages are shown |
| `NEXT_PUBLIC_SITE_URL` | request origin | Link shown in the share text |
| `EXHIBIT_ALLOW_DRAFTS` | unset | Serve draft cases in a production build (testing only) |
| `STRIPE_SECRET_KEY` | unset | Turns on real payments (Case Files and lifelines). Unset = the buy buttons say payments aren't switched on |
| `STRIPE_WEBHOOK_SECRET` | unset | Signing secret of the Stripe webhook endpoint (see Payments) |
| `EXHIBIT_FAKE_PAYMENTS` | unset | `1` grants purchases without paying when Stripe isn't set up. Local testing only, never in production |

## Accounts

Nobody has to sign up to play. Every visitor gets an anonymous Supabase user on their first visit, so their progress is saved in the database from the first tap.

| Situation | What happens |
| --- | --- |
| Playing | No account needed |
| After a case, or on a 3+ day streak | "Save your streak" prompt |
| Buying lifelines or the archive pass | Account required, so purchases can be restored on any device |
| **Create account** (email code, or Google) | The anonymous user becomes permanent: same id, nothing moves, nothing is lost |
| **Sign in** on a new device | This device's anonymous plays move into the account, except cases the account already played. The account's streak continues |
| Sign out | The device starts again as a new anonymous player |

Email sign-in uses a 6-digit code (no password, no leaving the game).

How it's kept safe:
- The anonymous sign-in happens **in the browser**. Supabase limits anonymous sign-ins per IP address, and doing it on the server would put every player behind the server's one IP.
- The server checks every session with Supabase Auth (`getUser()`), never trusting the cookie alone.
- Browsers can't touch the database. Every table has row-level security with no policies, and privileges are revoked from browser roles. Only the server, with the secret key, reads and writes.
- Lifelines change only through atomic database updates, and each play has a version number. A double tap can't spend a lifeline twice or save two answers over each other. If a lifeline was spent but the play save lost a race, it is refunded.
- Moving plays after sign-in only happens with a signed, httpOnly, 30-minute token proving which anonymous player that browser was.

### Setting up the hosted Supabase project

The project **Exhibit** (`gygiankccnvwzffeaqax`, US East, URL `https://gygiankccnvwzffeaqax.supabase.co`) exists and has the schema from `supabase/migrations/` applied. Steps 1 and 2 below are done; 3 onwards are dashboard settings still to do.

1. Create a project (US East suits a game whose day starts at US Eastern midnight).
2. Apply the schema: `npx supabase link --project-ref <ref>` then `npx supabase db push` (or paste `supabase/migrations/*.sql` into the SQL editor).
3. **Authentication > Sign In / Providers**: turn on **Allow anonymous sign-ins** and **Allow manual linking**. Keep **Confirm email** on.
4. **Authentication > Emails**: make the **Magic link** and **Change email address** templates show the code with `{{ .Token }}`. Copy them from `supabase/templates/`.
5. **Authentication > URL Configuration**: set the Site URL to your domain and add `https://<your-domain>/auth/callback` to the redirect URLs.
6. Set up custom SMTP (Resend, Postmark, SendGrid...). Supabase's built-in email only sends a few emails an hour, which isn't enough for real players.
7. Recommended: turn on CAPTCHA (Turnstile) for anonymous sign-ins to stop bots creating users.
8. Optional Google: create OAuth credentials in Google Cloud, add them under Providers > Google, set `NEXT_PUBLIC_GOOGLE_AUTH=1`.
9. Put the env vars from `.env.example` into Vercel.

Anonymous users who never come back pile up. Supabase has no automatic cleanup; schedule something like:

```sql
delete from auth.users where is_anonymous and created_at < now() - interval '60 days';
```

## Practice case and the daily case

The home screen has two parts:

- **Practice case** (free, no account): a fixed case anyone can play to learn the game. It lives in `src/content/packs/practice/` and is served as a free pack (`PRACTICE_PACK`, no product), so plays are stored with `is_archive = true` and never touch daily stats. Its id is in `src/lib/practice.ts`.
- **Daily case** (new every 24 hours): needs a free account whenever accounts are on (Supabase configured). Anonymous players get `account_required` from the play routes and see Create account / Log in on the home screen. With no Supabase (local testing) anyone can play it.

Daily cases are generated: edit `scripts/cases/daily_*.py` (one `publish_date` per case), then run `python3 -I scripts/cases/build_daily.py`, which writes `src/content/cases/daily-NNN.json` and the `index.ts` registry. The stats screen lists a player's past daily cases next to the average score and percentile of everyone who played.

## Case Files

A one-time purchase ($4.99, set in `src/lib/products.ts`) unlocks a pack of 15 cases that can be played any time, in any order, separately from the daily case.

- **An account is required** to buy and to play them, so the purchase and progress follow the player to any device. Anonymous players see the offer and are asked to create a free account first.
- Same rules as the daily case (4 timed rounds, 4 answers each, 3 hearts, lifelines). Plays are stored with `is_archive = true`, one per player per case, and never touch daily stats, streaks or percentiles.
- The server checks ownership on every request (`resolveCase` in `src/lib/server/actions.ts`); a case's questions and answers never reach a browser that hasn't unlocked it.
- Pack 1 (`src/content/packs/case-files-1/`) covers 15 heists, cons and frauds, each with 2-3 sources in its case file. The JSON is generated: edit the text in `scripts/cases/case_files_1_part*.py`, then run `python3 scripts/cases/build_case_files_1.py` (it also spreads the correct answers evenly across positions). `npm run check:cases` checks pack cases too.

### Payments (Stripe)

Checkout uses Stripe Checkout through its REST API. Prices come from the server, never the browser.

1. In Stripe, copy the secret key into Vercel as `STRIPE_SECRET_KEY` (sensitive). Use a test key (`sk_test_...`) first.
2. In Stripe, **Developers > Webhooks > Add endpoint**: `https://<your-domain>/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` and `charge.dispute.created`. Put its signing secret in Vercel as `STRIPE_WEBHOOK_SECRET`.
   - A full refund or a chargeback revokes the purchase: Case Files stop being owned and bought lifelines are taken back (never below zero). Partial refunds keep it.
   - A purchase only counts if Stripe says it was paid, in USD, at the full price, by the player who started it. `EXHIBIT_FAKE_PAYMENTS` is ignored on the live Vercel deployment.
3. Redeploy. Buy something with Stripe's test card `4242 4242 4242 4242`, then switch to live keys.

A purchase is recorded when Stripe calls the webhook or when the player lands back on the site, whichever comes first. Each payment is only counted once, so lifelines can't be added twice.

## Keeping cases un-googleable

Players could look up the real crime, so anything a free player sees must give a search engine nothing to work with. `npm run check:cases` runs as part of `npm run build` and fails the build if it finds a problem.

| What players see | Rule | If broken |
| --- | --- | --- |
| Question prompts, answer options, Exhibits A and B (free) | No years or decades, digits, money, months, named days or holidays, quotation marks, proper nouns (names, places, companies, nicknames), or any of the case's `search_terms` | **Error**: the build fails |
| Exhibits C and D (paid) | Same checks | **Warning**: a writer must look again. Exhibits stay on screen for later questions, so one searchable paid clue gives away every remaining answer |
| Case file (after the case ends) | Not checked | |

Each case lists its own `search_terms` (names, places, years, nicknames, the make of the getaway car...). The checker makes sure none of them appear in free text. Add anything a player could search for.

The checker can't catch a phrase that is distinctive in plain words (for example "the burglary where the gang was in their seventies"). A writer still has to read each exhibit and ask: "If I typed this into a search engine, would the case come up?"

Write free exhibits about **what an investigator could observe**, not **where and when**:

| Searchable (don't) | Search-safe (do) |
| --- | --- |
| London, 2015. | Nobody realised anything was wrong until staff came back after a long holiday weekend. |
| £14 million in gems vanished. | Small metal boxes lay pried open and empty across the floor of a basement room. |
| "Biggest burglary in English legal history" | Dust and chunks of concrete covered the floor inside the vault. |

### Leaks the browser can't see

The server never sends: correct answers (until solved), unopened exhibits, later questions and their options, the case title, or the case file (until the case ends). The page title and share text are generic. Case JSON lives in `src/content/cases`, which is imported only by server code (`server-only`).

## Layout

```
src/content/cases/      case JSON (server-only) + index.ts registry
src/lib/searchSafety.ts searchability + shape checks
src/lib/game.ts         pure game rules (scoring, hearts, exhibits, lifelines)
src/lib/stats.ts        funnel, percentile, titles (real counts only, 50-play minimum)
src/lib/share.ts        spoiler-free share text
src/lib/server/         storage (memory + Supabase), sessions, merge token, what-the-browser-sees projection
src/components/         Game.tsx (all screens), AccountModal.tsx, browser Supabase client
supabase/               local config, migrations, email templates
src/app/api/            route handlers from the spec
scripts/check-cases.ts  CLI for the checker
```

## Not built yet

- **Hosted Supabase project**: created with the schema applied; the dashboard auth settings, email service and keys in the hosting environment are still to do (see above).
- **Payments**: built, but off until the Stripe keys are added (see Payments). No refunds screen yet: refund in the Stripe dashboard and remove the row from `purchases`.
- Archive pass (replaying past daily cases), settings screen, admin page, rate limiting, analytics, PWA/offline.
- Daily cases are written up to the last `publish_date` in `scripts/cases/daily_*.py`. Add more before then: with `EXHIBIT_ALLOW_DRAFTS=1` the site repeats the latest case, without it the home screen says no case is filed.
