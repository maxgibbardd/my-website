/*
 * spending.js — card statements pasted in by hand, kept so the Spending tab
 * can chart them.
 *
 * Stored, and nothing derived:
 *   spend:tx:YYYY-MM   that month's transactions, { key: { c, d, n, t } }
 *                        c card id, d date, n cents as the bank prints it
 *                        (a purchase positive, a payment or refund negative),
 *                        t description
 *   spend:meta         the cards, and one entry per import
 *   spend:imp:ID       the transaction keys an import added, so it can be undone
 *   spend:rules        a category chosen by hand for a merchant
 *   spend:subs         subscriptions removed, kept or marked by hand
 *
 * The categories, the monthly totals and the subscriptions are all worked out
 * in the browser from these (private/finance/lib/spending.js), and the text is
 * read by the same code on both sides (private/finance/lib/statement.js): the
 * browser shows what a paste will add, the server reads it again and saves.
 *
 * Kept apart from the bank link's transactions (fin:tx:*). The two would count
 * the same card twice if they shared a store.
 */

import crypto from 'node:crypto';
import { getJSON, setJSON } from './store.js';
import { HttpError } from './http.js';
import { readStatements, summarize } from '../../private/finance/lib/statement.js';
import { CATEGORY_NAME } from '../../private/finance/lib/spending.js';

const META = 'spend:meta';
const RULES = 'spend:rules';
const SUBS = 'spend:subs';
const txKey = (month) => 'spend:tx:' + month;
const impKey = (id) => 'spend:imp:' + id;

const MAX_TEXT = 1500000;
const MAX_ROWS = 5000;
const MAX_CARDS = 12;
const MAX_IMPORTS = 400;

const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

function emptyMeta() {
  return { cards: {}, imports: [], months: [] };
}

async function meta(store) {
  const m = (await getJSON(store, META)) || emptyMeta();
  m.cards = m.cards || {};
  m.imports = m.imports || [];
  m.months = m.months || [];
  return m;
}

function cardId(name) {
  return (
    String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'card'
  );
}

/** The card a statement goes on: chosen in the form, or read off the statement. */
function resolveCard(m, chosen, read) {
  if (chosen && chosen.id && m.cards[chosen.id]) return { id: chosen.id, name: m.cards[chosen.id].name };
  if (chosen && chosen.name) {
    const name = clip(chosen.name, 60);
    if (!name) throw new HttpError(400, 'Give the card a name.');
    return { id: cardId(name), name: name };
  }
  if (read) {
    const id = cardId(read.issuer + '-' + (read.last4 || read.name));
    return { id: id, name: (m.cards[id] && m.cards[id].name) || clip(read.name, 60) };
  }
  return null;
}

/* ------------------------------------------------------------------ Reads */

/** Everything the tab needs, in one answer. */
export async function snapshot(store) {
  const m = await meta(store);
  const [docs, rules, subs] = await Promise.all([m.months.length ? store.mget(m.months.map(txKey)) : [], getJSON(store, RULES), getJSON(store, SUBS)]);
  const transactions = [];
  docs.forEach(function (raw) {
    let doc = {};
    try {
      doc = raw ? JSON.parse(raw) : {};
    } catch (e) {
      doc = {};
    }
    for (const [k, t] of Object.entries(doc)) transactions.push({ k: k, c: t.c, d: t.d, n: t.n, t: t.t });
  });
  transactions.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  return {
    cards: m.cards,
    imports: m.imports.map(({ id, card, from, through, count, added, charges, credits, at }) => ({ id, card, from, through, count, added, charges, credits, at })),
    rules: rules || {},
    subs: subs || {},
    transactions: transactions
  };
}

/* ----------------------------------------------------------------- Import */

/**
 * Read pasted text and, unless `dry`, save what is new.
 *
 * A transaction already stored for the same card, day and amount is taken to
 * be the same one, whatever its description says. That is what lets the same
 * statement be pasted twice, or a month be pasted once from the PDF and again
 * from the bank's CSV download (which words its descriptions differently),
 * without counting anything twice.
 */
export async function importText(store, body) {
  const text = String((body && body.text) || '');
  if (!text.trim()) throw new HttpError(400, 'Paste a statement first.');
  if (text.length > MAX_TEXT) throw new HttpError(413, 'That is too much text for one import. Paste one or two statements at a time.');
  const dry = Boolean(body.dry);
  const today = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);

  const statements = readStatements(text, { today: today });
  if (!statements.length) {
    throw new HttpError(400, 'No transactions found. Copy the statement pages that list the transactions, or paste the CSV your bank lets you download.');
  }
  const rows = statements.reduce((n, s) => n + s.rows.length, 0);
  if (rows > MAX_ROWS) throw new HttpError(413, 'That is more transactions than one import takes. Paste fewer statements at a time.');

  const m = await meta(store);
  const chosen = body.card && typeof body.card === 'object' ? body.card : null;
  const resolved = statements.map((s) => resolveCard(m, chosen, s.card));
  if (resolved.some((c) => !c)) {
    if (dry) return { needsCard: true, cards: m.cards, statements: statements.map((s) => preview(s, null, 0, 0)) };
    throw new HttpError(400, 'Which card is this? The statement does not say.');
  }
  const newCards = new Set(resolved.filter((c) => !m.cards[c.id]).map((c) => c.id));
  if (Object.keys(m.cards).length + newCards.size > MAX_CARDS) throw new HttpError(400, 'That is a lot of cards. Remove one you no longer use first.');

  // Everything stored for the months this touches, so a repeat is recognised.
  const months = [...new Set(statements.flatMap((s) => s.rows.map((r) => r.date.slice(0, 7))))].sort();
  const raw = await store.mget(months.map(txKey));
  const docs = new Map(
    months.map(function (month, i) {
      try {
        return [month, raw[i] ? JSON.parse(raw[i]) : {}];
      } catch (e) {
        return [month, {}];
      }
    })
  );
  // card|date|cents -> how many of those are stored and not yet matched to an incoming line
  const have = new Map();
  for (const doc of docs.values()) {
    for (const t of Object.values(doc)) {
      const k = t.c + '|' + t.d + '|' + t.n;
      have.set(k, (have.get(k) || 0) + 1);
    }
  }

  const results = [];
  const writes = new Map(); // month -> doc
  const records = [];
  statements.forEach(function (s, i) {
    const card = resolved[i];
    const added = [];
    let already = 0;
    for (const r of s.rows) {
      const k = card.id + '|' + r.date + '|' + r.cents;
      if (have.get(k)) {
        have.set(k, have.get(k) - 1);
        already += 1;
        continue;
      }
      const key = card.id + '|' + r.key;
      const month = r.date.slice(0, 7);
      const doc = docs.get(month);
      if (doc[key]) {
        already += 1;
        continue;
      }
      doc[key] = { c: card.id, d: r.date, n: r.cents, t: clip(r.desc, 120) };
      writes.set(month, doc);
      added.push(key);
    }
    results.push(preview(s, card, added.length, already));
    if (added.length) {
      const sum = summarize(s);
      records.push({
        id: 'i_' + crypto.randomBytes(5).toString('hex'),
        card: card.id,
        from: s.from,
        through: s.through,
        count: s.rows.length,
        added: added.length,
        charges: sum.charges,
        credits: sum.credits,
        at: new Date().toISOString(),
        keys: added
      });
    }
  });

  if (dry) return { needsCard: false, statements: results };

  for (const c of resolved) if (!m.cards[c.id]) m.cards[c.id] = { name: c.name };
  await Promise.all([...writes.entries()].map(([month, doc]) => setJSON(store, txKey(month), doc)));
  await Promise.all(records.map((r) => setJSON(store, impKey(r.id), r.keys)));
  for (const r of records) {
    const entry = Object.assign({}, r);
    delete entry.keys;
    m.imports.push(entry);
  }
  m.imports.sort((a, b) => (a.through < b.through ? -1 : 1));
  if (m.imports.length > MAX_IMPORTS) m.imports = m.imports.slice(-MAX_IMPORTS);
  m.months = [...new Set(m.months.concat([...writes.keys()]))].sort();
  await setJSON(store, META, m);
  return { needsCard: false, statements: results };
}

/** What a statement will add, or added: shown back before and after saving. */
function preview(s, card, added, already) {
  const sum = summarize(s);
  return {
    card: card ? card : s.card ? { id: null, name: s.card.name } : null,
    from: s.from,
    through: s.through,
    csv: Boolean(s.csv),
    count: sum.count,
    charges: sum.charges,
    credits: sum.credits,
    printed: s.printed,
    added: added,
    already: already,
    sample: s.rows.slice(0, 400).map((r) => ({ d: r.date, n: r.cents, t: r.desc }))
  };
}

/** Take an import back out: the transactions it added go, the ones it only matched stay. */
export async function undoImport(store, id) {
  const m = await meta(store);
  const at = m.imports.findIndex((i) => i.id === id);
  if (at < 0) return false;
  const keys = (await getJSON(store, impKey(id))) || [];
  const byMonth = new Map();
  for (const k of keys) {
    const date = String(k).split('|')[1] || '';
    const month = date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(k);
  }
  const months = [...byMonth.keys()];
  const raw = await store.mget(months.map(txKey));
  await Promise.all(
    months.map(function (month, i) {
      let doc = {};
      try {
        doc = raw[i] ? JSON.parse(raw[i]) : {};
      } catch (e) {
        doc = {};
      }
      for (const k of byMonth.get(month)) delete doc[k];
      if (!Object.keys(doc).length) {
        m.months = m.months.filter((x) => x !== month);
        return store.del(txKey(month));
      }
      return setJSON(store, txKey(month), doc);
    })
  );
  const [gone] = m.imports.splice(at, 1);
  await store.del(impKey(id));
  // A card with nothing left on it goes too.
  if (!m.imports.some((i) => i.card === gone.card)) delete m.cards[gone.card];
  await setJSON(store, META, m);
  return true;
}

/* ---------------------------------------------------------------- Choices */

/** File a merchant under a category from now on; null puts it back to automatic. */
export async function setRule(store, merchant, category) {
  const key = clip(merchant, 60).toLowerCase();
  if (!/^[a-z0-9-]+$/.test(key)) throw new HttpError(400, 'That is not a merchant.');
  if (category !== null && !CATEGORY_NAME[category]) throw new HttpError(400, 'That is not a category this page knows.');
  const rules = (await getJSON(store, RULES)) || {};
  if (category === null) delete rules[key];
  else rules[key] = category;
  if (Object.keys(rules).length > 2000) throw new HttpError(400, 'That is a lot of merchants filed by hand.');
  await setJSON(store, RULES, rules);
  return { merchant: key, category: category };
}

const SUB_STATES = new Set(['hide', 'keep', 'track']);

/**
 * Remove, keep or mark a subscription; null undoes any of those.
 *   hide   off the list, until it charges again after `at` (its last charge when removed)
 *   keep   stays on the list even after three quiet months
 *   track  a merchant to treat as a subscription though it was not spotted as one
 */
export async function setSub(store, key, input) {
  key = clip(key, 60).toLowerCase();
  if (!/^[a-z0-9-]+$/.test(key)) throw new HttpError(400, 'That is not a subscription.');
  const state = input && input.state !== undefined ? input.state : undefined;
  if (state !== null && !SUB_STATES.has(state)) throw new HttpError(400, 'A subscription can be removed, kept or tracked.');
  let at = null;
  if (state === 'hide') {
    at = String((input && input.at) || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) throw new HttpError(400, 'Say when it was last charged.');
  }
  const subs = (await getJSON(store, SUBS)) || {};
  if (state === null) delete subs[key];
  else subs[key] = at ? { state: state, at: at } : { state: state };
  if (Object.keys(subs).length > 500) throw new HttpError(400, 'That is a lot of subscriptions.');
  await setJSON(store, SUBS, subs);
  return { key: key, pref: subs[key] || null };
}

/** For the export: everything, raw. */
export async function exportData(store) {
  const snap = await snapshot(store);
  return { spending: snap };
}
