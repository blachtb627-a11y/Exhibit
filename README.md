# Exhibit

A daily true crime game. Everyone gets the same real case and answers six questions from evidence revealed one exhibit at a time. When the case ends, they read what really happened.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # game rules + search-safety checker
npm run check:cases
```

In development, if no case is scheduled for today, the most recent case is served so there is always something to play. In production, `draft` cases are never served unless `EXHIBIT_ALLOW_DRAFTS=1` is set (local testing only).

| Env var | Default | Purpose |
| --- | --- | --- |
| `EXHIBIT_MIN_SAMPLE` | `50` | Finished plays needed before any percentages are shown |
| `NEXT_PUBLIC_SITE_URL` | request origin | Link shown in the share text |
| `EXHIBIT_ALLOW_DRAFTS` | unset | Serve draft cases in a production build (testing only) |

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
src/lib/server/         storage, player cookie, what-the-browser-sees projection
src/app/api/            route handlers from the spec
src/components/Game.tsx all screens
scripts/check-cases.ts  CLI for the checker
```

## Not built yet

- **Storage**: `src/lib/server/store.ts` is in memory. It resets on restart and isn't shared between serverless instances. Swap in Supabase using the spec's tables.
- **Payments**: `/api/store/checkout` returns 501. Needs Stripe Checkout, Billing and a webhook.
- Archive, settings screen, accounts/restore purchases, admin page, rate limiting, analytics, PWA/offline.
- The sample case (`case-0001`) is a **draft**: facts need checking and it needs 2+ sources before it can be scheduled.
