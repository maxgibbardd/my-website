# Finances

`/private/finance/`. Three tabs: Spending (opens first), Money and Markets. It looks like a ledger: blue ink for what's
owned or comes in, red for what's owed or goes out, black for what's left.

| Where | What it does |
| --- | --- |
| `js/app.js` | Loads the data and draws the tabs |
| `js/store.js` | The one copy of the data, and every way to change it |
| `js/view-*.js` | One per tab |
| `js/sheets*.js` | The forms, in a side sheet |
| `js/charts.js` | The charts, drawn by hand in SVG |
| `lib/` | Pure logic with tests: every sum, reading statements, categories, transfers |

Money is stored as whole cents. Nothing is kept on the device, and the private index never shows an amount.

## Spending

What went out each month, from card statements. Open a statement PDF, select all, copy, and paste it into **Paste a
statement**. Once a month per card is the rhythm.

It shows:

- **Each month's total** against the average. A month not fully covered by every card's statements is drawn lighter, so
  half a month never passes for a cheap one.
- **Categories** against their monthly average. **Move** files a merchant under another one for good.
- **Subscriptions**, with when each was last paid and is next due.

**What counts:** purchases, fees and interest, less refunds. Card payments don't, since what they paid for already counted.

### Reading a paste

A copied PDF loses its table, so `lib/statement.js` reads the text as a stream of dates, descriptions and amounts.

- The preview checks the lines against the statement's own printed totals, and says so if they don't add up.
- The bank's **CSV download** is always exact, and goes in the same box.
- Pasting something twice adds nothing: the same card, day and amount is taken to be the same transaction.
- Any paste can be undone from the Statements list.

### Spotting a subscription

`lib/spending.js` looks for a known service, the same price at least three times on a steady cycle, or a merchant marked by
hand from **Move**.

| Status | When |
| --- | --- |
| On time (green) | The last payment came when it should |
| Overdue (amber) | The next one is late |
| Taken as canceled | Nothing for three months, or a cycle and a month for a yearly plan |

**Remove**, **Keep** and **Restore** overrule it. A removed one that charges again comes back by itself.

## Money

Your own books. Add each account once, then **Update balances** about once a month. From that it draws:

- **the balance sheet**, as one line: what you own − what you owe = what's yours;
- **net worth** over time;
- **cash flow**, from two totals a month.

A new account is assumed to have held its first balance before you recorded it, so adding an old loan doesn't draw a cliff.
If something really was opened recently, record a 0 on the day it was.

### Linking a bank

Balances and transactions can come from [SimpleFIN Bridge](https://bridge.simplefin.org), a read-only feed ($1.50 a month
or $15 a year).

1. On SimpleFIN's site, connect your banks and create a setup token.
2. In Finances: Settings, paste the token, Connect.

The token works once. The site trades it for an access URL, stores that encrypted, and never sends it to the browser. Bank
logins are only typed at SimpleFIN, and nothing here can move money. To cut access, Disconnect in Settings and disable the
app on SimpleFIN's site.

**When it syncs:** on opening the page after six hours, once a night, and when asked, up to 20 times a day. The first sync
reaches back 89 days, the most a request may ask for.

**What it does** (`api/_lib/simplefin.js`):

- **Accounts** are matched by connection and id, never by name. A new one's side of the ledger is a first guess, so check
  it.
- **Transfers aren't spending.** An amount leaving one of your accounts and arriving in another within four days is a
  transfer (`lib/flow.js`). A loan payment does count.
- **You have the last word.** Any transaction can be left out or counted, and a month you type yourself stands.
- **An account you already kept by hand** can be folded into the linked one, with its name and history.
- **An account you delete** stays deleted. Settings can bring it back.

Banks disagree on whether a debt is written above or below zero. That's settled the first time an account on the "owe" side
shows a balance. It was checked against SimpleFIN's demo account, which has no cards or loans, so look over the first sync
of a real card.

> A card can be linked and pasted without counting twice. The two are stored apart (`spend:*` and `fin:tx:*`).

## Markets

A watchlist of up to eight companies: last close, the day's change, a hundred days of price, market cap and P/E. Opening a
row shows how the last two are worked out, and why there's no P/E when there isn't one.

Prices come from [Alpha Vantage](https://www.alphavantage.co)'s free tier. Add a key as `ALPHA_VANTAGE_KEY`; without one the
list has no numbers. The tier allows 25 requests a day, so `api/_lib/market.js`:

- asks for prices once per company per trading day, and for earnings and share counts once a week;
- serves everything from the database, refreshed by the nightly job;
- stops at 22 requests a day, says so, and keeps showing what it has.

## Not built yet

Savings rate, a P/E-against-growth chart, a concept card and a single-company deep dive.
