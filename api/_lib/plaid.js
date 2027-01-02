/*
 * plaid.js — bank, card and brokerage accounts, through Plaid.
 *
 * How a bank gets connected:
 *   1. startLink() asks Plaid for a page to send the owner to. It is Plaid's
 *      own page on Plaid's own domain (Hosted Link), so the bank sign-in never
 *      touches this site and the private pages load no outside script.
 *   2. Plaid sends the owner back to Finances. finishLink() asks Plaid how it
 *      went and trades the one-time result for an access token.
 *   3. The token is encrypted with SESSION_SECRET before it is stored and is
 *      never sent to the browser.
 *
 * Only Transactions (and Investments, for a brokerage) is asked for, which is
 * read-only: nothing here can move money, and account numbers are never
 * requested.
 *
 * What a sync does, per bank:
 *   - reads every account's balance and files it under today;
 *   - asks for what has changed since last time (/transactions/sync keeps a
 *     cursor), adding, correcting and taking away transactions to match;
 *   - leaves the rest to linked.js.
 * One bank failing never stops the others.
 */

import { getJSON, setJSON } from './store.js';
import { seal, unseal } from './auth.js';
import { HttpError } from './http.js';
import * as fin from './finance.js';
import { LINK, LOCK, MIN_GAP_MS, txKey, clock, clip, toCents, zoneOk, localDate, readLink, recompute } from './linked.js';

const DOC = 'fin:plaid';
const PENDING = 'fin:plaid:pending';
const FINISHING = 'fin:plaid:finishing';

const HISTORY_DAYS = 730; // the most Plaid will fetch, and it can only be asked for when a bank is first linked
const PENDING_S = 4 * 3600;
const MAX_PAGES = 60;
const MAX_ACCOUNTS = 40;
const DONE = 'HISTORICAL_UPDATE_COMPLETE';

const HOSTS = { production: 'https://production.plaid.com', sandbox: 'https://sandbox.plaid.com' };

const RETIREMENT = /^(401|403|457|ira|roth|sep|simple|keogh|pension|retirement|profit sharing|thrift|tsp|sarsep)/i;

// What Plaid says when only the owner signing in again will help, and when the connection is gone for good.
const NEEDS_LOGIN = new Set(['ITEM_LOGIN_REQUIRED', 'PENDING_EXPIRATION', 'PENDING_DISCONNECT', 'ACCESS_NOT_GRANTED', 'INSUFFICIENT_CREDENTIALS', 'INVALID_CREDENTIALS', 'INVALID_MFA', 'USER_SETUP_REQUIRED', 'ITEM_LOCKED']);
const GONE = new Set(['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN', 'USER_PERMISSION_REVOKED']);

export function plaidConfigured(env) {
  return Boolean(env.PLAID_CLIENT_ID && env.PLAID_SECRET);
}

function need(c) {
  if (!plaidConfigured(c.env)) throw new HttpError(409, 'Plaid is not set up on the server yet. Add PLAID_CLIENT_ID and PLAID_SECRET.');
}

const isSandbox = (env) => env.PLAID_ENV === 'sandbox';

/* --------------------------------------------------------- Talking to it */

class PlaidError extends Error {
  constructor(code, message) {
    super('plaid: ' + code);
    this.code = code;
    this.shown = message;
  }
}

async function call(c, path, body) {
  const base = c.env.PLAID_API_BASE || HOSTS[isSandbox(c.env) ? 'sandbox' : 'production'];
  let res;
  let out = null;
  try {
    res = await c.fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'PLAID-CLIENT-ID': c.env.PLAID_CLIENT_ID, 'PLAID-SECRET': c.env.PLAID_SECRET },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000)
    });
    out = await res.json();
  } catch (e) {
    throw new PlaidError('NETWORK', null);
  }
  if (!res.ok) throw new PlaidError(clip(out && out.error_code, 80) || 'HTTP_' + res.status, clip(out && out.display_message, 200) || null);
  return out;
}

/** An error while the owner is waiting, in words they can act on. */
function spoken(err) {
  if (!(err instanceof PlaidError)) return err;
  if (err.code === 'NETWORK') return new HttpError(502, 'Plaid did not answer. Try again in a moment.');
  if (err.code === 'INVALID_API_KEYS') return new HttpError(502, 'Plaid did not accept this site’s keys. Check PLAID_CLIENT_ID, PLAID_SECRET and PLAID_ENV; each environment has its own secret.');
  return new HttpError(502, err.shown || 'Plaid could not do that (' + err.code + ').');
}

/* ------------------------------------------------------------- What's kept */

async function readDoc(store) {
  const doc = (await getJSON(store, DOC)) || {};
  doc.items = doc.items || [];
  return doc;
}

const writeDoc = (store, doc) => setJSON(store, DOC, doc);

async function withLock(c, fn) {
  if (!(await c.store.set(LOCK, '1', { nx: true, ex: 90 }))) return { ran: false, why: 'busy' };
  try {
    return await fn();
  } finally {
    await c.store.del(LOCK);
  }
}

/* ------------------------------------------------------------- Connecting */

/** Only ever send the owner on to Plaid itself. */
function plaidPage(c, url) {
  try {
    const u = new URL(url);
    if (c.env.PLAID_API_BASE || (u.protocol === 'https:' && (u.hostname === 'plaid.com' || u.hostname.endsWith('.plaid.com')))) return u.href;
  } catch (e) {
    /* falls through */
  }
  throw new HttpError(502, 'Plaid did not hand back a page to sign in on. Try again in a moment.');
}

/**
 * Begin connecting a bank, or signing in again to one already here.
 *   input.kind  'bank' (checking, savings, cards, loans) or 'invest'
 *   input.item  the id of a bank to sign in to again
 * Resolves to { url }, the page to send the owner to.
 */
export async function startLink(c, input, origin) {
  need(c);
  const doc = await readDoc(c.store);
  const body = {
    client_name: 'maxgibbard.com',
    language: 'en',
    country_codes: ['US'],
    user: { client_user_id: 'owner' },
    hosted_link: { completion_redirect_uri: origin + '/private/finance/', url_lifetime_seconds: 1800 }
  };
  const again = input && input.item ? doc.items.find((i) => i.id === input.item) : null;
  const kind = input && input.kind === 'invest' ? 'invest' : 'bank';
  if (input && input.item) {
    if (!again) throw new HttpError(404, 'That bank is not linked.');
    const token = unseal(c.env.SESSION_SECRET, again.sealed);
    if (!token) throw new HttpError(409, 'This site can no longer read its access to ' + again.name + '. Remove it, then connect it again.');
    body.access_token = token;
  } else if (kind === 'invest') {
    body.products = ['investments'];
  } else {
    body.products = ['transactions'];
    body.transactions = { days_requested: HISTORY_DAYS };
  }

  let out;
  try {
    out = await call(c, '/link/token/create', body);
  } catch (err) {
    throw spoken(err);
  }
  const url = plaidPage(c, out.hosted_link_url);
  await c.store.set(PENDING, JSON.stringify({ sealed: seal(c.env.SESSION_SECRET, out.link_token), kind: kind, item: again ? again.id : null, at: clock(c) }), { ex: PENDING_S });
  return { url: url };
}

const sameAccount = (a, b) => Boolean(a.mask) && a.mask === b.mask && (a.type || '') === (b.type || '') && (a.subtype || '') === (b.subtype || '');

/**
 * The owner is back from Plaid. Resolves to
 *   { done: false, waiting }               nothing to finish, or not finished yet
 *   { done: true, cancelled: true }        they left without connecting
 *   { done: true, added: [names], already: [names], again: name, sync }
 */
export async function finishLink(c, opts) {
  need(c);
  const pending = await getJSON(c.store, PENDING);
  if (!pending) return { done: false, waiting: false };
  const linkToken = unseal(c.env.SESSION_SECRET, pending.sealed);
  if (!linkToken) {
    await c.store.del(PENDING);
    return { done: false, waiting: false };
  }
  // A result can be traded in once, so two open tabs must not both try.
  if (!(await c.store.set(FINISHING, '1', { nx: true, ex: 45 }))) return { done: false, waiting: true };
  const added = [];
  const already = [];
  let again = null;
  try {
    let out;
    try {
      out = await call(c, '/link/token/get', { link_token: linkToken });
    } catch (err) {
      if (err instanceof PlaidError && err.code !== 'NETWORK') await c.store.del(PENDING);
      throw spoken(err);
    }
    const sessions = Array.isArray(out.link_sessions) ? out.link_sessions : [];
    const finished = sessions.filter((s) => s && s.finished_at);
    const results = sessions.flatMap((s) => (s && s.results && Array.isArray(s.results.item_add_results) ? s.results.item_add_results : []));

    if (pending.item) {
      const good = finished.find((s) => !s.exit && !s.on_exit);
      if (!good) {
        if (!finished.length) return { done: false, waiting: true };
        await c.store.del(PENDING);
        return { done: true, cancelled: true };
      }
      const doc = await readDoc(c.store);
      const item = doc.items.find((i) => i.id === pending.item);
      if (item) {
        item.problem = null;
        again = item.name;
        await writeDoc(c.store, doc);
      }
      await c.store.del(PENDING);
    } else {
      if (!results.length) {
        if (!finished.length) return { done: false, waiting: true };
        await c.store.del(PENDING);
        return { done: true, cancelled: true };
      }
      // Each token is saved the moment it is in hand: a lost one cannot be fetched again.
      for (const r of results) {
        const name = clip(r.institution && r.institution.name, 80) || 'Bank';
        let got;
        try {
          got = await call(c, '/item/public_token/exchange', { public_token: r.public_token });
        } catch (err) {
          throw spoken(err);
        }
        const doc = await readDoc(c.store);
        if (doc.items.some((i) => i.id === got.item_id)) continue;
        const ins = clip(r.institution && r.institution.institution_id, 60);
        const masks = (Array.isArray(r.accounts) ? r.accounts : []).map((a) => ({ mask: clip(a.mask, 8), type: clip(a.type, 30), subtype: clip(a.subtype, 40) }));
        // The same bank a second time would count every balance twice.
        const twin = doc.items.find((i) => i.ins && i.ins === ins && (i.masks || []).some((m) => masks.some((n) => sameAccount(m, n))));
        if (twin) {
          already.push(twin.name);
          await call(c, '/item/remove', { access_token: got.access_token }).catch(() => {});
          continue;
        }
        doc.items.push({
          id: got.item_id,
          sealed: seal(c.env.SESSION_SECRET, got.access_token),
          name: name,
          ins: ins,
          kind: pending.kind,
          masks: masks,
          cursor: null,
          status: null,
          problem: null,
          from: null,
          added_at: new Date(clock(c)).toISOString(),
          last_ok: null
        });
        await writeDoc(c.store, doc);
        added.push(name);
      }
      await c.store.del(PENDING);
    }
  } finally {
    await c.store.del(FINISHING);
  }
  const result = added.length || again ? await sync(c, { force: true, tz: opts && opts.tz }) : null;
  return { done: true, added: added, already: already, again: again, sync: result };
}

/**
 * Cut a bank off: Plaid is told to end its access, and the token is forgotten.
 * Its accounts and everything recorded stay, kept by hand from here on.
 */
export async function removeItem(c, id) {
  need(c);
  const doc = await readDoc(c.store);
  const item = doc.items.find((i) => i.id === id);
  if (!item) return false;
  const token = unseal(c.env.SESSION_SECRET, item.sealed);
  if (token) {
    try {
      await call(c, '/item/remove', { access_token: token });
    } catch (err) {
      // Already gone at Plaid's end is what was wanted. Anything else and the token is kept, so this can be tried again.
      if (!(err instanceof PlaidError) || !GONE.has(err.code)) throw spoken(err);
    }
  }
  doc.items = doc.items.filter((i) => i.id !== id);
  await writeDoc(c.store, doc);
  const accounts = await fin.readAccounts(c.store);
  let touched = false;
  for (const a of accounts) {
    if (a.source && a.source.provider === 'plaid' && a.source.item === id) {
      a.source.off = true;
      touched = true;
    }
  }
  if (touched) await fin.writeAccounts(c.store, accounts);
  return true;
}

/* ---------------------------------------------------------------- Syncing */

/** Which side of the ledger an account is on. Plaid says what it is, so this is not a guess. */
export function kindOf(a) {
  const type = String(a.type || '');
  const sub = String(a.subtype || '');
  if (type === 'credit') return { kind: 'liability', type: 'card' };
  if (type === 'loan') return { kind: 'liability', type: 'loan' };
  if (type === 'depository') return { kind: 'asset', type: 'cash' };
  if (type === 'investment' || type === 'brokerage') return { kind: 'asset', type: RETIREMENT.test(sub) ? 'retirement' : 'invested' };
  return { kind: 'asset', type: 'other' };
}

const keyOf = (item, accountId) => 'plaid|' + clip(item.id, 80) + '|' + clip(accountId, 80);

/** Everything that changed since the cursor. Nothing is saved until all of it has arrived, as Plaid asks. */
async function changes(c, token, from) {
  for (let attempt = 0; ; attempt++) {
    const out = { added: [], modified: [], removed: [], cursor: from, status: null };
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const body = { access_token: token, count: 500 };
        if (out.cursor) body.cursor = out.cursor;
        const r = await call(c, '/transactions/sync', body);
        out.added.push(...(r.added || []));
        out.modified.push(...(r.modified || []));
        out.removed.push(...(r.removed || []));
        out.cursor = r.next_cursor || out.cursor;
        out.status = r.transactions_update_status || out.status;
        if (!r.has_more) break;
      }
      return out;
    } catch (err) {
      if (err instanceof PlaidError && err.code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' && attempt < 3) continue;
      throw err;
    }
  }
}

/** A transaction the way linked.js keeps it. Plaid counts money leaving as positive; the books count it as negative. */
function record(item, t) {
  const cents = t && !t.pending && t.transaction_id && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date)) ? toCents(t.amount) : null;
  if (cents === null) return null;
  const s = keyOf(item, t.account_id);
  const made = t.authorized_date && t.authorized_date !== t.date ? String(t.authorized_date).slice(0, 10) : undefined;
  return {
    key: s + '|' + clip(t.transaction_id, 120),
    month: t.date.slice(0, 7),
    row: {
      s: s,
      d: t.date,
      n: cents === 0 ? 0 : -cents,
      t: clip(t.original_description || t.name || t.merchant_name, 120),
      p: t.merchant_name && t.merchant_name !== t.name ? clip(t.merchant_name, 80) : undefined,
      a: made,
      g: clip(t.personal_finance_category && t.personal_finance_category.detailed, 80) || undefined
    }
  };
}

/** One bank. Changes `accounts`, `docs` and `item` in place; the caller saves them. */
async function syncItem(c, item, w) {
  const token = unseal(c.env.SESSION_SECRET, item.sealed);
  if (!token) throw new PlaidError('UNREADABLE', null);

  const got = await call(c, '/accounts/get', { access_token: token });
  const list = Array.isArray(got.accounts) ? got.accounts : [];
  const diff = item.kind === 'invest' ? null : await changes(c, token, item.cursor);

  item.masks = list.map((a) => ({ mask: clip(a.mask, 8), type: clip(a.type, 30), subtype: clip(a.subtype, 40) }));
  for (const a of list) {
    const key = keyOf(item, a.account_id);
    if (w.skip.has(key)) continue;
    const name = clip(a.name || a.official_name, 60) || 'Account';
    const bal = a.balances || {};
    if (bal.iso_currency_code && bal.iso_currency_code !== 'USD') {
      w.errors.push({ code: 'act.currency', msg: name + ' is not in US dollars and was left out.' });
      continue;
    }
    const cents = bal.current === null || bal.current === undefined ? toCents(bal.available) : toCents(bal.current);
    let account = w.accounts.find((x) => x.source && x.source.key === key);
    const source = { provider: 'plaid', key: key, item: item.id, ins: item.ins, conn: item.name, mask: clip(a.mask, 8) || undefined };
    if (!account) {
      // A bank that was cut off and has come back: the same account under a new id. It picks up where it was.
      const side = kindOf(a);
      const before = w.accounts.find((x) => x.source && x.source.off && x.source.ins && x.source.ins === item.ins && x.source.mask && x.source.mask === source.mask && x.kind === side.kind);
      if (before) {
        source.was = (before.source.was || []).concat(before.source.key);
        before.source = source;
        before.closed = false;
        account = before;
      } else {
        if (w.accounts.length >= MAX_ACCOUNTS) {
          w.errors.push({ code: 'act.limit', msg: name + ' was left out: there are too many accounts here already.' });
          continue;
        }
        const stamp = new Date(clock(c)).toISOString();
        account = Object.assign({ id: fin.newAccountId(), name: name }, side, { closed: false, created_at: stamp, updated_at: stamp, source: source });
        w.accounts.push(account);
        w.created.push(name);
      }
    }
    w.seen += 1;
    if (cents === null) w.errors.push({ code: 'act.failed', msg: name + ' came back without a balance.' });
    else w.balances.push([account, cents]);
  }

  if (diff) {
    const gone = new Set(diff.removed.map((r) => r.transaction_id).concat(diff.modified.map((t) => t.transaction_id)));
    const prefix = 'plaid|' + clip(item.id, 80) + '|';
    const kept = new Map(); // what was marked by hand outlives a correction from the bank
    if (gone.size) {
      w.edit(function (key, row) {
        const id = key.slice(key.lastIndexOf('|') + 1);
        if (!key.startsWith(prefix) || !gone.has(id)) return true;
        if (row.x) kept.set(id, row.x);
        return false;
      });
    }
    for (const t of diff.added.concat(diff.modified)) {
      const r = record(item, t);
      if (!r) continue;
      const id = r.key.slice(r.key.lastIndexOf('|') + 1);
      const doc = w.doc(r.month);
      const x = kept.get(id) || (doc[r.key] && doc[r.key].x);
      doc[r.key] = x ? Object.assign({}, r.row, { x: x }) : r.row;
      w.dirty.add(r.month);
      if (!item.from || r.row.d < item.from) item.from = r.row.d;
    }
    item.cursor = diff.cursor;
    item.status = diff.status || item.status;

    // The history of an account that came back: what the bank has sent again replaces it, anything older is kept.
    if (item.status === DONE) {
      for (const a of w.accounts) {
        if (!a.source || a.source.item !== item.id || !a.source.was) continue;
        const old = new Set(a.source.was);
        let first = null;
        w.edit(function (key, row) {
          if (row.s === a.source.key && (!first || row.d < first)) first = row.d;
          return true;
        });
        w.edit(function (key, row) {
          if (!old.has(row.s)) return true;
          if (first && row.d >= first) return false;
          row.s = a.source.key;
          return 'changed';
        });
        delete a.source.was;
      }
    }
  }
  item.problem = null;
  item.last_ok = new Date(clock(c)).toISOString();
}

/**
 * Bring every linked bank up to date.
 *   opts.force  asked for by the owner: skips the wait between automatic syncs
 *   opts.tz     the owner's time zone
 * Never throws for a problem at a bank's end; it is recorded for the page to show.
 */
export async function sync(c, opts) {
  opts = opts || {};
  need(c);
  const first = await readDoc(c.store);
  if (!first.items.length) throw new HttpError(409, 'No accounts are linked.');
  const now = clock(c);
  if (!opts.force && first.last_try && now - first.last_try < MIN_GAP_MS) return { ran: false, why: 'recent' };

  return withLock(c, async function () {
    const doc = await readDoc(c.store);
    const link = await readLink(c.store);
    link.tz = zoneOk(opts.tz) ? opts.tz : link.tz || 'America/New_York';
    const today = localDate(now, link.tz);

    const months = (link.months || []).slice();
    const raw = months.length ? await c.store.mget(months.map(txKey)) : [];
    const docs = new Map();
    months.forEach(function (m, i) {
      try {
        docs.set(m, raw[i] ? JSON.parse(raw[i]) : {});
      } catch (e) {
        docs.set(m, {});
      }
    });
    const w = {
      accounts: await fin.readAccounts(c.store),
      skip: new Set((link.skip || []).map((s) => s.key)),
      created: [],
      errors: [],
      balances: [],
      seen: 0,
      dirty: new Set(),
      doc(month) {
        if (!docs.has(month)) docs.set(month, {});
        return docs.get(month);
      },
      /** Walk every stored transaction. Return false to drop it, 'changed' after altering it, anything else to leave it. */
      edit(fn) {
        for (const [month, d] of docs) {
          for (const [key, row] of Object.entries(d)) {
            const verdict = fn(key, row);
            if (verdict === false) delete d[key];
            if (verdict === false || verdict === 'changed') w.dirty.add(month);
          }
        }
      }
    };

    let trouble = null;
    for (const item of doc.items) {
      try {
        await syncItem(c, item, w);
      } catch (err) {
        if (!(err instanceof PlaidError)) throw err;
        item.problem = NEEDS_LOGIN.has(err.code) ? 'login' : GONE.has(err.code) || err.code === 'UNREADABLE' ? 'gone' : 'down';
        if (!trouble || item.problem !== 'down') trouble = { problem: item.problem, bank: item.name };
        console.error('plaid sync:', err.code);
      }
    }

    await fin.writeAccounts(c.store, w.accounts);
    if (w.balances.length) {
      const histories = await fin.readHistories(c.store, w.balances.map(([a]) => a.id));
      await Promise.all(
        w.balances.map(function ([account, value], i) {
          if (histories[i][today] === value) return null;
          histories[i][today] = value;
          return fin.writeHistory(c.store, account.id, histories[i]);
        })
      );
    }
    await Promise.all([...w.dirty].map((m) => setJSON(c.store, txKey(m), docs.get(m))));

    link.months = [...new Set(months.concat([...w.dirty]))].sort();
    for (const item of doc.items) if (item.from && (!link.from || item.from < link.from)) link.from = item.from;
    await setJSON(c.store, LINK, link);

    // The cursor is saved last: if anything above failed, the same changes are simply asked for again.
    doc.last_try = now;
    doc.last_sync = Object.assign({ at: new Date(now).toISOString(), ok: !trouble, accounts: w.seen, created: w.created, errors: w.errors.slice(0, 12) }, trouble);
    // A bank linked or removed while this ran is left as it now stands.
    const latest = await readDoc(c.store);
    const done = new Map(doc.items.map((i) => [i.id, i]));
    doc.items = latest.items.map((i) => done.get(i.id) || i);
    await writeDoc(c.store, doc);
    await recompute(c);
    return Object.assign({ ran: true, ok: !trouble, accounts: w.seen, created: w.created, filling: filling(doc) }, trouble);
  });
}

/** Is any bank still sending its history? The first hour or so after linking, it can be. */
const filling = (doc) => doc.items.some((i) => i.kind !== 'invest' && !i.problem && i.status !== DONE);

/* ------------------------------------------------------------ For the page */

/** What the page is told. Tokens and cursors are never part of it. */
export async function summary(c) {
  const [doc, pending] = await Promise.all([readDoc(c.store), c.store.get(PENDING)]);
  return {
    configured: plaidConfigured(c.env),
    sandbox: isSandbox(c.env),
    pending: Boolean(pending),
    filling: filling(doc),
    last_sync: doc.items.length ? doc.last_sync || null : null,
    items: doc.items.map((i) => ({ id: i.id, name: i.name, kind: i.kind, problem: i.problem, last_ok: i.last_ok, from: i.from, filling: i.kind !== 'invest' && !i.problem && i.status !== DONE, accounts: (i.masks || []).length }))
  };
}

export async function hasItems(c) {
  return (await readDoc(c.store)).items.length > 0;
}
