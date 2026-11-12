/*
 * flow.js — turning a pile of bank transactions into money in and money out.
 *
 * The hard part is not adding up; it is not counting the same money twice.
 * Moving $500 from checking to savings is $500 out of one account and $500
 * into another, and neither is income or spending. Paying a credit card is the
 * same: the spending already happened on the card. So before anything is
 * summed, transactions are paired off: an amount leaving one of your accounts
 * and the same amount arriving in another within a few days is a transfer.
 *
 * What counts:
 *   - Only everyday accounts are summed: cash accounts and credit cards. What
 *     happens inside a brokerage or retirement account (dividends, trades) is
 *     not income or spending in this sense.
 *   - Money moved to your own savings or brokerage is a transfer, so it stays
 *     "kept". A payment to a loan is money out: it left for good.
 *   - Anything can be overruled by hand: `x: 'skip'` leaves a transaction out,
 *     `x: 'count'` counts it even though it looks like a transfer.
 *
 * Pure functions, no storage, so the rules above are the ones under test.
 */

const COUNTED = new Set(['cash', 'card']);
const PAIR_WINDOW_DAYS = 4;

/** Do this account's transactions count as money in or out? */
export function isCounted(account) {
  return Boolean(account) && COUNTED.has(account.type);
}

/** Can a transaction on this account be one half of a transfer between your own accounts? */
export function canPair(account) {
  return Boolean(account) && (account.kind === 'asset' || account.type === 'card');
}

const dayNumber = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000);

/**
 * Decide what each transaction is.
 *   txs       [{ key, src, date: 'YYYY-MM-DD', cents, x }]  cents > 0 is money arriving in that account
 *   accounts  Map of src -> { kind, type }
 * Returns the same transactions, oldest first, each with a `status`:
 *   'in' | 'out'   counted
 *   'transfer'     the other half is in `pair`
 *   'skipped'      left out by hand
 *   'outside'      on an account that is not summed
 */
export function classify(txs, accounts) {
  const list = txs
    .map((t) => Object.assign({}, t, { status: null, pair: null }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  // Candidates for pairing, by amount, so the other half is looked up rather than searched for.
  const waiting = new Map();
  for (const t of list) {
    if (t.x || t.cents === 0 || !canPair(accounts.get(t.src))) continue;
    if (!waiting.has(t.cents)) waiting.set(t.cents, []);
    waiting.get(t.cents).push(t);
  }
  for (const t of list) {
    if (t.status || t.x || t.cents === 0 || !canPair(accounts.get(t.src))) continue;
    const day = dayNumber(t.date);
    let best = null;
    let bestGap = PAIR_WINDOW_DAYS + 1;
    for (const other of waiting.get(-t.cents) || []) {
      if (other.status || other.src === t.src) continue;
      const gap = Math.abs(dayNumber(other.date) - day);
      if (gap < bestGap) {
        best = other;
        bestGap = gap;
      }
    }
    if (!best) continue;
    t.status = best.status = 'transfer';
    t.pair = best.key;
    best.pair = t.key;
  }

  for (const t of list) {
    if (t.status) continue;
    if (t.x === 'skip') t.status = 'skipped';
    else if (!isCounted(accounts.get(t.src))) t.status = 'outside';
    else t.status = t.cents >= 0 ? 'in' : 'out';
  }
  return list;
}

/** Sum classified transactions by calendar month: { 'YYYY-MM': { in, out, count } }, cents, both positive. */
export function totalsByMonth(classified) {
  const out = {};
  for (const t of classified) {
    if (t.status !== 'in' && t.status !== 'out') continue;
    const month = t.date.slice(0, 7);
    if (!out[month]) out[month] = { in: 0, out: 0, count: 0 };
    if (t.status === 'in') out[month].in += t.cents;
    else out[month].out -= t.cents;
    out[month].count += 1;
  }
  return out;
}
