/*
 * statement.js — reading a credit card statement that was copied out of a PDF
 * and pasted into a text box.
 *
 * Copying out of a PDF does not keep a table a table. Depending on the viewer,
 * one transaction arrives as one line,
 *
 *     10/20 SQ *WECKERLYS Philadelphia PA 14.90
 *     Jun 12 Jun 13 Bistro Monk Praha 1 CZE $18.95
 *
 * or as each cell on a line of its own,
 *
 *     Jun 12
 *     Jun 13
 *     Bistro Monk Praha 1 CZE
 *     $18.95
 *
 * So the text is not read line by line. It is cut into tokens (dates, a
 * description, an amount) and read as a stream: a transaction starts at a
 * date and ends at the first amount after its description. Everything between
 * one finished transaction and the next date is ignored, which is what throws
 * away the page furniture, the foreign-currency amount printed under a
 * purchase made abroad, and the totals.
 *
 * Written against Chase and Capital One statements. Anything else that puts a
 * date before each line and an amount after it will mostly work too.
 *
 * Amounts come out the way the bank prints them: a purchase is positive, a
 * payment or a refund is negative. Pure functions, no storage.
 */

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MON = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';

// A date at the start of a cell: "10/20" or "Jun 12". Not "10/20/26", not "Jun 13, 2026".
const NUM_DATE = /^(\d{1,2})\/(\d{1,2})(?=\s|$)/;
const WORD_DATE = new RegExp('^' + MON + '\\s+(\\d{1,2})(?=\\s|$)', 'i');
// An amount at the end of a cell: "14.90", "-1,143.00", "$13.11", "- $2,612.89", "+ $26.00".
const AMOUNT = /(?:^|\s)([-+]?)\s?\$?\s?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/;
// Printed under a purchase in another currency; such a line is never the amount charged.
const EXCHANGE = /exchg rate|exchange rate/i;
// Capital One prints the foreign amount with its code under it: "$135.00" then "EUR".
const CURRENCY_CODE = /^(EUR|CZK|PLN|CAD|GBP|JPY|CHF|SEK|NOK|DKK|HUF|MXN|AUD|NZD|HKD|SGD|INR|KRW|CNY|BRL|ZAR|ILS|TRY|THB|MYR|AED|RON|BGN|ISK|COP|PEN|CLP|PHP|IDR|VND|TWD)$/;
// Chase prints it as a dated line of its own: "10/25 CANADIAN DOLLAR".
const CURRENCY_NAME = /^((CANADIAN|AUSTRALIAN|NEW ZEALAND|HONG KONG|SINGAPORE|TAIWAN|MEXICAN|CHILEAN|COLOMBIAN|PHILIPPINE|JAPANESE|CHINESE|SOUTH AFRICAN|SWISS|SWEDISH|NORWEGIAN|DANISH|CZECH|POLISH|HUNGARIAN|ICELANDIC|ISRAELI|TURKISH|INDIAN|KOREAN|THAI|BRAZILIAN|UAE|ROMANIAN|BULGARIAN|BRITISH)\s+)?(DOLLAR|EURO|POUND(?: STERLING)?|ZLOTY|KORUNA|KRONA|KRONE|KRONUR|FRANC|YEN|YUAN|PESO|FORINT|REAL|RAND|RUPEE|WON|LIRA|SHEKEL|BAHT|RINGGIT|DIRHAM|LEU|LEV|SOL|DONG)S?$/i;
const MAX_FOREIGN_CELLS = 8;

// An airline line can carry a few cells of itinerary ("PHL", "SEA", "2 B") before its amount.
const MAX_DESC_CELLS = 6;
const MAX_CENTS = 1e9; // ten million dollars on one line is a misread, not a purchase

/* ------------------------------------------------------------------ Cells */

/** One token: { kind: 'date' | 'amount' | 'text', ... }. */
function tokens(text) {
  const out = [];
  const lines = String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/ /g, ' ')
    .split('\n');
  for (const line of lines) {
    // A layout-preserving copy keeps columns apart with runs of spaces; treat each run as a cell break.
    for (let cell of line.split(/\s{3,}|\t+/)) {
      cell = cell.replace(/\s+/g, ' ').trim();
      if (!cell) continue;
      const lead = [];
      // Up to two leading dates: transaction date, then posting date.
      for (let i = 0; i < 2; i++) {
        const d = readDate(cell);
        if (!d) break;
        lead.push(d.token);
        cell = cell.slice(d.length).trim();
      }
      let tail = null;
      const m = AMOUNT.exec(cell);
      if (m && !EXCHANGE.test(cell)) {
        tail = { kind: 'amount', cents: toCents(m[1], m[2]) };
        cell = cell.slice(0, m.index).trim();
      }
      out.push(...lead);
      if (cell) out.push({ kind: 'text', text: cell });
      if (tail) out.push(tail);
    }
  }
  return out;
}

function readDate(cell) {
  let m = NUM_DATE.exec(cell);
  if (m) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return { length: m[0].length, token: { kind: 'date', month: month, day: day } };
    return null;
  }
  m = WORD_DATE.exec(cell);
  if (m) {
    const day = Number(m[2]);
    if (day >= 1 && day <= 31) return { length: m[0].length, token: { kind: 'date', month: MONTHS[m[1].slice(0, 3).toLowerCase()], day: day } };
  }
  return null;
}

function toCents(sign, digits) {
  const cents = Math.round(Number(digits.replace(/,/g, '')) * 100);
  return sign === '-' ? -cents : cents;
}

/* ------------------------------------------------------------- Statement */

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);

function realDay(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function fullYear(yy) {
  const n = Number(yy);
  return n < 100 ? 2000 + n : n;
}

/**
 * Every billing period printed in the text, in order of first appearance:
 * [{ at, from, through }] with ISO dates. Statements repeat the period on
 * every page, so repeats are folded into the first.
 */
export function periods(text) {
  const found = [];
  const seen = new Set();
  const patterns = [
    // Chase: "Opening/Closing Date 10/20/26 - 11/19/26"
    /Opening\/Closing Date\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/gi,
    // Capital One and most others: "Jun 13, 2026 - Jul 13, 2026"
    new RegExp(MON + '\\s+(\\d{1,2}),\\s*(\\d{4})\\s*-\\s*' + MON + '\\s+(\\d{1,2}),\\s*(\\d{4})', 'gi')
  ];
  patterns.forEach(function (re, which) {
    let m;
    while ((m = re.exec(text))) {
      let from;
      let through;
      if (which === 0) {
        from = iso(fullYear(m[3]), Number(m[1]), Number(m[2]));
        through = iso(fullYear(m[6]), Number(m[4]), Number(m[5]));
      } else {
        from = iso(Number(m[3]), MONTHS[m[1].slice(0, 3).toLowerCase()], Number(m[2]));
        through = iso(Number(m[6]), MONTHS[m[4].slice(0, 3).toLowerCase()], Number(m[5]));
      }
      if (from > through) continue;
      const key = from + '/' + through;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ at: m.index, from: from, through: through });
    }
  });
  return found.sort((a, b) => a.at - b.at);
}

/** Which card a statement is for: { issuer, last4, name } or null. */
export function cardOf(text) {
  const s = String(text || '');
  // Whichever bank is named first: two statements pasted together each start with their own.
  const issuers = [
    ['capital-one', /capital\s*one|quicksilver|savorone|venture x/i],
    ['chase', /\bchase\b|sapphire|freedom (?:unlimited|flex)|ultimate rewards/i],
    ['amex', /american express|amex/i],
    ['discover', /discover/i],
    ['citi', /citi(?:bank|cards)?\b/i]
  ];
  let issuer = null;
  let first = Infinity;
  for (const [id, re] of issuers) {
    const m = re.exec(s);
    if (m && m.index < first) {
      issuer = id;
      first = m.index;
    }
  }

  let last4 = null;
  first = Infinity;
  for (const re of [/(?:XXXX[\s-]*){3}(\d{4})/i, /ending in\s*(\d{4})/i, /account (?:number|ending)[^\d]{0,20}(\d{4})\b/i]) {
    const m = re.exec(s);
    if (m && m.index < first) {
      last4 = m[1];
      first = m.index;
    }
  }
  if (!issuer && !last4) return null;

  let product = '';
  const m = /(Sapphire (?:Preferred|Reserve)|Freedom (?:Unlimited|Flex)?|Quicksilver(?:One)?|Savor(?:One)?|Venture(?: X)?|Platinum|Gold Card)/i.exec(s);
  if (m) product = m[1].replace(/\s+/g, ' ').trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/one$/, 'One');
  const label = { chase: 'Chase', 'capital-one': 'Capital One', amex: 'Amex', discover: 'Discover', citi: 'Citi' }[issuer] || 'Card';
  return {
    issuer: issuer || 'card',
    last4: last4,
    name: [label, product].filter(Boolean).join(' ') + (last4 ? ' ···' + last4 : '')
  };
}

/** The year for a month/day printed without one, given the day the statement closed. */
function dateIn(month, day, through) {
  const close = Number(through.slice(0, 4));
  // A transaction is never more than a few days after the closing date, so a
  // month/day that would land well past it belongs to the year before:
  // a 12/28 purchase on a statement closing 01/19 is from last December.
  for (const y of [close, close - 1]) {
    if (!realDay(y, month, day)) continue;
    const d = iso(y, month, day);
    if (d <= addDays(through, 7)) return d;
  }
  return null;
}

function addDays(isoDate, n) {
  const t = new Date(isoDate + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Interest a statement lists as a total rather than as a dated line (Capital One does this). */
function interestLines(text, through) {
  const out = [];
  const re = /Interest Charge on ([A-Za-z ]+?)\s*\n?\s*\$\s?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})/g;
  let m;
  while ((m = re.exec(text))) {
    const cents = toCents('', m[2]);
    if (cents > 0) out.push({ date: through, desc: 'INTEREST CHARGE ON ' + m[1].trim().toUpperCase(), cents: cents });
  }
  return out;
}

/** The description from its cells: the first, plus any later ones that are words rather than itinerary codes. */
function describe(cells) {
  return cells
    .filter((c, i) => i === 0 || c.length > 8)
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, 120);
}

/** Read one statement's worth of text. */
function readOne(text, period, fallbackThrough) {
  const through = period ? period.through : fallbackThrough;
  const rows = [];
  // Between a date and its amount: { month, day, dates, desc: [], foreign, skipped }.
  // `foreign` means a purchase made in another currency whose dollar amount is
  // still to come; the currency lines in between are not part of its description.
  let open = null;
  let before = null; // what was open when the latest date arrived, in case that date was not a new transaction

  const list = tokens(text);
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t.kind === 'date') {
      // A second date straight after the first is the posting date; keep the transaction date.
      if (open && !open.desc.length && open.dates === 1) {
        open.dates = 2;
        continue;
      }
      before = open && open.desc.length ? open : null;
      open = { month: t.month, day: t.day, dates: 1, desc: [], foreign: false, skipped: 0 };
      continue;
    }
    if (!open) continue;

    if (t.kind === 'text') {
      // "10/25 CANADIAN DOLLAR": not a new purchase, a note on the one before it,
      // whose dollar amount may not have arrived yet.
      if (!open.desc.length && CURRENCY_NAME.test(t.text)) {
        open = before;
        before = null;
        if (open) open.foreign = true;
        continue;
      }
      if (open.foreign || EXCHANGE.test(t.text) || CURRENCY_CODE.test(t.text)) {
        if (!open.desc.length) {
          open = null;
          continue;
        }
        open.foreign = true;
        if (++open.skipped > MAX_FOREIGN_CELLS) open = null;
        continue;
      }
      open.desc.push(t.text);
      if (open.desc.length > MAX_DESC_CELLS) open = null; // run-on text: not a transaction
      continue;
    }

    // An amount.
    if (!open.desc.length || Math.abs(t.cents) > MAX_CENTS) {
      open = null;
      continue;
    }
    // "$135.00" followed by "EUR" is what it cost in euros; the dollar amount comes after the rate.
    const next = list[i + 1];
    if (!open.foreign && next && next.kind === 'text' && CURRENCY_CODE.test(next.text)) {
      open.foreign = true;
      continue;
    }
    const date = dateIn(open.month, open.day, through);
    if (date) rows.push({ date: date, desc: describe(open.desc), cents: t.cents });
    open = null;
    before = null;
  }

  // Interest listed as a total, unless the statement already gave it a dated line.
  const dated = rows.some((r) => /interest charge/i.test(r.desc));
  if (!dated) rows.push(...interestLines(text, through));
  return rows;
}

/** A short, stable form of a description, for keys and for matching. */
export function slug(desc) {
  return String(desc || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/* -------------------------------------------------------------------- CSV */

/** Split CSV text into rows of fields, honouring quotes. */
function csvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

/** Is this the activity download banks offer, rather than a copied statement? */
export function looksLikeCsv(text) {
  const first = String(text || '')
    .split(/\r?\n/)
    .find((l) => l.trim());
  return Boolean(first) && /date/i.test(first) && /description/i.test(first) && (first.match(/,/g) || []).length >= 3;
}

function csvDate(value) {
  const s = String(value || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m && realDay(Number(m[1]), Number(m[2]), Number(m[3]))) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  if (m && realDay(fullYear(m[3]), Number(m[1]), Number(m[2]))) return iso(fullYear(m[3]), Number(m[1]), Number(m[2]));
  return null;
}

function csvCents(value) {
  const s = String(value || '').replace(/[$,\s]/g, '');
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
  const n = Number(s.replace(/[()+-]/g, ''));
  if (!Number.isFinite(n)) return null;
  const c = Math.round(n * 100);
  return neg ? -c : c;
}

/**
 * Chase:       Transaction Date, Post Date, Description, Category, Type, Amount, Memo
 *              (a purchase is negative, a payment positive)
 * Capital One: Transaction Date, Posted Date, Card No., Description, Category, Debit, Credit
 * Anything with a date, a description and either an amount or debit and credit columns reads the same way.
 */
function readCsv(text) {
  const rows = csvRows(String(text || ''));
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const iDate = col('transaction date', 'trans date', 'date');
  const iDesc = col('description', 'merchant', 'payee');
  const iAmount = col('amount');
  const iDebit = col('debit');
  const iCredit = col('credit');
  const iType = col('type');
  const iCard = col('card no', 'card number', 'card');
  if (iDate < 0 || iDesc < 0 || (iAmount < 0 && iDebit < 0)) return [];

  const out = [];
  let negatives = 0;
  let positives = 0;
  for (const r of rows.slice(1)) {
    const date = csvDate(r[iDate]);
    const desc = String(r[iDesc] || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    if (!date || !desc) continue;
    let cents;
    if (iDebit >= 0) {
      const debit = csvCents(r[iDebit]);
      const credit = iCredit >= 0 ? csvCents(r[iCredit]) : null;
      if (debit) cents = Math.abs(debit);
      else if (credit) cents = -Math.abs(credit);
      else continue;
    } else {
      cents = csvCents(r[iAmount]);
      if (cents === null || cents === 0) continue;
      if (cents < 0) negatives++;
      else positives++;
    }
    out.push({ date: date, desc: desc, cents: cents, type: iType >= 0 ? String(r[iType] || '').trim() : '', card: iCard >= 0 ? String(r[iCard] || '').trim() : '' });
  }

  // A single amount column: banks disagree on the sign. Chase writes purchases
  // negative; most rows are purchases, so whichever sign is commoner is a charge.
  if (iAmount >= 0 && iDebit < 0) {
    const flip = negatives > positives;
    for (const r of out) if (flip) r.cents = -r.cents;
  }
  return out;
}

function keyRows(rows) {
  const seen = new Map();
  return rows
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(function (r) {
      const base = r.date + '|' + r.cents + '|' + slug(r.desc);
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      return { key: base + '|' + n, date: r.date, desc: r.desc, cents: r.cents };
    });
}

/**
 * Read pasted statement text. Several statements pasted at once are read
 * separately, each against its own billing period. A bank's CSV download
 * works too, and is exact where a copied PDF sometimes is not.
 *
 * Returns [{ card, from, through, rows: [{ key, date, desc, cents }] }].
 * `key` is stable: pasting the same statement twice produces the same keys,
 * so an import can tell what it already has. Two identical lines on the same
 * day (two coffees, same price) are told apart by their order.
 *
 * `opts.today` (ISO date) stands in for the closing date when the text does
 * not print a billing period.
 */
export function readStatements(text, opts) {
  text = String(text || '');
  const today = (opts && opts.today) || new Date().toISOString().slice(0, 10);

  if (looksLikeCsv(text)) {
    const rows = readCsv(text);
    if (!rows.length) return [];
    const last4 = rows.map((r) => r.card).find((c) => /^\d{4}$/.test(c));
    const keyed = keyRows(rows);
    return [
      {
        card: last4 ? { issuer: 'card', last4: last4, name: 'Card ···' + last4 } : null,
        from: keyed[0].date,
        through: keyed[keyed.length - 1].date,
        printed: null,
        csv: true,
        rows: keyed
      }
    ];
  }

  const found = periods(text);
  const pieces = found.length
    ? found.map((p, i) => ({ period: p, text: text.slice(i === 0 ? 0 : p.at, i + 1 < found.length ? found[i + 1].at : text.length) }))
    : [{ period: null, text: text }];

  const wholeCard = cardOf(text);
  // The printed summary sits before the period line on some statements, so it
  // can only be pinned to a statement when there is just the one.
  const printed = pieces.length === 1 ? printedTotals(text) : null;
  const out = [];
  for (const piece of pieces) {
    const rows = readOne(piece.text, piece.period, today);
    if (!rows.length) continue;
    const card = cardOf(piece.text) || wholeCard;
    const keyed = keyRows(rows);
    const dates = keyed.map((r) => r.date);
    out.push({
      card: card,
      from: piece.period ? piece.period.from : dates[0],
      through: piece.period ? piece.period.through : dates[dates.length - 1],
      printed: printed,
      rows: keyed
    });
  }
  return out;
}

/**
 * The totals a statement prints in its account summary, if they can be found:
 * { charges, credits } in cents. Used only as a check against what was read,
 * so a statement that comes through scrambled says so instead of being saved
 * short. Labels are matched where an amount directly follows them, which is
 * the summary block rather than the same word in the small print.
 */
export function printedTotals(text) {
  text = String(text || '');
  const after = function (label, sign) {
    const re = new RegExp(label + '\\s*' + (sign ? '\\' + sign : '[-+]?') + '\\s?\\$\\s?((?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2})');
    const m = re.exec(text);
    return m ? toCents('', m[1]) : null;
  };
  const sum = (parts) => parts.reduce((s, v) => s + (v || 0), 0);

  if (/Opening\/Closing Date/i.test(text)) {
    // Chase
    const purchases = after('Purchases', '+');
    if (purchases === null) return null;
    return {
      charges: sum([purchases, after('Cash Advances'), after('Balance Transfers'), after('Fees Charged'), after('Interest Charged')]),
      credits: sum([after('Payment, Credits', '-')])
    };
  }
  const transactions = after('Transactions', '+');
  if (transactions === null) return null;
  // Capital One
  return {
    charges: sum([transactions, after('Cash Advances'), after('Fees Charged'), after('Interest Charged')]),
    credits: sum([after('Payments', '-'), after('Other Credits')])
  };
}

/** Totals for showing a statement back before it is saved. Cents. */
export function summarize(statement) {
  let charges = 0;
  let credits = 0;
  for (const r of statement.rows) {
    if (r.cents > 0) charges += r.cents;
    else credits -= r.cents;
  }
  return { count: statement.rows.length, charges: charges, credits: credits };
}
