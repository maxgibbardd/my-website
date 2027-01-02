# Private

Everything behind the login: the door, the private index, and the apps. The data comes from `api/index.js` (one serverless function), and `middleware.js` turns away anyone without a session. See the top-level README for running it locally.

## How it is locked

- **One password.** Only an scrypt hash of it is stored, in an environment
  variable. Eight wrong tries from an address locks that address out for
  fifteen minutes.
- **A signed cookie.** Logging in sets `mg_session`: HttpOnly, Secure,
  SameSite=Lax, good for 30 days. It is an HMAC-signed token, so there is no
  session table to leak. Changing `SESSION_SECRET` signs every device out.
- **Two doors.** `middleware.js` refuses to serve anything under `/private`
  (except the login page) without the cookie. Separately, every `/api` route
  checks the cookie itself. The pages hold no data; all of it comes from the
  API, so the second door is the one that matters.
- **No data in the pages or the repo.** Workouts and finances live in the
  database only.
  The one exception is `api/_lib/seed.js`, which holds the first two workouts
  and is written into an empty database once. Delete it, and its two lines in
  `api/index.js`, once the site has been opened for the first time.
- Strava tokens and the bank link's access URL are encrypted before they are
  stored. Writes from other origins
  are refused. Private pages are sent with `noindex`, a strict
  Content-Security-Policy and `no-cache`.

## Setting it up on Vercel (once)

1. **Database.** In the Vercel project: Storage, Create, Upstash for Redis
   (the free tier is plenty). Connect it to the project. That adds
   `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the environment.
   (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` work too.)
2. **Password.** Run `npm run hash-password`, type a long password, and put
   the line it prints in the project's environment variables as
   `PRIVATE_PASSWORD_HASH`.
3. **Secrets.** Two random strings, one each for `SESSION_SECRET` and
   `CRON_SECRET`:

       node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

4. Redeploy, open `/private/`, sign in. The login page lists anything still
   missing instead of failing quietly.

`.env.example` has every variable with a note on each.

## Adding the next app

Notes is still a placeholder on the private index. Each app is a folder under
`private/` plus routes in `api/index.js`. Auth, storage (`api/_lib/store.js`),
the fetch wrapper (`private/assets/session.js`) and the look are already
shared: [`DESIGN.md`](DESIGN.md) sets it out, and `private/assets/app.css` is the kit (tokens, top bar,
tabs, buttons, forms, sheets, tiles, panels, chart furniture) and each app adds
one stylesheet of its own after it. A new app starts at its own data and its
own screens.

## The training log

`/private/workouts/`. Vanilla JS modules, no framework.

- **Log.** One compact line per workout, grouped by week, opening in place to
  the full session. Edit, repeat (start today's workout from that one), merge,
  delete.
- **Logging.** Date, label, title, time, and the numbers that fit the label:
  distance and climb for a run, ride or swim; total volume for strength,
  either typed in or added up from the sets. Exercises are optional. Each
  exercise shows what you did last time. "Paste from notes" reads a workout
  typed the way it would be in a notes app.
- **Top strip.** Sessions this week against the goal, with a plain sentence on
  whether the goal is still reachable; the streak of weeks at goal; a calendar
  of the last several months.
- **Progress.** Sessions per week against the goal; the heaviest set (or most
  reps, or longest hold) per session for any exercise; pace per session for
  runs, rides and swims, with best times and mile splits from Strava.
- **Labels.** Upper, lower, full body, mobility, bike, run, swim, other. Add
  more in Settings, or for good in `private/workouts/lib/types.js`.

Everything is stored in SI units and converted for display, so switching
pounds to kilos in Settings rewrites nothing.

### Strava

1. Create an API application at <https://www.strava.com/settings/api>. Set
   **Authorization Callback Domain** to the site's domain (no `https://`).
2. Add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET` to the environment and
   redeploy.
3. In the log: Settings, Connect Strava. Then Import history for the backlog.

From then on an activity reaches the log three ways, each covering for the
one before: Strava's webhook within seconds of an upload, a check whenever the
log is opened, and a nightly sweep (`crons` in `vercel.json`).

### Garmin

Garmin Connect app: Settings, Connected Apps, Strava, allow uploads. A watch
upload then arrives through Strava, tagged with the watch. That is the
supported route.

`api/_lib/garmin.js` also accepts activities pushed directly by Garmin's
Activity API, but that API needs a partner key Garmin has to approve, and the
code has only been run against Garmin's documented format, not their service.

### Why nothing is duplicated

Every outside activity goes through `api/_lib/ingest.js`:

- An activity already linked to a workout refreshes it.
- An activity that is the same session as a workout already in the log is
  attached to it: same day, compatible label, and either the other record
  started within ten minutes (Garmin and Strava reporting one run) or it was
  typed by hand and is the only candidate that day. If it would be a guess, a
  separate workout is made and "Merge" in the log joins them.
- Anything else becomes a new workout.

The link is claimed with an atomic set-if-absent before anything is written,
so a webhook delivered five times at once still makes one workout. Fields you
set by hand are locked against later syncs; a workout you delete stays
deleted.

## Finances

`/private/finance/`. Three tabs; Spending opens first.

**Spending** is what went out each month, read off the banks and cards linked
through Plaid. From that the tab draws:

- the picked month's total and how it compares with the average, over a chart
  of every month that doubles as the month picker. A month not wholly covered
  by every card is drawn lighter, so half a month never passes for a cheap one;
- that month by category, each against its monthly average, opening to its
  charges. **Move** files a merchant under another category for good;
- every subscription, with when it was last paid and when the next charge is
  due. Its dot is green while payments arrive on time and amber once the next
  one is overdue. Nothing charged for three months (a cycle and a month for a
  yearly plan) and it drops into a "taken as cancelled" list on its own;
  **Hide** takes one off sooner, **Keep** holds one on, and **Restore**
  brings either back. A hidden one that charges again comes back by itself,
  marked as such. **Cancel** opens that service's own cancel or account page
  (`private/finance/lib/cancel.js`); nothing here can cancel for you. The
  subscriptions figure at the top goes to this list and lights what it adds up.

What counts (`private/finance/lib/linked-spending.js`): on a card, purchases,
refunds (taken off their category), fees and interest; on a checking account,
money that left for good, like rent, a debit card or a payment to a friend.
Paying a card is not spending, since what it paid for already counted, and
neither is moving money to your own savings or investments.

Subscriptions are spotted three ways (`private/finance/lib/spending.js`): a
known service (Netflix, Spotify, Google One and about forty others), the same
price charged at least three times on a steady cycle, or a merchant marked by
hand from **Move**. Rent and loan payments are left off. Categories are rules
written against real statement lines; anything they miss takes the category
Plaid gives it, and is under Other until it is moved once.

#### Pasted statements

For a card Plaid cannot reach, or for history from before it was linked: open a
statement PDF, select all, copy, and use **Paste a statement**. How a paste is
read (`private/finance/lib/statement.js`):

- A copied PDF loses its table. Depending on the viewer a row arrives on one
  line or one cell per line, so the text is read as a stream of dates,
  descriptions and amounts rather than line by line. A foreign purchase's
  currency lines and amount are recognised and skipped.
- The statement's own printed totals are read too, and the preview says
  whether the lines add up to them. Some viewers move an amount a few rows
  from its line when copying; when that happens the preview says so instead
  of saving short. The bank's **CSV download** is always exact and can be
  pasted into the same box.
- Pasting something twice adds nothing, and each paste can be undone.

A card that is both pasted and linked is one card when the last four digits
agree. A linked charge with a pasted one of the same amount within four days is
taken to be the same charge, so nothing counts twice. Pasted transactions are
stored apart from linked ones (`spend:*`, not `fin:tx:*`).

**Money** is your own books. Linked accounts keep themselves current; anything
else is added once by hand and kept up with **Update balances**. From that the
page draws:

- net worth and how it has moved, then the balance sheet as one line of
  arithmetic: what you own − what you owe = what is yours, with a bar showing
  how much of what you own is the lender's and how much is yours;
- net worth over time: the two lines and the gap between them;
- cash flow: money in and out per month and what was left, from two totals you
  type per month.

An account you only start recording later is assumed to have stood at its first
recorded balance before that, so adding an old loan today does not draw a cliff
in the chart. If something really was opened recently, record a 0 on the day
it was opened.

**Markets** is a watchlist. For each company: last close, the day's change, a
hundred days of price, market cap and P/E. Opening a row shows the working:
price × shares = market cap, price ÷ earnings per share over the last four
quarters = P/E, and why there is no P/E when there is none (a loss, or fewer
than four quarters reported). It starts with BA, GOOGL, SPCX and LUNR.

Money is stored as whole cents. Nothing is kept on the device, and the private
index shows when the books were last updated but never an amount.

### Linked accounts

Balances and transactions come from your banks through
[Plaid](https://plaid.com). To set it up, once:

1. Make an account at <https://dashboard.plaid.com> and start the Trial plan. It
   is free and covers ten bank connections. Removing a bank does not give its
   place back.
2. Under Developers, Keys, copy the client ID and the **production** secret into
   the Vercel project as `PLAID_CLIENT_ID` and `PLAID_SECRET`, and redeploy.
3. In Finances, **Connect a bank**.

How connecting works (`api/_lib/plaid.js`): the site asks Plaid for a sign-in
page and sends you there (Hosted Link), so bank logins are only ever typed on
Plaid's own domain and the private pages load no outside script. Plaid sends you
back, and the site trades the result for an access token, which is encrypted
with `SESSION_SECRET` and never sent to the browser. Only transactions and
balances are asked for. Account numbers are not, and nothing here can move
money. Changing `SESSION_SECRET` makes the stored tokens unreadable, and every
bank has to be removed and connected again.

What a sync does:

- Each account is matched by its bank and id, never by name, and created if it
  is new. Plaid says what kind it is; that can be changed here.
- Its balance is recorded for that day, in your time zone.
- Posted transactions are stored by month. Plaid keeps a cursor, so each sync
  asks only for what was added, corrected or taken back since the last. The
  first asks for two years; how much arrives is up to the bank, and it can take
  a few minutes, during which the page keeps asking.
- Money in and out is worked out from them (`private/finance/lib/flow.js`): only
  cash accounts and cards are summed, and an amount leaving one of your accounts
  and arriving in another within four days is a transfer, not spending.
- A month's sheet lists what was counted. Any transaction can be left out or
  counted by hand, and a month you type yourself stands over the linked figures.

The site syncs when Finances is opened after six hours, once a night, and when
asked. A bank that wants a new sign-in says so, and the others carry on.

Not counting anything twice:

- The same bank connected a second time is refused.
- A linked account that is one you already kept by hand: open it and fold the
  two together. The name and history you kept carry over.
- A bank you remove ends its access at Plaid. Its accounts and history stay, and
  pick up where they were if it is connected again.
- A linked account you delete stays deleted. Settings can bring it back.

Two feeds share the same books (`api/_lib/linked.js`). A SimpleFIN Bridge link
made before Plaid was added keeps working and can be disconnected in Settings,
but new ones are not offered.

`npm test` runs all of this against a stand-in for Plaid
(`test/support/fake-plaid.mjs`). To try it against Plaid's made-up banks, set
`PLAID_ENV=sandbox` and the sandbox secret in `.env.local`.

### Price feed

Prices come from [Alpha Vantage](https://www.alphavantage.co)'s free tier. Get
a key there and add it to the Vercel project as `ALPHA_VANTAGE_KEY`; until
then the watchlist shows its companies with no numbers.

The free tier allows 25 requests a day, about one a second, and its closing
prices are a day behind at most. `api/_lib/market.js` is built around that:

- one request per company per trading day for prices (the daily series carries
  the last close, the one before it and the sparkline);
- earnings and share count once a week per company, from the earnings and
  balance-sheet endpoints, because the all-in-one company overview is not on
  the free tier;
- everything is stored and served from the database; the key never reaches the
  browser; the nightly job refreshes prices so a morning visit fetches nothing;
- it stops at 22 requests a day and says so, and keeps showing what it has.

That is why the list holds eight companies at most. Market cap and P/E are
worked out in the browser from price, shares and earnings
(`private/finance/lib/compute.js`), not fetched.

### Not built yet

Savings rate, the P/E-against-growth chart, a concept card and a
single-company deep dive.
