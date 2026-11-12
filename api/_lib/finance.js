/*
 * finance.js — the personal ledger.
 *
 * Three things are stored, and nothing is derived on the server:
 *   accounts            each is something owned (asset) or something owed (liability)
 *   balances            what an account stood at on a given day, entered by hand
 *   money in and out    two totals per calendar month
 *
 * Net worth, the cash-flow chart and every other number on the page are worked
 * out in the browser from these, so there is one set of sums and it is the one
 * under test in private/finance/lib/compute.js.
 *
 * Money is whole cents everywhere. A balance is how much is in the account (or
 * owed on it) as a positive number; which side of the ledger it falls on comes
 * from the account's kind.
 */

import crypto from 'node:crypto';
import { getJSON, setJSON } from './store.js';
import { HttpError } from './http.js';

export const TYPES = {
  asset: ['cash', 'invested', 'retirement', 'property', 'other'],
  liability: ['card', 'loan', 'other']
};

const MAX_ACCOUNTS = 40;
const MAX_CENTS = 1e13;

const ACCOUNTS = 'fin:accounts';
const FLOW = 'fin:flow';
const hist = (id) => 'fin:hist:' + id;

/* ------------------------------------------------------------- Validation */

function cents(value, what, opts) {
  if (typeof value !== 'number' || !Number.isInteger(value) || Math.abs(value) > MAX_CENTS) {
    throw new HttpError(400, what + ' has to be an amount of money.');
  }
  if (opts && opts.positive && value < 0) throw new HttpError(400, what + ' cannot be negative.');
  return value;
}

function realDate(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** A calendar day, no earlier than 1990 and no later than tomorrow (the server runs on UTC, the owner does not). */
export function cleanDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m || !realDate(Number(m[1]), Number(m[2]), Number(m[3]))) throw new HttpError(400, 'That is not a date.');
  const limit = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);
  if (m[0] < '1990-01-01' || m[0] > limit) throw new HttpError(400, 'That date is out of range.');
  return m[0];
}

export function cleanMonth(value) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new HttpError(400, 'That is not a month.');
  const limit = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 7);
  if (m[0] < '1990-01' || m[0] > limit) throw new HttpError(400, 'That month is out of range.');
  return m[0];
}

function cleanAccount(input, base) {
  const out = Object.assign({}, base);
  if (input.name !== undefined || !base) {
    const name = String(input.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) throw new HttpError(400, 'Give the account a name.');
    out.name = name;
  }
  if (input.kind !== undefined || !base) {
    if (!TYPES[input.kind]) throw new HttpError(400, 'An account is either something you own or something you owe.');
    out.kind = input.kind;
  }
  if (input.type !== undefined || !base || !TYPES[out.kind].includes(out.type)) {
    const fallback = base && TYPES[out.kind].includes(base.type) ? base.type : TYPES[out.kind][0];
    const type = input.type === undefined ? fallback : input.type;
    if (!TYPES[out.kind].includes(type)) throw new HttpError(400, 'That is not a kind of account this page knows.');
    out.type = type;
  }
  if (input.closed !== undefined) out.closed = Boolean(input.closed);
  return out;
}

/* ------------------------------------------------------------------ Reads */

async function accounts(store) {
  return (await getJSON(store, ACCOUNTS)) || [];
}

/* The bank link (simplefin.js) keeps accounts and balances in the same places, through these. */

export const readAccounts = accounts;

export function writeAccounts(store, list) {
  return setJSON(store, ACCOUNTS, list);
}

/** Recorded balances for several accounts at once: an array of { 'YYYY-MM-DD': cents }, in the order asked. */
export async function readHistories(store, ids) {
  const raw = ids.length ? await store.mget(ids.map(hist)) : [];
  return raw.map(function (text) {
    try {
      return text ? JSON.parse(text) : {};
    } catch (e) {
      return {};
    }
  });
}

export function writeHistory(store, id, history) {
  return setJSON(store, hist(id), history);
}

export function dropHistory(store, id) {
  return store.del(hist(id));
}

export function newAccountId() {
  return 'a_' + crypto.randomBytes(6).toString('hex');
}

function pairs(history) {
  return Object.keys(history || {})
    .sort()
    .map((date) => [date, history[date]]);
}

/** Everything the page needs in one answer: accounts with their history, and the month totals. */
export async function snapshot(store) {
  const list = await accounts(store);
  const [raw, flow] = await Promise.all([list.length ? store.mget(list.map((a) => hist(a.id))) : [], getJSON(store, FLOW)]);
  return {
    accounts: list.map(function (a, i) {
      let history = {};
      try {
        history = raw[i] ? JSON.parse(raw[i]) : {};
      } catch (e) {
        history = {};
      }
      return Object.assign({}, a, { history: pairs(history) });
    }),
    flow: flow || {}
  };
}

/* --------------------------------------------------------------- Accounts */

export async function createAccount(store, input) {
  const list = await accounts(store);
  if (list.length >= MAX_ACCOUNTS) throw new HttpError(400, 'That is a lot of accounts. Delete one you no longer use first.');
  const now = new Date().toISOString();
  const account = cleanAccount(input || {}, null);
  account.id = newAccountId();
  account.closed = false;
  account.created_at = now;
  account.updated_at = now;

  // The opening balance is validated before anything is written, so a bad amount leaves no half-made account.
  const opening = input.balance === undefined || input.balance === null ? null : { date: cleanDate(input.date), value: cents(input.balance, 'The balance') };
  if (opening) await setJSON(store, hist(account.id), { [opening.date]: opening.value });
  list.push(account);
  await setJSON(store, ACCOUNTS, list);
  return account;
}

export async function patchAccount(store, id, input) {
  const list = await accounts(store);
  const at = list.findIndex((a) => a.id === id);
  if (at < 0) return null;
  list[at] = cleanAccount(input || {}, list[at]);
  list[at].updated_at = new Date().toISOString();
  await setJSON(store, ACCOUNTS, list);
  return list[at];
}

export async function deleteAccount(store, id) {
  const list = await accounts(store);
  const next = list.filter((a) => a.id !== id);
  if (next.length === list.length) return false;
  await setJSON(store, ACCOUNTS, next);
  await store.del(hist(id));
  return true;
}

/**
 * Record what several accounts stood at on one day. `balances` maps account id
 * to cents; null takes that day's entry away again.
 */
export async function setBalances(store, input) {
  const date = cleanDate(input && input.date);
  const entries = Object.entries((input && input.balances) || {});
  if (!entries.length) throw new HttpError(400, 'No balances were given.');
  const known = new Set((await accounts(store)).map((a) => a.id));
  for (const [id, value] of entries) {
    if (!known.has(id)) throw new HttpError(400, 'One of those accounts does not exist.');
    if (value !== null) cents(value, 'A balance');
  }
  const raw = await store.mget(entries.map(([id]) => hist(id)));
  await Promise.all(
    entries.map(function ([id, value], i) {
      let history = {};
      try {
        history = raw[i] ? JSON.parse(raw[i]) : {};
      } catch (e) {
        history = {};
      }
      if (value === null) delete history[date];
      else history[date] = value;
      return setJSON(store, hist(id), history);
    })
  );
  return { date: date, updated: entries.length };
}

/* ------------------------------------------------------- Money in and out */

export async function setFlowMonth(store, month, input) {
  month = cleanMonth(month);
  const entry = {
    in: cents(input && input.in, 'Money in', { positive: true }),
    out: cents(input && input.out, 'Money out', { positive: true })
  };
  const flow = (await getJSON(store, FLOW)) || {};
  flow[month] = entry;
  await setJSON(store, FLOW, flow);
  return { month: month, entry: entry };
}

export async function deleteFlowMonth(store, month) {
  month = cleanMonth(month);
  const flow = (await getJSON(store, FLOW)) || {};
  if (!flow[month]) return false;
  delete flow[month];
  await setJSON(store, FLOW, flow);
  return true;
}
