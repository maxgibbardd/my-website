/*
 * simplefin.js — linked bank accounts, through SimpleFIN Bridge.
 *
 * SimpleFIN is a read-only feed: the owner connects their banks on SimpleFIN's
 * site, gets a one-time setup token there and pastes it here. This server
 * trades the token for an access URL (once; it cannot be traded again), keeps
 * that URL encrypted, and from then on asks it for balances and transactions.
 * Bank logins never come near this site, and nothing here can move money.
 *
 * Written against version 2 of the protocol (March 2026) and checked against
 * the Bridge's own demo account: accounts carry `conn_id`, errors arrive as
 * objects in `errlist`, a date range is capped at 90 days, and a wrong or
 * revoked access URL answers 403.
 *
 * What a sync does:
 *   - every account the Bridge returns is matched to an account here by its
 *     connection and id, and created if it is new. It is never matched by
 *     name, so the same account cannot appear twice from the feed;
 *   - its balance is recorded for the day the bank reported it;
 *   - its posted transactions are stored by month, and money in and out per
 *     month is worked out from them (private/finance/lib/flow.js).
 * An account the owner deletes is remembered and not brought back.
 */

import { getJSON, setJSON } from './store.js';
import { seal, unseal } from './auth.js';
import { HttpError } from './http.js';
import * as fin from './finance.js';
import { classify, totalsByMonth } from '../../private/finance/lib/flow.js';

const LINK = 'fin:link';
const AUTO = 'fin:auto';
const LOCK = 'fin:link:lock';
const txKey = (month) => 'fin:tx:' + month;

const DAY_MS = 86400 * 1000;
const WINDOW_DAYS = 89; // the Bridge caps a request at 90
const OVERLAP_DAYS = 7; // re-read the last week each time; banks post late
const MIN_GAP_MS = 15 * 60 * 1000;
// The Bridge expects 24 requests a day or fewer and disables tokens that go far past it.
export const DAY_CAP = 20;

const clock = (c) => (c.now ? c.now() : Date.now());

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

function zoneOk(tz) {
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

const DEBT = /\b(credit|card|visa|mastercard|amex|american express|discover|loan|mortgage|heloc|line of credit|lending|financing)\b/i;
const LOAN = /\b(loan|mortgage|heloc|line of credit|lending|financing)\b/i;
const RETIRE = /\b(401|403|ira|roth|retirement|pension)\b/i;
const INVEST = /\b(brokerage|invest\w*|stocks?|securities|trading|fund)\b/i;
const EVERYDAY = /\b(checking|savings|money market|cash)\b/i;

/** A first guess at which side of the ledger an account is on. The owner can change it; it is only made once. */
export function guessKind(name, cents, hasHoldings) {
  if (cents < 0 || DEBT.test(name)) return { kind: 'liability', type: LOAN.test(name) ? 'loan' : 'card' };
  if (RETIRE.test(name)) return { kind: 'asset', type: 'retirement' };
  if (EVERYDAY.test(name)) return { kind: 'asset', type: 'cash' };
  if (hasHoldings || INVEST.test(name)) return { kind: 'asset', type: 'invested' };
  return { kind: 'asset', type: 'cash' };
}

function clip(text, n) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, n);
}

/* --------------------------------------------------------- Talking to it */

function allowed(url, env) {
  if (env.SIMPLEFIN_ALLOW_ORIGIN && url.origin === env.SIMPLEFIN_ALLOW_ORIGIN) return true;
  return url.protocol === 'https:' && (url.hostname === 'simplefin.org' || url.hostname.endsWith('.simplefin.org'));
}

/**
 * A setup token is a base64-encoded URL. It is only ever followed to
 * SimpleFIN's own servers over HTTPS, so a pasted string cannot point this
 * server at anything else.
 */
function claimUrl(token, env) {
  const text = String(token || '').replace(/\s+/g, '');
  let url = null;
  if (text && text.length <= 1024 && /^[A-Za-z0-9+/_=-]+$/.test(text)) {
    try {
      url = new URL(Buffer.from(text, 'base64').toString('utf8'));
    } catch (e) {
      url = null;
    }
  }
  if (!url || !allowed(url, env)) throw new HttpError(400, 'That is not a SimpleFIN setup token. Copy the whole token from SimpleFIN and paste it again.');
  return url;
}

function accessTarget(access, env) {
  let url;
  try {
    url = new URL(access);
  } catch (e) {
    return null;
  }
  if (!allowed(url, env) || !url.username) return null;
  const auth = 'Basic ' + Buffer.from(decodeURIComponent(url.username) + ':' + decodeURIComponent(url.password)).toString('base64');
  url.username = '';
  url.password = '';
  return { base: url.href.replace(/\/+$/, ''), auth: auth };
}

/** One request for accounts. Resolves to { ok, body } or { ok: false, problem }. */
async function getAccounts(c, access, params) {
  const target = accessTarget(access, c.env);
  if (!target) return { ok: false, problem: 'revoked' };
  const url = new URL(target.base + '/accounts');
  url.searchParams.set('version', '2');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await c.fetch(url, { headers: { authorization: target.auth, accept: 'application/json' } });
  } catch (e) {
    return { ok: false, problem: 'network' };
  }
  if (res.status === 403) return { ok: false, problem: 'revoked' };
  if (res.status === 402) return { ok: false, problem: 'payment' };
  if (!res.ok) return { ok: false, problem: 'network' };
  try {
    const body = await res.json();
    if (!body || !Array.isArray(body.accounts)) return { ok: false, problem: 'network' };
    return { ok: true, body: body };
  } catch (e) {
    return { ok: false, problem: 'network' };
  }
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
function settleSigns(account, cents) {
  const src = account.source;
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

/* ------------------------------------------------------------- Connecting */

async function readLink(store) {
  return (await getJSON(store, LINK)) || {};
}

export async function connect(c, input) {
  const link = await readLink(c.store);
  if (link.sealed) throw new HttpError(409, 'Accounts are already linked. Disconnect first to use a different token.');
  const claim = claimUrl(input && input.token, c.env);
  let res;
  try {
    res = await c.fetch(claim, { method: 'POST' });
  } catch (e) {
    throw new HttpError(502, 'SimpleFIN did not answer. Try again in a moment.');
  }
  if (res.status === 403) {
    throw new HttpError(400, 'SimpleFIN refused that token: it has been used already, or it is not valid. A token works once. If you did not use it yourself, disable it on SimpleFIN, then create a new one.');
  }
  const access = res.ok ? (await res.text()).trim() : '';
  if (!access || !accessTarget(access, c.env)) throw new HttpError(502, 'SimpleFIN did not hand back access. Create a new token and try again.');

  const now = clock(c);
  await setJSON(
    c.store,
    LINK,
    Object.assign({}, link, {
      sealed: seal(c.env.SESSION_SECRET, access),
      connected_at: new Date(now).toISOString(),
      tz: zoneOk(input && input.tz) ? input.tz : link.tz || 'America/New_York',
      through: null,
      last_try: 0,
      last_sync: null
    })
  );
  return sync(c, { force: true });
}

/** Forget the access URL. Accounts, balances and transactions already here stay. */
export async function disconnect(c) {
  const link = await readLink(c.store);
  if (!link.sealed) return false;
  delete link.sealed;
  link.last_sync = null;
  await setJSON(c.store, LINK, link);
  return true;
}

/* ---------------------------------------------------------------- Syncing */

function sourceKey(a) {
  return clip(a.conn_id || (a.org && a.org.id) || 'bridge', 120) + '|' + clip(a.id, 160);
}

function userErrors(body) {
  const out = [];
  for (const e of Array.isArray(body.errlist) ? body.errlist : []) {
    const code = clip(e && e.code, 40);
    // gen.api is addressed to the programmer (a capped date range, say), not to the owner.
    if (!e || code === 'gen.api') continue;
    out.push({ code: code, msg: clip(e.msg, 200) });
  }
  // The older format: plain strings.
  if (!Array.isArray(body.errlist)) for (const text of Array.isArray(body.errors) ? body.errors : []) out.push({ code: 'gen.', msg: clip(text, 200) });
  return out.slice(0, 12);
}

/**
 * Bring balances and transactions up to date.
 *   opts.force  asked for by the owner: skips the wait between automatic syncs
 *   opts.tz     the owner's time zone as their browser reports it
 * Returns { ran, ... }; never throws for a problem at the bank's end, which is
 * recorded in `last_sync` for the page to show.
 */
export async function sync(c, opts) {
  opts = opts || {};
  const now = clock(c);
  const link = await readLink(c.store);
  if (!link.sealed) throw new HttpError(409, 'No accounts are linked.');
  if (!opts.force && link.last_try && now - link.last_try < MIN_GAP_MS) return { ran: false, why: 'recent' };
  const access = unseal(c.env.SESSION_SECRET, link.sealed);
  if (!access) {
    // The secret the URL was encrypted with has changed. It cannot be recovered; a new token is needed.
    link.last_sync = { at: new Date(now).toISOString(), ok: false, problem: 'revoked', errors: [] };
    await setJSON(c.store, LINK, link);
    return { ran: true, ok: false, problem: 'revoked' };
  }
  if ((await c.store.incr('fin:link:calls:' + new Date(now).toISOString().slice(0, 10), 2 * 86400)) > DAY_CAP) {
    if (opts.force) throw new HttpError(429, 'That is enough syncing for one day; SimpleFIN allows about 24 requests. It will run again tomorrow.');
    return { ran: false, why: 'quota' };
  }
  if (!(await c.store.set(LOCK, '1', { nx: true, ex: 60 }))) return { ran: false, why: 'busy' };

  try {
    const tz = zoneOk(opts.tz) ? opts.tz : link.tz || 'America/New_York';
    const earliest = now - WINDOW_DAYS * DAY_MS;
    const start = link.through ? Math.max(earliest, link.through - OVERLAP_DAYS * DAY_MS) : earliest;
    const answer = await getAccounts(c, access, { 'start-date': Math.floor(start / 1000) });

    link.tz = tz;
    link.last_try = now;
    if (!answer.ok) {
      link.last_sync = { at: new Date(now).toISOString(), ok: false, problem: answer.problem, errors: [] };
      await setJSON(c.store, LINK, link);
      return { ran: true, ok: false, problem: answer.problem };
    }

    const body = answer.body;
    const today = localDate(now, tz);
    const connName = new Map((Array.isArray(body.connections) ? body.connections : []).map((x) => [x.conn_id, clip(x.org_name || x.name, 80)]));
    const skip = new Set((link.skip || []).map((s) => s.key));
    const accounts = await fin.readAccounts(c.store);
    const bySource = new Map(accounts.filter((a) => a.source).map((a) => [a.source.key, a]));
    const errors = userErrors(body);
    const created = [];
    const seen = [];
    const balances = []; // [account, date, value]
    const incoming = new Map(); // month -> { key: tx }
    let listChanged = false;

    for (const raw of body.accounts) {
      if (!raw || raw.id == null) continue;
      const key = sourceKey(raw);
      if (skip.has(key)) continue;
      const name = clip(raw.name, 60) || 'Account';
      if (raw.currency && raw.currency !== 'USD') {
        errors.push({ code: 'act.currency', msg: name + ' is not in US dollars and was left out.' });
        continue;
      }
      const cents = toCents(raw.balance);
      if (cents === null) {
        errors.push({ code: 'act.failed', msg: name + ' came back without a balance.' });
        continue;
      }
      const conn = connName.get(raw.conn_id) || clip(raw.org && raw.org.name, 80) || '';
      let account = bySource.get(key);
      if (!account) {
        if (accounts.length >= 40) {
          errors.push({ code: 'act.limit', msg: name + ' was left out: there are too many accounts here already.' });
          continue;
        }
        const stamp = new Date(now).toISOString();
        account = Object.assign({ id: fin.newAccountId(), name: name }, guessKind(name, cents, Array.isArray(raw.holdings) && raw.holdings.length > 0), {
          closed: false,
          created_at: stamp,
          updated_at: stamp,
          source: { provider: 'simplefin', key: key, conn: conn }
        });
        accounts.push(account);
        bySource.set(key, account);
        created.push(name);
        listChanged = true;
      } else if (conn && account.source.conn !== conn) {
        account.source.conn = conn;
        listChanged = true;
      }
      if (settleSigns(account, cents)) listChanged = true;
      seen.push(account.id);

      const reported = Number(raw['balance-date']) > 0 ? localDate(Number(raw['balance-date']) * 1000, tz) : today;
      balances.push([account, reported > today ? today : reported, account.kind === 'liability' ? Math.abs(cents) : cents]);

      for (const t of Array.isArray(raw.transactions) ? raw.transactions : []) {
        const amount = t ? toCents(t.amount) : null;
        if (amount === null || t.pending || !(Number(t.posted) > 0) || t.id == null) continue;
        const date = localDate(Number(t.posted) * 1000, tz);
        const month = date.slice(0, 7);
        if (!incoming.has(month)) incoming.set(month, {});
        incoming.get(month)[key + '|' + clip(t.id, 120)] = {
          s: key,
          d: date,
          n: amount,
          t: clip(t.description, 120),
          p: t.payee && t.payee !== t.description ? clip(t.payee, 80) : undefined
        };
      }
    }

    if (listChanged) await fin.writeAccounts(c.store, accounts);

    // Balances: one entry per account for the day the bank reported it.
    if (balances.length) {
      const histories = await fin.readHistories(c.store, balances.map(([a]) => a.id));
      await Promise.all(
        balances.map(function ([account, date, value], i) {
          if (histories[i][date] === value) return null;
          histories[i][date] = value;
          return fin.writeHistory(c.store, account.id, histories[i]);
        })
      );
    }

    // Transactions: merged into what is stored, keeping anything the owner has marked.
    const months = [...incoming.keys()].sort();
    if (months.length) {
      const stored = await c.store.mget(months.map(txKey));
      await Promise.all(
        months.map(function (month, i) {
          let doc = {};
          try {
            doc = stored[i] ? JSON.parse(stored[i]) : {};
          } catch (e) {
            doc = {};
          }
          for (const [k, t] of Object.entries(incoming.get(month))) doc[k] = Object.assign({}, t, doc[k] && doc[k].x ? { x: doc[k].x } : null);
          return setJSON(c.store, txKey(month), doc);
        })
      );
    }

    const from = localDate(start, tz);
    link.from = link.from && link.from < from ? link.from : from;
    link.through = now;
    link.months = [...new Set((link.months || []).concat(months))].sort();
    link.connections = (Array.isArray(body.connections) ? body.connections : []).map((x) => ({ id: clip(x.conn_id, 120), name: clip(x.org_name || x.name, 80) })).slice(0, 30);
    link.last_sync = { at: new Date(now).toISOString(), ok: true, accounts: seen.length, created: created, errors: errors.slice(0, 12) };
    await setJSON(c.store, LINK, link);
    await recompute(c);
    return { ran: true, ok: true, accounts: seen.length, created: created };
  } finally {
    await c.store.del(LOCK);
  }
}

/* ------------------------------------------------- Money in and out, auto */

async function allTransactions(c, link) {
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
    for (const [key, t] of Object.entries(doc)) out.push({ key: key, src: t.s, date: t.d, cents: t.n, text: t.t, payee: t.p || null, x: t.x || null });
  });
  return out;
}

async function classified(c, link) {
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

/* ------------------------------------------------------------ For the page */

/** What the page is told about the link. The access URL is never part of it. */
export async function summary(c) {
  const [link, auto] = await Promise.all([readLink(c.store), getJSON(c.store, AUTO)]);
  return {
    link: {
      connected: Boolean(link.sealed),
      connected_at: link.sealed ? link.connected_at : null,
      last_sync: link.sealed ? link.last_sync || null : null,
      connections: link.sealed ? link.connections || [] : [],
      skipped: link.skip || [],
      from: link.from || null
    },
    auto: auto || {}
  };
}

export async function exportData(c) {
  const link = await readLink(c.store);
  return { transactions: await allTransactions(c, link) };
}
