/*
 * store.js — the page's one copy of the data, and every way to change it.
 *
 * Nothing here is kept on the device: balances are read from the server each
 * time the page opens and held in memory only.
 */

import { api } from '/private/assets/session.js';
import { isoDate } from '../lib/compute.js';
import { mergeSpending } from '../lib/linked-spending.js';

export const state = {
  ready: false,
  accounts: [],
  flow: {}, // month totals typed by hand
  auto: {}, // month totals worked out from linked accounts
  link: { connected: false, simplefin: false, last_sync: null, connections: [], skipped: [], from: null, plaid: { configured: false, sandbox: false, pending: false, filling: false, items: [] } },
  syncing: false,
  connecting: false, // back from Plaid, finding out how it went
  market: null, // null until the Markets tab is first opened
  marketBusy: false,
  marketError: null,
  spending: null, // null until the Spending tab is first drawn: { cards, imports, rules, subs, transactions }
  spendingError: null,
  pickedMonth: null, // the month the Spending tab is showing, 'YYYY-MM'; null means the latest
  today: isoDate(new Date())
};

const listeners = new Set();
export function subscribe(fn) {
  listeners.add(fn);
}
function changed() {
  state.today = isoDate(new Date());
  for (const fn of listeners) fn(state);
}

/* ------------------------------------------------------------- The ledger */

export async function load() {
  const out = await api('finance');
  state.accounts = out.accounts;
  state.flow = out.flow;
  state.auto = out.auto || {};
  state.link = out.link || state.link;
  state.ready = true;
  changed();
}

/* ------------------------------------------------------- Linked accounts */

// Balances and transactions are filed under the owner's calendar day, so the server is told where that is.
const zone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch (e) {
    return undefined;
  }
};

/** Leave for Plaid's own sign-in page. `input`: { kind: 'bank' | 'invest' } or { item } to sign in to one again. */
export async function goToBank(input) {
  const out = await api('finance/plaid/start', { method: 'POST', body: input });
  location.assign(out.url);
}

/** Back from Plaid: finish what was started there, if anything was. */
export async function finishBank() {
  if (!state.link.plaid.pending || state.connecting) return null;
  state.connecting = true;
  changed();
  try {
    const out = await api('finance/plaid/finish', { method: 'POST', body: { tz: zone() } });
    if (out.done) await Promise.all([load(), state.spending ? loadSpending() : null]);
    return out;
  } finally {
    state.connecting = false;
    changed();
  }
}

export async function removeBank(id) {
  await api('finance/plaid/' + encodeURIComponent(id), { method: 'DELETE' });
  await load();
}

/** Ask the bank link for anything new. `force` is the owner asking; without it the server decides if it is too soon. */
export async function syncBank(force) {
  if (state.syncing) return null;
  state.syncing = true;
  changed();
  try {
    const out = await api('finance/link/sync', { method: 'POST', body: { force: Boolean(force), tz: zone() } });
    if (out.result.ran) await Promise.all([load(), state.spending ? loadSpending() : null]);
    return out.result;
  } finally {
    state.syncing = false;
    changed();
  }
}

export async function disconnectBank() {
  await api('finance/link', { method: 'DELETE' });
  await load();
}

export async function trackAgain(key) {
  await api('finance/link/restore', { method: 'POST', body: { key: key } });
  await load();
}

/** Fold an account kept by hand into the linked account that turned out to be the same one. */
export async function foldTogether(linkedId, manualId) {
  await api('finance/accounts/' + encodeURIComponent(linkedId) + '/absorb', { method: 'POST', body: { other: manualId } });
  await load();
}

export async function monthTransactions(month) {
  return (await api('finance/tx/' + month)).transactions;
}

export async function overrule(month, key, x) {
  const out = await api('finance/tx/' + month, { method: 'PATCH', body: { key: key, x: x } });
  await load();
  return out.transactions;
}

export async function addAccount(input) {
  const out = await api('finance/accounts', { method: 'POST', body: input });
  await load();
  return out.account;
}

export async function saveAccount(id, patch) {
  await api('finance/accounts/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
  await load();
}

export async function removeAccount(id) {
  await api('finance/accounts/' + encodeURIComponent(id), { method: 'DELETE' });
  await load();
}

/** balances: { accountId: cents | null }. Null removes that day's entry. */
export async function saveBalances(date, balances) {
  await api('finance/balances', { method: 'PUT', body: { date: date, balances: balances } });
  await load();
}

export async function saveMonth(month, totals) {
  await api('finance/flow/' + month, { method: 'PUT', body: totals });
  await load();
}

export async function removeMonth(month) {
  await api('finance/flow/' + month, { method: 'DELETE' });
  await load();
}

/* ------------------------------------------------------------- The market */

let round = 0;

/**
 * Show what the server has stored, then ask it to bring anything out of date
 * up to date in short rounds, redrawing as each round comes back.
 */
export async function loadMarket() {
  const mine = ++round;
  state.marketError = null;
  try {
    state.market = await api('finance/market');
    changed();
    let stuck = 0;
    while (mine === round && state.market.configured && state.market.pending > 0 && !state.market.budget.spent && stuck < 2) {
      state.marketBusy = true;
      changed();
      const before = state.market.pending;
      const next = await api('finance/market/refresh', { method: 'POST', body: { ms: 5000 } });
      if (mine !== round) return;
      state.market = next;
      // Another tab or the nightly job is already fetching: give it a moment rather than pile on.
      if (next.busy) await new Promise((done) => setTimeout(done, 2500));
      stuck = next.pending < before ? 0 : stuck + 1;
      changed();
    }
  } catch (err) {
    if (mine === round) state.marketError = err.message;
  } finally {
    if (mine === round) {
      state.marketBusy = false;
      changed();
    }
  }
}

export async function addCompany(symbol, name) {
  state.market = await api('finance/watch', { method: 'POST', body: name ? { symbol: symbol, name: name } : { symbol: symbol } });
  changed();
  loadMarket();
}

export async function removeCompany(symbol) {
  round++;
  state.market = await api('finance/watch/' + encodeURIComponent(symbol), { method: 'DELETE' });
  state.marketBusy = false;
  changed();
}

/* --------------------------------------------------------------- Spending */

/**
 * Linked accounts' spending and any card statements pasted in by hand, as one
 * list. Transactions come back as { k, c, d, n, t }; renamed here to read plainly.
 */
export async function loadSpending() {
  state.spendingError = null;
  try {
    const out = await api('finance/spending');
    out.transactions = out.transactions.map((t) => ({ key: t.k, card: t.c, date: t.d, cents: t.n, desc: t.t }));
    state.spending = Object.assign(out, mergeSpending(out, out.linked));
  } catch (err) {
    state.spendingError = err.message;
  }
  changed();
}

/** Read pasted text. `dry` shows what would be added without saving. `card`: { id } or { name }. */
export async function importStatement(text, card, dry) {
  const out = await api('finance/spending/import', { method: 'POST', body: { text: text, card: card || undefined, dry: Boolean(dry) } });
  if (!dry) await loadSpending();
  return out;
}

export async function undoImport(id) {
  await api('finance/spending/imports/' + encodeURIComponent(id), { method: 'DELETE' });
  await loadSpending();
}

/** File a merchant under a category from now on; null goes back to automatic. */
export async function setCategory(merchant, category) {
  await api('finance/spending/rules/' + encodeURIComponent(merchant), { method: 'PUT', body: { category: category } });
  state.spending.rules = Object.assign({}, state.spending.rules);
  if (category === null) delete state.spending.rules[merchant];
  else state.spending.rules[merchant] = category;
  changed();
}

/** 'hide' (with the last charge date), 'keep', 'track', or null to undo. */
export async function setSubscription(key, choice, at) {
  const out = await api('finance/spending/subs/' + encodeURIComponent(key), { method: 'PUT', body: { state: choice, at: at } });
  state.spending.subs = Object.assign({}, state.spending.subs);
  if (out.pref) state.spending.subs[key] = out.pref;
  else delete state.spending.subs[key];
  changed();
}

export function pickMonth(month) {
  state.pickedMonth = month;
  changed();
}
