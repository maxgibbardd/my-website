/*
 * linked.js — what every bank feed shares once its data is here.
 *
 * Two feeds can fill the books: Plaid (plaid.js) and, where it was set up
 * earlier, SimpleFIN Bridge (simplefin.js). Each only knows how to fetch. This
 * file owns what they fetched: the transactions by month, the rules about what
 * counts, and the choices made by hand.
 *
 *   fin:link           how far back the feeds reach, which months hold
 *                      transactions, and the accounts left out by hand
 *   fin:tx:YYYY-MM     { key: { s, d, n, t, p, a, g, x } }
 *                        s the account's source key, d the day it posted,
 *                        n cents (arriving is positive), t description,
 *                        p merchant, a the day it was made if that differs,
 *                        g the feed's own category, x overruled by hand
 *   fin:auto           money in and out per month, worked out from those
 */

import { getJSON, setJSON } from './store.js';
import { HttpError } from './http.js';
import * as fin from './finance.js';
import { classify, totalsByMonth } from '../../private/finance/lib/flow.js';
import { linkedSpending } from '../../private/finance/lib/linked-spending.js';

export const LINK = 'fin:link';
export const AUTO = 'fin:auto';
export const LOCK = 'fin:link:lock';
export const txKey = (month) => 'fin:tx:' + month;

export const DAY_MS = 86400 * 1000;
export const MIN_GAP_MS = 15 * 60 * 1000;

export const clock = (c) => (c.now ? c.now() : Date.now());

/* ------------------------------------------------------------ Small parts */

/** "113845.51" -> 11384551. Exact: bank amounts are decimal strings and are never passed through a float. */
export function toCents(value) {
  const m = /^\s*(-)?(\d+)(?:\.(\d+))?\s*$/.exec(typeof value === 'number' ? value.toFixed(2) : String(value));
  if (!m) return null;
  const frac = (m[3] || '').padEnd(3, '0');
  const cents = Number(m[2]) * 100 + Number(frac.slice(0, 2)) + (frac[2] >= '5' ? 1 : 0);
  if (!Number.isSafeInteger(cents)) return null;
  return m[1] && cents !== 0 ? -cents : cents;
}

export function zoneOk(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch (e) {
    return false;
  }
}

/** The calendar date of a moment where the owner lives. Balances and transactions are filed by this. */
export function localDate(ms, tz) {
  const parts = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms))) parts[p.type] = p.value;
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function clip(text, n) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, n);
}

/**
 * Banks disagree about debts. Most report a card you owe $640 on as −640.25,
 * with purchases negative; some report 640.25, with purchases positive. For
 * an account on the "owe" side, which of the two it is gets decided once, the
 * first time a balance other than zero is seen (so a card paid down past zero
 * does not flip), and is decided again if the owner moves the account to the
 * other side of the ledger. Transactions are stored as the bank sent them and
 * turned the right way round when they are read.
 * Returns true if anything about the account changed.
 */
export function settleSigns(account, cents) {
  const src = account.source;
  if (src.provider === 'plaid') return false; // Plaid always writes what is owed as a positive number
  if (account.kind !== 'liability') {
    if (!src.invert && !src.signs) return false;
    delete src.invert;
    delete src.signs;
    return true;
  }
  if (src.signs || !cents) return false;
  src.signs = 'set';
  src.invert = cents > 0;
  return true;
}

export async function readLink(store) {
  return (await getJSON(store, LINK)) || {};
}

/* ------------------------------------------------- Money in and out, auto */

export async function allTransactions(c, link) {
  const months = link.months || [];
  const raw = months.length ? await c.store.mget(months.map(txKey)) : [];
  const out = [];
  raw.forEach(function (text) {
    let doc = {};
    try {
      doc = text ? JSON.parse(text) : {};
    } catch (e) {
      doc = {};
    }
    for (const [key, t] of Object.entries(doc)) out.push({ key: key, src: t.s, date: t.d, cents: t.n, text: t.t, payee: t.p || null, made: t.a || null, group: t.g || null, x: t.x || null });
  });
  return out;
}

export async function classified(c, link) {
  const accounts = await fin.readAccounts(c.store);
  const bySource = new Map(accounts.filter((a) => a.source).map((a) => [a.source.key, a]));
  const txs = await allTransactions(c, link);
  // Amounts from an account whose bank writes debts as positive numbers are turned round here (see settleSigns).
  for (const t of txs) if (bySource.has(t.src) && bySource.get(t.src).source.invert) t.cents = -t.cents;
  return { list: classify(txs, bySource), bySource: bySource };
}

/**
 * The owner changed a linked account (its side of the ledger, or its kind).
 * Its signs are settled again from the last balance on record, and every
 * month is worked out again, since both decide what its transactions count as.
 */
export async function reconsider(c, id) {
  const accounts = await fin.readAccounts(c.store);
  const account = accounts.find((a) => a.id === id);
  if (!account || !account.source) return;
  const [history] = await fin.readHistories(c.store, [id]);
  const dates = Object.keys(history).sort();
  if (settleSigns(account, dates.length ? history[dates[dates.length - 1]] : 0)) await fin.writeAccounts(c.store, accounts);
  await recompute(c);
}

/** Work out every month's totals again. Called after anything that could change them. */
export async function recompute(c) {
  const link = await readLink(c.store);
  const totals = totalsByMonth((await classified(c, link)).list);
  // The month the feed starts in is only part of a month unless it starts on the 1st.
  if (link.from && link.from.slice(8) !== '01' && totals[link.from.slice(0, 7)]) totals[link.from.slice(0, 7)].partial = true;
  await setJSON(c.store, AUTO, totals);
  return totals;
}

/** Every transaction filed under a month, newest first, each with what it was counted as. */
export async function monthDetail(c, month) {
  month = fin.cleanMonth(month);
  const link = await readLink(c.store);
  const { list, bySource } = await classified(c, link);
  return list
    .filter((t) => t.date.slice(0, 7) === month)
    .reverse()
    .map((t) => ({ key: t.key, date: t.date, cents: t.cents, text: t.text, payee: t.payee, account: bySource.has(t.src) ? bySource.get(t.src).name : null, status: t.status, x: t.x }));
}

/** Overrule one transaction: 'skip' leaves it out, 'count' counts it even if it looks like a transfer, null undoes either. */
export async function overrule(c, month, input) {
  month = fin.cleanMonth(month);
  const x = input && input.x;
  if (x !== 'skip' && x !== 'count' && x !== null) throw new HttpError(400, 'A transaction can be left out, counted, or put back to automatic.');
  const doc = (await getJSON(c.store, txKey(month))) || {};
  const key = String((input && input.key) || '');
  if (!Object.prototype.hasOwnProperty.call(doc, key)) throw new HttpError(404, 'That transaction is not in this month.');
  if (x) doc[key].x = x;
  else delete doc[key].x;
  await setJSON(c.store, txKey(month), doc);
  await recompute(c);
  return monthDetail(c, month);
}

/* ------------------------------------------------------ Keeping it honest */

/**
 * A linked account turns out to be one the owner was already tracking by
 * hand. The two become one: the linked account takes the hand-kept name, side
 * and history, and the hand-kept account goes, so nothing is counted twice.
 */
export async function absorb(c, linkedId, manualId) {
  const accounts = await fin.readAccounts(c.store);
  const linked = accounts.find((a) => a.id === linkedId);
  const manual = accounts.find((a) => a.id === manualId);
  if (!linked || !manual) return null;
  if (!linked.source || manual.source) throw new HttpError(400, 'Pick an account you added by hand to fold into the linked one.');
  const [fromBank, byHand] = await fin.readHistories(c.store, [linked.id, manual.id]);
  // On a day both have a figure, the bank's stands.
  await fin.writeHistory(c.store, linked.id, Object.assign({}, byHand, fromBank));
  await fin.dropHistory(c.store, manual.id);
  linked.name = manual.name;
  linked.kind = manual.kind;
  linked.type = manual.type;
  linked.closed = false;
  linked.updated_at = new Date(clock(c)).toISOString();
  await fin.writeAccounts(c.store, accounts.filter((a) => a.id !== manual.id));
  await recompute(c);
  return linked;
}

/** The owner deleted a linked account: remember it, so the next sync does not bring it back. */
export async function forget(c, account) {
  if (!account || !account.source) return;
  const link = await readLink(c.store);
  link.skip = (link.skip || []).filter((s) => s.key !== account.source.key).concat({ key: account.source.key, name: account.name });
  await setJSON(c.store, LINK, link);
  await recompute(c);
}

export async function restore(c, key) {
  const link = await readLink(c.store);
  const before = (link.skip || []).length;
  link.skip = (link.skip || []).filter((s) => s.key !== key);
  if (link.skip.length === before) return false;
  await setJSON(c.store, LINK, link);
  return true;
}

/* ----------------------------------------------------------- For Spending */

/** The linked accounts' spending, for the Spending tab to set beside any pasted statements. */
export async function spendingFeed(c, since) {
  const link = await readLink(c.store);
  const { list, bySource } = await classified(c, link);
  return linkedSpending(list, bySource, since);
}
