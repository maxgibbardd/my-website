/*
 * linked-spending.js — spending read off linked accounts, and how it sits
 * beside card statements pasted in by hand without counting anything twice.
 *
 * What counts from a linked account:
 *   - On a card: every purchase, fee and refund. Payments to the card do not
 *     count; what they paid for already did.
 *   - On a checking or savings account: money that left for good (rent, a debit
 *     card, a payment to a friend). Moving money to your own savings or
 *     investments does not count, and neither does paying a card.
 *   - A transaction left out by hand is left out here too, and one counted by
 *     hand counts.
 *
 * Amounts come out the way a card statement prints them: a purchase positive,
 * a refund negative.
 *
 * Pure functions, no storage, no DOM.
 */

import { isPayment } from './spending.js';

const TO_SELF = new Set(['TRANSFER_OUT_SAVINGS', 'TRANSFER_OUT_INVESTMENT_AND_RETIREMENT_FUNDS']);
const CARD_PAYMENT = 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT';
// A transfer to another account is usually your own; through one of these it is usually someone else's.
const TO_PEOPLE = /ZELLE|VENMO|CASH ?APP|PAYPAL|APPLE CASH/i;

function counts(t, account) {
  if (t.x === 'skip') return false;
  const arriving = t.cents > 0;
  if (account.type === 'card') {
    if (t.x === 'count') return true;
    if (t.status === 'transfer' || t.cents === 0) return false;
    if (t.group === CARD_PAYMENT) return false;
    return !(isPayment(t.text) || (arriving && /^TRANSFER_IN/.test(t.group || '')));
  }
  if (account.type !== 'cash' || arriving || t.cents === 0) return false;
  if (t.x === 'count') return true;
  if (t.status !== 'out') return false;
  if (t.group === CARD_PAYMENT || TO_SELF.has(t.group)) return false;
  if (t.group === 'TRANSFER_OUT_ACCOUNT_TRANSFER') return TO_PEOPLE.test(t.text + ' ' + (t.payee || ''));
  // With no category from the bank, the wording is all there is to go on.
  return t.group ? true : !isPayment(t.text);
}

/**
 * classified: what flow.js classify() returns. accounts: Map of source key ->
 * account. Returns { accounts: [{ id, name, mask, card, off, from, through }],
 * transactions: [{ k, c, d, n, t, g }] }, newest first.
 */
export function linkedSpending(classified, accounts, since) {
  const used = new Map();
  for (const a of accounts.values()) {
    if (a.type !== 'card' && a.type !== 'cash') continue;
    used.set(a.source.key, { id: a.id, name: a.name, mask: a.source.mask || null, card: a.type === 'card', bank: a.source.item || a.source.conn || a.id, off: Boolean(a.source.off), from: null, through: null });
  }
  // A bank's history starts on one day for all its accounts; a card with a quiet first month is not missing one.
  const starts = new Map();
  const out = [];
  for (const t of classified) {
    const a = used.get(t.src);
    if (!a) continue;
    if (!starts.has(a.bank) || t.date < starts.get(a.bank)) starts.set(a.bank, t.date);
    if (!counts(t, accounts.get(t.src))) continue;
    // Filed by the day it was made, the way a statement prints it.
    out.push({ k: t.key, c: a.id, d: t.made || t.date, n: -t.cents, t: t.text, g: t.group || undefined });
  }
  const list = [...used.values()].filter((a) => starts.has(a.bank));
  for (const a of list) {
    a.from = starts.get(a.bank);
    a.through = since || a.from;
    delete a.bank;
  }
  out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  return { accounts: list, transactions: out };
}

const DAY = 86400000;
const dayNumber = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
const SAME_WITHIN_DAYS = 4; // a statement prints the day of purchase, a feed may have the day it posted

/**
 * Put linked spending beside what was pasted.
 *
 * A pasted card and a linked one are the same card when their last four digits
 * agree; they then share one name and one line of history. On that card, a
 * linked charge with a pasted one of the same amount within four days is the
 * same charge, and the pasted one stands. A pasted card with no digits to go
 * by (a CSV given a name by hand) could be any of them, so it is matched on
 * amount and day alone.
 *
 *   pasted  { cards, imports, transactions: [{ key, card, date, cents, desc }] }
 *   linked  what linkedSpending() returns, or null
 * Returns { cards, transactions, spans }: `spans` is the stretch each card
 * is covered for, in the shape coverageOf() reads.
 */
export function mergeSpending(pasted, linked) {
  const cards = Object.assign({}, pasted.cards);
  const spans = pasted.imports.map((i) => ({ card: i.card, from: i.from, through: i.through }));
  if (!linked || !linked.accounts.length) return { cards: cards, transactions: pasted.transactions, spans: spans };

  const digits = (id) => (/-(\d{4})$/.exec(id) || [])[1] || null;
  const byDigits = new Map();
  const loose = [];
  for (const id of Object.keys(pasted.cards)) {
    if (digits(id)) byDigits.set(digits(id), id);
    else loose.push(id);
  }
  const home = new Map(); // linked account id -> card id here
  for (const a of linked.accounts) {
    const twin = a.card && a.mask ? byDigits.get(a.mask) : null;
    home.set(a.id, twin || a.id);
    if (!twin) cards[a.id] = { name: a.name + (a.mask ? ' ···' + a.mask : ''), linked: true };
    // A card no longer linked stopped on its last charge; it does not make every month since incomplete.
    if (!a.off) spans.push({ card: twin || a.id, from: a.from, through: a.through });
  }

  // card|cents -> the days of pasted charges not yet matched
  const waiting = new Map();
  for (const t of pasted.transactions) {
    const k = t.card + '|' + t.cents;
    if (!waiting.has(k)) waiting.set(k, []);
    waiting.get(k).push(dayNumber(t.date));
  }
  function alreadyPasted(card, t) {
    const day = dayNumber(t.d);
    for (const id of [card].concat(loose)) {
      const days = waiting.get(id + '|' + t.n);
      if (!days) continue;
      let best = -1;
      days.forEach(function (d, i) {
        if (Math.abs(d - day) <= SAME_WITHIN_DAYS && (best < 0 || Math.abs(d - day) < Math.abs(days[best] - day))) best = i;
      });
      if (best >= 0) {
        days.splice(best, 1);
        return true;
      }
    }
    return false;
  }

  const isCard = new Map(linked.accounts.map((a) => [a.id, a.card]));
  const extra = [];
  for (const t of linked.transactions) {
    if (!home.has(t.c)) continue;
    if (isCard.get(t.c) && alreadyPasted(home.get(t.c), t)) continue;
    // `sure`: already judged to be spending, so wording like "autopay" on a power bill does not rule it out.
    extra.push({ key: t.k, card: home.get(t.c), date: t.d, cents: t.n, desc: t.t, group: t.g || null, sure: true });
  }
  const all = pasted.transactions.concat(extra).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { cards: cards, transactions: all, spans: spans };
}
