# maxgibbard-site

Personal site. The public pages are static HTML with no build step. Behind a
login there is a private side, served by one serverless function and a small
database. No npm dependencies anywhere: `package.json` exists for its scripts
and to mark the code as ES modules. Same shape as `cookbook-site` otherwise:
push to `main`, Vercel redeploys.

## Running it

The public pages run on any static server, or straight off disk:

    python3 -m http.server 8000     # then open http://localhost:8000

The private side needs the API, so use the dev server (Node 20+):

    npm run dev                     # http://localhost:8000/private/  password: dev
    npm test

`npm run dev` does what Vercel does for this project: serves the files, runs
`middleware.js` in front of `/private`, and hands `/api/*` to `api/index.js`.
With no `.env.local` it keeps data in `.data/store.json` and the password is
`dev`. Neither default exists in production: the deployed API refuses to
answer until it has real settings.

## Layout

    index.html            home: the tree is the navigation
    projects.html         Technical projects, a README-style overview
    assets/house.css      what every public page shares: colors, type, masthead
    assets/home.css       home only: the tree's colors, glow, hover label
    assets/projects.css   Projects only
    assets/grove.js       the homepage tree
    assets/tree.js        the original Processing port (shown on Projects)
    assets/projects.js    the Projects page demos
    assets/base.css       reset and tokens; the private side still uses it as-is

    private/              everything behind the login
      login.html          the door
      index.html          the private index ("the back room")
      assets/             shared by private pages: session.js, dom.js, tip.js,
                          app.css (the kit the apps are built from), private.css
      workouts/           the training log (see below)
      finance/            finances (see below)

    api/index.js          every private endpoint, one function
    api/_lib/             auth, storage, workouts, ingest, strava, garmin,
                          finance, market, simplefin
    middleware.js         turns away anyone without a session at /private
    vercel.json           routes /api/* to the function, headers, nightly job
    scripts/              dev server, password hasher
    test/                 node --test; no browser needed

Each public section is its own page with its own stylesheet, and overrides the
custom properties in `base.css` (`--ground`, `--ink`, `--accent`, `--tree`, ...)
rather than restyling from scratch. That is what keeps six different looks from
turning into six unrelated codebases.

Still to build: `kitchen.html` (woodcut), `training.html` (telemetry),
`library.html` (card catalog), `travel.html` (treeline). The designs for all four
are in the Claude Design canvas. When each one lands, swap the matching `.band.soon`
block on the home page for an `<a class="band" href="...">`.

## The private side

### How it is locked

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

### Setting it up on Vercel (once)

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

### Adding the next app

Notes is still a placeholder on the private index. Each app is a folder under
`private/` plus routes in `api/index.js`. Auth, storage (`api/_lib/store.js`),
the fetch wrapper (`private/assets/session.js`) and the look are already
shared: `private/assets/app.css` is the instrument-panel kit (tokens, top bar,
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

**Spending** is what went out each month, from card statements pasted in by
hand. Open a statement PDF, select all, copy, and paste it into **Paste a
statement**; once a month per card is the rhythm. From that the tab draws:

- spending per calendar month, with the average of the whole months drawn
  across it. A month that is not wholly covered by every card's statements is
  drawn lighter, so half a month never passes for a cheap one;
- the picked month by category, each against its monthly average, opening to
  its charges. **Move** files a merchant under another category for good;
- every subscription, with when it was last paid and when the next charge is
  due. Its dot is green while payments arrive on time and amber once the next
  one is overdue. Nothing charged for three months (a cycle and a month for a
  yearly plan) and it drops into a "taken as cancelled" list on its own;
  **Remove** takes one off sooner, **Keep** holds one on, and **Restore**
  brings either back. A removed one that charges again comes back by itself,
  marked as such.

What counts: purchases, refunds (taken off their category), fees and interest.
Payments to the card are not spending: what they paid for already counted.

How a paste is read (`private/finance/lib/statement.js`):

- A copied PDF loses its table. Depending on the viewer a row arrives on one
  line or one cell per line, so the text is read as a stream of dates,
  descriptions and amounts rather than line by line. A foreign purchase's
  currency lines and amount are recognised and skipped.
- The statement's own printed totals are read too, and the preview says
  whether the lines add up to them. Some viewers move an amount a few rows
  from its line when copying; when that happens the preview says so instead
  of saving short. The bank's **CSV download** (Chase and Capital One both
  offer one) is always exact and can be pasted into the same box.
- The card and billing period come off the statement. A CSV that does not
  name its card asks which one.
- Pasting something twice adds nothing: a transaction on the same card, day
  and amount as one already stored is taken to be that one, so a month pasted
  from the PDF and again from the CSV does not double.
- Each paste can be undone from the Statements list.

Subscriptions are spotted three ways (`private/finance/lib/spending.js`): a
known service (Netflix, Spotify, Google One and about forty others), the same
price charged at least three times on a steady cycle, or a merchant marked by
hand from **Move**. Categories are rules written against real statement lines;
anything they miss is under Other until it is moved once.

Stored apart from the bank link's transactions (`spend:*`, not `fin:tx:*`), so
pasting a card that is also linked through SimpleFIN would not count it twice
in either place.

**Money** is your own books. Add each account once (a name, whether you own it
or owe on it, what it stands at), then **Update balances** whenever you look,
once a month is plenty. From that the page draws:

- the balance sheet as it stands, as one line of arithmetic: what you own −
  what you owe = what is yours, with a bar showing how much of what you own is
  the lender's and how much is yours;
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

The page has its own look, a ledger: ruled paper, blue ink for what is owned or
comes in, red for what is owed or goes out, black for what is left. It is the
same kit as the training log with the kit's colour tokens redefined in
`private/finance/finance.css`.

### Linked accounts

Balances and transactions can come from your banks through
[SimpleFIN Bridge](https://bridge.simplefin.org), a read-only feed that costs
$1.50 a month or $15 a year. Nothing needs setting on the server.

1. On SimpleFIN's site, connect your banks and create a setup token.
2. In Finances, open Settings, paste the token, Connect.

The token works once. The site trades it for an access URL, stores that
encrypted with `SESSION_SECRET`, and never sends it to the browser. Bank logins
are only ever typed at SimpleFIN, and nothing here can move money. To cut
access, Disconnect in Settings and disable the app on SimpleFIN's site.

What a sync does (`api/_lib/simplefin.js`):

- Each account from the feed is matched by its connection and id, never by
  name, and created if it is new. Its side of the ledger is a first guess from
  its name and whether its balance is below zero; change it if the guess is
  wrong.
- Its balance is recorded for the day the bank reported it, in your time zone.
- Posted transactions are stored by month, and money in and out is worked out
  from them (`private/finance/lib/flow.js`): only cash accounts and cards are
  summed, and an amount leaving one of your accounts and arriving in another
  within four days is a transfer, not spending. So a card payment or a move to
  savings is not counted, and a loan payment is.
- A month's sheet lists what was counted. Any transaction can be left out or
  counted by hand, and a month you type yourself stands over the linked figures.

Not counting anything twice:

- A linked account that is one you already kept by hand: open it and fold the
  two together. The name and history you kept carry over.
- A linked account you delete stays deleted through later syncs. Settings lists
  what was left out and can bring it back.

SimpleFIN refreshes from banks about once a day and expects about 24 requests a
day at most, so the site syncs when the page is opened after six hours, once a
night, and when asked, with a ceiling of 20 a day. The first sync reaches back
89 days, the most one request may ask for.

Banks disagree about how to write a debt: most report a card balance below
zero, some above. An account on the "owe" side has that settled the first time
it shows a balance, and its transactions are read accordingly. This was written
to the published protocol and checked against SimpleFIN's demo account, which
has no cards or loans in it, so look over the first sync of a real card.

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

## One house, different rooms

Every public page loads `base.css`, then `assets/house.css`, then its own
stylesheet. `house.css` holds what stays the same everywhere: espresso ground,
cream ink, green for anything you can follow, Fraunces (a soft, warm serif) for
the type, and the masthead (name top left linking back to the tree; GitHub,
Email and Private top right; stacked on a phone). Copy the masthead markup from
`projects.html` into each new page.

Each page then gets one or two twists of its own and nothing more. Projects
keeps the house masthead, then fades from espresso to black and switches to
macOS Terminal's Pro colors in monospace (SF Mono on a Mac, IBM Plex Mono
elsewhere), like an editor in dark mode. A new section should pick its own
small twist the same way rather than restyle the house.

Navigating between pages cross-fades in browsers that support view
transitions (`@view-transition` in `house.css`).

## The home page

The tree's own colors (`--tree`, `--tree-rest`, `--ground-line`) are at the
top of `assets/home.css`; `grove.js` reads those plus `--accent` from CSS, so
changing them there recolors the tree too.

The whole page is one fractal tree, drawn by `assets/grove.js`. Every branch
splits in two, all the way up from the trunk. The trunk, the first forks and the
roots are Family. Above that, each section owns one part of the crown, from
where it splits off out to its tips. Left to right: Travel and Library (the
smaller pair on the outer left edge), then Projects, Kitchen and Training (the
big quarters). GitHub, Email and Private sit top right (under the name on a
phone).

- As the cursor gets close, the nearest part leans toward it and brightens.
- Hovering a part dims the rest and shows its name and a one-line note, which
  settles in beside the cursor with no box around it. Parts that link somewhere
  turn green; "coming soon" parts and Family turn cream.
- Click goes there in the same tab. Cmd/Ctrl-click or middle-click opens a new
  tab, like a normal link.
- On a phone, the first tap shows the name, the second tap goes.
- The tree sways slightly, like a tree in a breeze. With `prefers-reduced-motion`
  it holds still (no sway, no lean); brightening and hover still work.
- Keyboard: the section links are real `<a>` elements in `nav.limbs`, visually
  hidden. Tabbing to one lights its part and shows its label; Enter follows it.

### Adding or finishing a section

The tree reads its sections from `nav.limbs` in `index.html`, in the same
left-to-right order as `SECTIONS` in `grove.js`:

    <a href="projects.html" data-note="Hardware and software I finished">Projects</a>
    <a role="link" aria-disabled="true" tabindex="0" data-note="Swim, bike, run">Training</a>

A link with no `href` shows "coming soon" and doesn't navigate. When
`training.html` exists, give it `href="training.html"` and drop the `role`,
`aria-disabled` and `tabindex` attributes. Nothing in `grove.js` changes.
Kitchen links to the cookbook site until the cookbook moves into this repo.

To swap which section gets which part of the tree, reorder the links.

The trunk's label comes from `data-trunk` and `data-trunk-note` on the canvas.

### Tuning the shape

In `assets/grove.js`:

- `SECTIONS`: which branch each section starts at, named by generation (`depth`,
  trunk = 0) and position across that generation counted from the left
  (`path`). The five must cover the crown without overlapping. `grow`
  lengthens a section that starts a generation later so it keeps its share.
- `TURN_L` / `TURN_R`: the two unequal turn angles at every fork, as in the
  original sketch. `JITTER` and `SEED` add a small fixed wobble per branch so
  the tree looks grown rather than stamped.
- `TRUNK_SHOW`: how tall the trunk is drawn relative to the crown.
- Pull strength is the `0.16` in the lean calculation in `frame()`; `reach` is
  how far away a part starts to notice the cursor. Only the nearest section
  leans, so the crown never pulls apart.

Every frame is drawn as one batched path per section per generation. If a frame
takes over 18ms the finest twigs drop out until there is headroom.

## The Projects page

`projects.html` ("Technical projects", technical work only) reads like a good
README: one 780px column, a short intro, then
one entry per project with a status on the left (a green dot means live or
underway), two or three sentences, a monospace line of what it runs on, and
links. Smaller things go in the plain list under "Also". To add a project, copy
an `<li class="project">` block; add `is-active` to its status for the dot.

Projects with more to show get an expand button in a narrow right-hand column;
it opens a `.more` block (how it works, what's next, and any demo). Leave the
button out for a project with nothing more yet. The demos live in
`assets/projects.js`:

- Cycling computer: simulated NMEA sentences (valid checksums) for a ride up
  Kelly Drive, decoded in the browser onto a mock of the planned screen. Click a
  sentence to decode it.
- Folio: a blank page with a word count and focus mode (Esc to leave). Text
  stays in the visitor's browser.
- This site: the original Processing tree (`assets/tree.js`), running small.

## The tree

`assets/tree.js` is the original Processing sketch, ported. It runs small on
the Projects page, under "This site". What carried over
unchanged:

- two independent offsets seeded at `random(-1, 1)`, so the tree is never symmetric
- `random(-3, 3)` on click, as in `mousePressed`
- length ratio `0.67` per generation, recursion while `len > minLen` (the sketch used 2)
- branch width from `map(len, h/5, 1, 12, 0.5)`
- `rotation = PI * (x + y) * 4 / width + PI` from pointer position

What is different, and why:

- **Canvas, not SVG.** At `minLen: 2` a full tree is roughly 2,000 strokes, and the
  pointer moves constantly. DOM nodes would not survive that; a canvas does not care.
- **Redraws on change, not every frame.** The sketch's `draw()` ran at 60fps whether
  anything moved or not. Here a pointer move, a scroll, a resize or a re-roll queues
  one frame.
- **Device pixel ratio.** The canvas backing store is scaled so branches stay crisp
  on a retina screen.
- **Slow-device guard.** If a frame takes over 26ms, the stopping length rises so the
  tree sheds its finest generation, and it drops back when there is headroom again.
- **prefers-reduced-motion.** Pointer and scroll listeners are not attached; the tree
  is drawn once and holds still.

### Usage

    new FractalTree('#tree', {
      stroke: '#7fd4f5',      // branch color
      rerollOn: '#tree-hit',  // element whose click re-rolls the offsets
      swing: 0.7,             // damping on the pointer angle (1 = the original)
      minLen: 2,              // stop recursing below this branch length
      trunk: 0.26,            // trunk length as a fraction of canvas height
      rootY: 0.93,            // root position, fraction of height (sketch: 0.8)
      growWithScroll: true,   // reveal a generation at a time as the page scrolls
      fade: 0.05,             // optional: tips draw lighter
      onDraw: function (tree) { /* tree.rotation, offset1, offset2, branchCount */ }
    });

Instance methods: `reroll()`, `invalidate()`, `draw()`, `destroy()`.

The click target is a real `<button class="tree-hit">` wrapping the canvas, with
its chrome stripped in CSS. A canvas with a click handler is invisible to the
keyboard and to screen readers; the button keeps Tab and Enter working and
carries the label.

## Content left to fill

Bracketed placeholders are real gaps, not filler. Currently:
the four unbuilt pages (race date, training volume, recipe timings, next books,
next trip).
