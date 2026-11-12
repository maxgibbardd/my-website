/*
 * store.js — the page's one copy of the data, and every way to change it.
 *
 * Nothing here is kept on the device: balances are read from the server each
 * time the page opens and held in memory only.
 */

import { api } from '/private/assets/session.js';
import { isoDate } from '../lib/compute.js';

export const state = {
  ready: false,
  accounts: [],
  flow: {}, // month totals typed by hand
  auto: {}, // month totals worked out from linked accounts
  link: { connected: false, last_sync: null, connections: [], skipped: [], from: null },
  syncing: false,
  market: null, // null until the Markets tab is first opened
  marketBusy: false,
  marketError: null,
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

export async function connectBank(token) {
  const out = await api('finance/link', { method: 'POST', body: { token: token, tz: zone() } });
  await load();
  return out.result;
}

/** Ask the bank link for anything new. `force` is the owner asking; without it the server decides if it is too soon. */
export async function syncBank(force) {
  if (state.syncing) return null;
  state.syncing = true;
  changed();
  try {
    const out = await api('finance/link/sync', { method: 'POST', body: { force: Boolean(force), tz: zone() } });
    if (out.result.ran) await load();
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
