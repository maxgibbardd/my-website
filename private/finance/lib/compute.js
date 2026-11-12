/*
 * compute.js — every sum on the finance page, with no DOM in sight so it can
 * be tested on its own.
 *
 * Personal side: a balance sheet (own − owe = yours) at any date, built by
 * carrying each account's last known balance forward, and money in and out by
 * month. Market side: the same handful of ratios the page teaches, derived
 * from price, shares and earnings rather than fetched ready-made.
 */

/* ------------------------------------------------------------------ Dates */

export function isoDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

/* ---------------------------------------------------------- Balance sheet */

/**
 * What an account stood at on a date: the last balance recorded on or before
 * it. Before the first entry it is taken to have held that first balance, on
 * the reasoning that an account written down for the first time today almost
 * always existed yesterday; counting it as zero until then would draw a cliff
 * that never happened. An account that really was opened later gets a 0
 * recorded on an earlier date. Null only when nothing was ever recorded.
 */
export function balanceAt(history, date) {
  if (!history.length) return null;
  let found = history[0][1];
  for (const [d, value] of history) {
    if (d > date) break;
    found = value;
  }
  return found;
}

export function latestEntry(account) {
  const h = account.history;
  return h.length ? h[h.length - 1] : null;
}

/** own − owe = yours, from each account's last known balance as of a date. */
export function totalsAt(accounts, date) {
  let own = 0;
  let owe = 0;
  for (const a of accounts) {
    const v = balanceAt(a.history, date);
    if (v === null) continue;
    if (a.kind === 'liability') owe += v;
    else own += v;
  }
  return { date: date, own: own, owe: owe, yours: own - owe };
}

/**
 * The balance sheet at every date anything was recorded, oldest first. Between
 * its own entries an account holds its last balance, and before its first
 * entry its first (see balanceAt).
 */
export function timeline(accounts) {
  const dates = new Set();
  for (const a of accounts) for (const [d] of a.history) dates.add(d);
  const at = accounts.map(() => 0);
  const held = accounts.map((a) => (a.history.length ? a.history[0][1] : null));
  return [...dates].sort().map(function (date) {
    let own = 0;
    let owe = 0;
    accounts.forEach(function (a, i) {
      while (at[i] < a.history.length && a.history[at[i]][0] <= date) held[i] = a.history[at[i]++][1];
      if (held[i] === null) return;
      if (a.kind === 'liability') owe += held[i];
      else own += held[i];
    });
    return { date: date, own: own, owe: owe, yours: own - owe };
  });
}

/**
 * The part of a timeline inside a window. If history began before the window,
 * a point is added at its left edge with the values carried in, so the line
 * starts at the edge instead of at the first entry inside.
 */
export function clip(points, from) {
  if (!from) return points;
  const inside = points.filter((p) => p.date >= from);
  const before = points.filter((p) => p.date < from).pop();
  if (before && (!inside.length || inside[0].date > from)) inside.unshift(Object.assign({}, before, { date: from, carried: true }));
  return inside;
}

/** How "yours" moved against the closest point at least `days` back. Null without enough history. */
export function changeOver(points, days) {
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const target = addDays(last.date, -days);
  let base = null;
  for (const p of points) {
    if (p.date <= target) base = p;
  }
  // Not that much history yet: measure from the beginning instead, and say so through `from`.
  if (!base) base = points[0];
  if (base === last) return null;
  return { from: base.date, to: last.date, delta: last.yours - base.yours };
}

/** Open accounts whose latest balance is older than `days`, or that have none at all. */
export function staleAccounts(accounts, today, days) {
  return accounts.filter(function (a) {
    if (a.closed) return false;
    const last = latestEntry(a);
    return !last || daysBetween(last[0], today) > days;
  });
}

/* -------------------------------------------------------------- Cash flow */

/**
 * Month totals as a run of consecutive months ending with the latest one
 * recorded (or `through`, when given), at most `limit` long. Months with
 * nothing recorded are kept as gaps so the time axis stays honest.
 */
export function flowMonths(flow, limit, through) {
  const keys = Object.keys(flow || {}).sort();
  if (!keys.length) return [];
  const last = through && through > keys[keys.length - 1] ? through : keys[keys.length - 1];
  const out = [];
  let m = keys[0];
  while (m <= last) {
    const e = flow[m];
    out.push(e ? { month: m, in: e.in, out: e.out, net: e.in - e.out, recorded: true, source: e.source || 'typed', partial: Boolean(e.partial) } : { month: m, in: 0, out: 0, net: 0, recorded: false });
    m = addMonths(m, 1);
  }
  return limit ? out.slice(-limit) : out;
}

/**
 * One set of month totals from two sources. What was typed by hand for a month
 * stands; otherwise the figures worked out from linked accounts are used.
 * Each entry says where it came from.
 */
export function mergeFlow(typed, auto) {
  const out = {};
  for (const [month, e] of Object.entries(auto || {})) out[month] = { in: e.in, out: e.out, source: 'linked', partial: Boolean(e.partial) };
  for (const [month, e] of Object.entries(typed || {})) out[month] = { in: e.in, out: e.out, source: 'typed', partial: false };
  return out;
}

/** The share of income kept, or null when nothing came in. */
export function savingsRate(entry) {
  return entry && entry.in > 0 ? (entry.in - entry.out) / entry.in : null;
}

/* ----------------------------------------------------------------- Market */

/** Earnings per share over the last four reported quarters, or null with fewer than four. */
export function trailingEps(quarters) {
  const four = (quarters || []).slice(0, 4);
  if (four.length < 4) return null;
  return four.reduce((sum, q) => sum + q.eps, 0);
}

/**
 * Everything the watchlist shows for one company, derived from what is stored:
 *   price, change        the last close against the one before it
 *   cap                  price × shares outstanding
 *   pe                   price ÷ earnings per share over the last four quarters
 * peWhy says why there is no P/E when there is none: 'loss' (the four quarters
 * add up to a loss, so there are no earnings to price), 'short' (fewer than
 * four quarters reported) or 'none' (no earnings data).
 */
export function valuation(item) {
  const bars = (item.daily && item.daily.bars) || [];
  const last = bars.length ? bars[bars.length - 1] : null;
  const prev = bars.length > 1 ? bars[bars.length - 2] : null;
  const price = last ? last[1] : null;
  const change = last && prev ? price - prev[1] : null;
  const quarters = (item.earnings && item.earnings.quarters) || [];
  const eps = trailingEps(quarters);
  const shares = item.shares && item.shares.value ? item.shares.value : null;

  let pe = null;
  let peWhy = null;
  if (price === null) peWhy = 'none';
  else if (!quarters.length) peWhy = 'none';
  else if (eps === null) peWhy = 'short';
  else if (eps <= 0) peWhy = 'loss';
  else pe = price / eps;

  return {
    symbol: item.symbol,
    name: item.name,
    price: price,
    asOf: last ? last[0] : null,
    change: change,
    pct: change !== null && prev[1] ? change / prev[1] : null,
    closes: bars,
    shares: shares,
    sharesAsOf: item.shares ? item.shares.as_of : null,
    cap: price !== null && shares !== null ? price * shares : null,
    eps: eps,
    quarters: quarters.slice(0, 4).reverse(),
    pe: pe,
    peWhy: peWhy,
    problem: item.daily && item.daily.error ? item.daily.error : null
  };
}
