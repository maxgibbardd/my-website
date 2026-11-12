/*
 * market.js — the watchlist, fed by Alpha Vantage's free tier.
 *
 * The free tier allows 25 requests a day and about one a second, so this file
 * is mostly about not asking twice:
 *
 *   prices     one request per company per trading day. The daily series gives
 *              the last close, the close before it and a hundred days of
 *              history for the sparkline, all in one answer.
 *   earnings   once a week per company (they change four times a year).
 *   shares     once a week per company, from the latest balance sheet.
 *
 * Everything is kept in the database and served from there. A page load never
 * waits on Alpha Vantage: it gets what is stored, is told how much is out of
 * date, and asks for a refresh that fills in as much as fits in the time and
 * the day's allowance. The nightly job does the same, so most mornings there is
 * nothing left to fetch.
 *
 * Market cap and P/E are not stored. The browser works them out from price,
 * shares and earnings (private/finance/lib/compute.js), which is the point of
 * the page.
 */

import { getJSON, setJSON } from './store.js';
import { HttpError } from './http.js';

export const SEED = [
  { symbol: 'BA', name: 'Boeing' },
  { symbol: 'GOOGL', name: 'Alphabet (Google), Class A' },
  { symbol: 'SPCX', name: 'SpaceX' },
  { symbol: 'LUNR', name: 'Intuitive Machines' }
];

export const MAX_WATCH = 8;
// Three short of the provider's 25, so a lookup when adding a company still goes through late in the day.
export const DAY_BUDGET = 22;
const WEEK_MS = 7 * 86400 * 1000;
const RETRY_MS = 3 * 3600 * 1000;

const WATCH = 'fin:watch';
const LOCK = 'fin:mkt:lock';
const BLOCKED = 'fin:mkt:blocked';
const LAST = 'fin:mkt:last';
const data = (symbol) => 'fin:mkt:' + symbol;
const calls = (now) => 'fin:mkt:calls:' + new Date(now).toISOString().slice(0, 10);

export function marketConfigured(env) {
  return Boolean(env.ALPHA_VANTAGE_KEY);
}

const clock = (c) => (c.now ? c.now() : Date.now());
const gap = (c) => (c.env.ALPHA_VANTAGE_GAP_MS !== undefined ? Number(c.env.ALPHA_VANTAGE_GAP_MS) : 1300);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/* ------------------------------------------------------------ Trading days */

const EASTERN = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

/**
 * The date of the newest daily bar that ought to exist by now: the latest
 * weekday whose close (plus time for it to be published, 17:30 in New York) has
 * passed. Holidays are not known here; the caller tolerates a day with no bar.
 */
export function expectedBarDate(nowMs) {
  const p = {};
  for (const part of EASTERN.formatToParts(new Date(nowMs))) p[part.type] = part.value;
  const day = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
  const published = Number(p.hour) * 60 + Number(p.minute) >= 17 * 60 + 30;
  if (!published) day.setUTCDate(day.getUTCDate() - 1);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function newestBar(daily) {
  return daily && daily.bars && daily.bars.length ? daily.bars[daily.bars.length - 1][0] : '';
}

function dailyStale(daily, now) {
  if (!daily || !daily.at) return true;
  const want = expectedBarDate(now);
  if (daily.for !== want) return true;
  // Asked already for this day and the bar was not there yet: one more try a few hours later, then leave it (a holiday).
  return !daily.error && newestBar(daily) < want && (daily.tries || 1) < 2 && now - daily.at > RETRY_MS;
}

function weeklyStale(part, now) {
  return !part || !part.at || now - part.at > WEEK_MS;
}

/** What is out of date for one company, most useful first. */
function staleParts(entry, now) {
  const out = [];
  if (dailyStale(entry.daily, now)) out.push('daily');
  if (entry.daily && entry.daily.error === 'unknown') return out; // not a real ticker: nothing else to ask
  if (weeklyStale(entry.earnings, now)) out.push('earnings');
  if (weeklyStale(entry.shares, now)) out.push('shares');
  return out;
}

/* ---------------------------------------------------------- Alpha Vantage */

function num(value) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * One request. Resolves to { ok: true, body } or { ok: false, why } where why is
 *   'burst'    asked too fast; worth one retry after a pause
 *   'limit'    the day's allowance is gone
 *   'premium'  the endpoint is not on the free tier
 *   'unknown'  the provider does not know the symbol
 *   'network'  no usable answer
 */
async function ask(c, params) {
  const url = new URL((c.env.ALPHA_VANTAGE_BASE || 'https://www.alphavantage.co').replace(/\/+$/, '') + '/query');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('apikey', c.env.ALPHA_VANTAGE_KEY);
  let text;
  try {
    const res = await c.fetch(url, { headers: { accept: 'application/json, text/csv' } });
    if (!res.ok) return { ok: false, why: 'network' };
    text = await res.text();
  } catch (e) {
    return { ok: false, why: 'network' };
  }
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return trimmed ? { ok: true, body: trimmed } : { ok: false, why: 'network' };
  let json;
  try {
    json = JSON.parse(trimmed);
  } catch (e) {
    return { ok: false, why: 'network' };
  }
  const notice = json.Information || json.Note;
  if (typeof notice === 'string') {
    // The too-fast notice also mentions the daily limit, so it has to be recognised first.
    if (/sparingly|per second/i.test(notice)) return { ok: false, why: 'burst' };
    if (/premium endpoint/i.test(notice)) return { ok: false, why: 'premium' };
    return { ok: false, why: 'limit' };
  }
  if (json['Error Message']) return { ok: false, why: 'unknown' };
  return { ok: true, body: json };
}

/** Counts a request against the day before it is made. False when the allowance is used up. */
async function spend(c) {
  if (await c.store.get(BLOCKED)) return false;
  return (await c.store.incr(calls(clock(c)), 2 * 86400)) <= DAY_BUDGET;
}

function parseDaily(csv) {
  const bars = [];
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const cols = line.split(',');
    const close = num(cols[4]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(cols[0] || '') && close !== null) bars.push([cols[0], close]);
  }
  return bars.sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-100);
}

function parseEarnings(json) {
  const quarters = [];
  for (const q of json.quarterlyEarnings || []) {
    const eps = num(q.reportedEPS);
    if (eps === null || !/^\d{4}-\d{2}-\d{2}$/.test(q.fiscalDateEnding || '')) continue;
    quarters.push({ end: q.fiscalDateEnding, reported: /^\d{4}-\d{2}-\d{2}$/.test(q.reportedDate || '') ? q.reportedDate : null, eps: eps, est: num(q.estimatedEPS) });
    if (quarters.length === 8) break;
  }
  return quarters;
}

function parseShares(json) {
  for (const q of json.quarterlyReports || []) {
    const n = num(q.commonStockSharesOutstanding);
    if (n !== null && n > 0) return { value: n, as_of: q.fiscalDateEnding || null };
  }
  return null;
}

const REQUESTS = {
  daily: (symbol) => ({ function: 'TIME_SERIES_DAILY', symbol: symbol, outputsize: 'compact', datatype: 'csv' }),
  earnings: (symbol) => ({ function: 'EARNINGS', symbol: symbol }),
  shares: (symbol) => ({ function: 'BALANCE_SHEET', symbol: symbol })
};

/** Turn one answer into the part of the stored entry it fills. Returns null when nothing should be saved. */
function absorb(entry, part, answer, now) {
  if (part === 'daily') {
    const want = expectedBarDate(now);
    const tries = entry.daily && entry.daily.for === want ? (entry.daily.tries || 1) + 1 : 1;
    if (answer.ok && typeof answer.body === 'string') {
      const bars = parseDaily(answer.body);
      if (bars.length) return { at: now, for: want, tries: tries, bars: bars };
    }
    if (answer.ok || answer.why === 'unknown' || answer.why === 'premium') {
      // An answer with no prices in it. Keep any earlier prices on screen and stop asking today.
      return { at: now, for: want, tries: 2, bars: (entry.daily && entry.daily.bars) || [], error: answer.ok ? 'unknown' : answer.why };
    }
    return null;
  }
  if (!answer.ok && answer.why !== 'premium' && answer.why !== 'unknown') return null;
  const body = answer.ok && typeof answer.body === 'object' ? answer.body : {};
  if (part === 'earnings') {
    const quarters = parseEarnings(body);
    return Object.assign({ at: now, quarters: quarters }, answer.ok ? null : { error: answer.why });
  }
  const shares = parseShares(body);
  return Object.assign({ at: now, value: shares ? shares.value : null, as_of: shares ? shares.as_of : null }, answer.ok ? null : { error: answer.why });
}

/* --------------------------------------------------------------- The list */

export async function watchlist(store) {
  const saved = await getJSON(store, WATCH);
  return Array.isArray(saved) ? saved : SEED.map((s) => Object.assign({}, s));
}

async function entries(store, list) {
  const raw = list.length ? await store.mget(list.map((w) => data(w.symbol))) : [];
  return list.map(function (w, i) {
    let saved = null;
    try {
      saved = raw[i] ? JSON.parse(raw[i]) : null;
    } catch (e) {
      saved = null;
    }
    return Object.assign({ daily: null, earnings: null, shares: null }, saved, { symbol: w.symbol, name: w.name });
  });
}

/** What the page draws: every company with whatever is stored for it, and how much is out of date. */
export async function view(c) {
  const now = clock(c);
  const list = await entries(c.store, await watchlist(c.store));
  const on = marketConfigured(c.env);
  const [used, blocked] = on ? await Promise.all([c.store.get(calls(now)), c.store.get(BLOCKED)]) : [0, null];
  return {
    configured: on,
    items: list,
    pending: on ? list.reduce((n, e) => n + staleParts(e, now).length, 0) : 0,
    expected: expectedBarDate(now),
    budget: { used: Math.min(Number(used) || 0, DAY_BUDGET), max: DAY_BUDGET, spent: Boolean(blocked) || (Number(used) || 0) >= DAY_BUDGET }
  };
}

/**
 * Fetch what is out of date, prices first, until it is all fresh, the time is
 * up or the day's allowance is gone. Safe to call from several places at once:
 * only one caller works, the rest are told it is in hand.
 */
export async function refresh(c, opts) {
  if (!marketConfigured(c.env)) return view(c);
  const budgetMs = (opts && opts.budgetMs) || 20000;
  const started = Date.now();
  if (!(await c.store.set(LOCK, '1', { nx: true, ex: 60 }))) return Object.assign(await view(c), { busy: true });
  try {
    const now = clock(c);
    const list = await entries(c.store, await watchlist(c.store));
    const jobs = [];
    for (const part of ['daily', 'earnings', 'shares']) {
      for (const entry of list) if (staleParts(entry, now).includes(part)) jobs.push({ entry: entry, part: part });
    }
    let last = Number(await c.store.get(LAST)) || 0;
    for (const job of jobs) {
      // A company found not to exist while its prices were fetched has nothing else worth asking for.
      if (job.part !== 'daily' && job.entry.daily && job.entry.daily.error === 'unknown') continue;
      if (Date.now() - started > budgetMs) break;
      let answer = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!(await spend(c))) {
          answer = { ok: false, why: 'limit' };
          break;
        }
        const wait = last + gap(c) * (attempt ? 2 : 1) - Date.now();
        if (wait > 0) await sleep(wait);
        answer = await ask(c, REQUESTS[job.part](job.entry.symbol));
        last = Date.now();
        if (answer.ok || answer.why !== 'burst') break;
      }
      if (answer.why === 'limit') {
        // The provider's day does not obviously end at midnight anywhere in particular; look again in a few hours.
        await c.store.set(BLOCKED, '1', { ex: 3 * 3600 });
        break;
      }
      const filled = absorb(job.entry, job.part, answer, clock(c));
      if (!filled) continue;
      job.entry[job.part] = filled;
      await setJSON(c.store, data(job.entry.symbol), { daily: job.entry.daily, earnings: job.entry.earnings, shares: job.entry.shares });
    }
    await c.store.set(LAST, String(last), { ex: 60 });
  } finally {
    await c.store.del(LOCK);
  }
  return view(c);
}

/* ------------------------------------------------------- Adding, removing */

/**
 * Add a company by ticker. Without a name the ticker is looked up first (one
 * request); when nothing matches exactly the near misses are handed back so
 * "google" can lead to GOOGL.
 */
export async function addSymbol(c, input) {
  const symbol = String((input && input.symbol) || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,11}$/.test(symbol)) throw new HttpError(400, 'A ticker is a few letters, like BA or GOOGL.');
  const list = await watchlist(c.store);
  if (list.some((w) => w.symbol === symbol)) throw new HttpError(409, symbol + ' is already on the list.');
  if (list.length >= MAX_WATCH) throw new HttpError(400, 'The list holds ' + MAX_WATCH + ' companies, which is what the free price feed can keep current. Remove one first.');

  let name = String((input && input.name) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) {
    if (!marketConfigured(c.env)) throw new HttpError(409, 'Add ALPHA_VANTAGE_KEY on the server first, so the ticker can be looked up.');
    if (!(await spend(c))) throw new HttpError(429, 'Today’s allowance of price requests is used up. Try again tomorrow.');
    const answer = await ask(c, { function: 'SYMBOL_SEARCH', keywords: symbol });
    await c.store.set(LAST, String(Date.now()), { ex: 60 });
    if (!answer.ok) {
      throw new HttpError(answer.why === 'limit' ? 429 : 502, answer.why === 'limit' ? 'Today’s allowance of price requests is used up. Try again tomorrow.' : 'The price feed did not answer. Try again in a moment.');
    }
    const matches = Array.isArray(answer.body.bestMatches) ? answer.body.bestMatches : [];
    const exact = matches.find((m) => m['1. symbol'] === symbol);
    if (!exact) {
      throw new HttpError(404, 'Nothing is listed under ' + symbol + '.', {
        suggestions: matches.slice(0, 4).map((m) => ({ symbol: String(m['1. symbol'] || ''), name: String(m['2. name'] || ''), region: String(m['4. region'] || '') }))
      });
    }
    name = String(exact['2. name'] || symbol).slice(0, 80);
  }
  list.push({ symbol: symbol, name: name });
  await setJSON(c.store, WATCH, list);
  return view(c);
}

export async function removeSymbol(c, raw) {
  const symbol = String(raw || '').toUpperCase();
  const list = await watchlist(c.store);
  const next = list.filter((w) => w.symbol !== symbol);
  if (next.length === list.length) return null;
  await setJSON(c.store, WATCH, next);
  await c.store.del(data(symbol));
  return view(c);
}
