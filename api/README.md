# API

The server behind [`private/`](../private/): one serverless function with no dependencies. `vercel.json` sends every
`/api/*` request to `index.js`.

```mermaid
flowchart LR
  B[Private pages] --> I
  S[Strava, Garmin webhooks] --> I
  C[Nightly job] --> I
  I["index.js: routes, session check"] --> M["_lib: strava, simplefin, market, ..."]
  M --> D[("store.js: Redis, or a local file")]
  M --> O[Strava, SimpleFIN, Alpha Vantage]
```

| File in `_lib/` | What it does |
| --- | --- |
| `auth.js` | The password, the session cookie, encryption, the login limit |
| `http.js` | Reading requests and writing responses |
| `store.js` | The only file that knows where data lives |
| `workouts.js` | What a workout is, and the rules for changing one |
| `ingest.js` | Turns an outside activity into a workout, exactly once |
| `strava.js`, `garmin.js` | Where outside activities come from |
| `finance.js` | Accounts, balances, money in and out |
| `simplefin.js` | Linked bank accounts |
| `spending.js` | Pasted card statements |
| `market.js` | The watchlist |
| `seed.js` | The first two workouts, for an empty database |

## Routes

Every route needs a session, except the ones marked **open**.

| Routes | What they do |
| --- | --- |
| `auth/session`, `auth/login`, `auth/logout` | Sign in and out. **Open** |
| `workouts`, `workouts/:id`, `workouts/:id/merge` | The training log |
| `settings`, `export` | Its settings, and a download of everything in it |
| `strava/*` | Connect, sync, disconnect. The webhook is **open**, and nothing in an event is trusted beyond "go look" |
| `garmin/webhook` | **Open**, with a token |
| `finance`, `finance/accounts`, `finance/balances`, `finance/flow/:month` | The books |
| `finance/link`, `finance/tx/:month` | The bank link and its transactions |
| `finance/spending/*` | Statements, categories, subscriptions |
| `finance/market`, `finance/watch` | The watchlist |
| `finance/export` | A download of the finances |
| `cron/sync` | The nightly job. **Open**, with `CRON_SECRET` |

## Conventions

- **Store facts, derive in the browser.** Totals, streaks and ratios are worked out in `private/*/lib/`, in one tested
  place.
- **Money is whole cents. Everything else is SI.**
- **What the owner sets by hand wins** over any sync.
- **Missing settings answer 503** with the names of what's missing, never a fallback.

## Tests

```sh
npm test
```

They run against the real handler, with stand-ins for Strava, SimpleFIN and Alpha Vantage in `test/support/`. The storage
tests run the same contract against the local file and, where `redis-server` is installed, a real Redis.
