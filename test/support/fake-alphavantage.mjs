/*
 * A small imitation of Alpha Vantage's /query endpoint, limited to what the
 * site uses and answering in the shapes the real service was seen to return in
 * November 2026: CSV for daily prices, JSON for earnings, balance sheets and
 * symbol search, and a JSON notice under "Information" when it refuses.
 *
 * Tests set companies with `set`, then turn on the ways it can say no.
 */

import http from 'node:http';

// Recorded from the real service.
const TOO_FAST =
  'Thank you for using Alpha Vantage! Please consider spreading out your free API requests more sparingly (1 request per second). You may subscribe to any of the premium plans at https://www.alphavantage.co/premium/ to lift the free key rate limit (25 requests per day), raise the per-second burst limit, and instantly unlock all premium endpoints';
const PREMIUM = 'Thank you for using Alpha Vantage! This is a premium endpoint. You may subscribe to any of the premium plans at https://www.alphavantage.co/premium/ to instantly unlock all premium endpoints';
// As the service documents it; not seen first-hand.
const DAY_LIMIT = 'We have detected your API key and our standard API rate limit is 25 requests per day. Please subscribe to any of the premium plans at https://www.alphavantage.co/premium/ to instantly remove all daily rate limits.';

/** Daily bars, newest last. `closes` are assigned to consecutive weekdays ending on `end`. */
export function dailyBars(end, closes) {
  const out = [];
  const d = new Date(end + 'T00:00:00Z');
  for (let i = closes.length - 1; i >= 0; i--) {
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
    out.unshift([d.toISOString().slice(0, 10), closes[i]]);
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

export async function startFakeAlphaVantage() {
  const state = {
    companies: new Map(),
    calls: [],
    key: 'av-test-key',
    dayLimit: Infinity, // answer DAY_LIMIT once this many requests have been served
    minGapMs: 0, // answer TOO_FAST to a request arriving sooner than this after the last one
    premium: new Set(), // functions that are refused as paid
    down: false,
    lastAt: 0
  };

  const server = http.createServer(function (req, res) {
    const url = new URL(req.url, 'http://x');
    const fn = url.searchParams.get('function');
    const symbol = url.searchParams.get('symbol') || url.searchParams.get('keywords') || '';
    const at = Date.now();
    const since = at - state.lastAt;
    state.lastAt = at;
    state.calls.push({ fn: fn, symbol: symbol, at: at, key: url.searchParams.get('apikey') });

    const json = (body) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (state.down) {
      res.statusCode = 503;
      return res.end('upstream');
    }
    if (url.pathname !== '/query') {
      res.statusCode = 404;
      return res.end();
    }
    if (url.searchParams.get('apikey') !== state.key) return json({ Information: 'the parameter apikey is invalid or missing.' });
    if (state.minGapMs && since < state.minGapMs) return json({ Information: TOO_FAST });
    if (state.calls.length > state.dayLimit) return json({ Information: DAY_LIMIT });
    if (state.premium.has(fn)) return json({ Information: PREMIUM });

    const co = state.companies.get(symbol);
    if (fn === 'TIME_SERIES_DAILY') {
      if (!co || !co.bars) return json({ 'Error Message': 'Invalid API call. Please retry or visit the documentation (https://www.alphavantage.co/documentation/) for TIME_SERIES_DAILY.' });
      if (url.searchParams.get('datatype') !== 'csv') return json({ 'Meta Data': {}, 'Time Series (Daily)': {} });
      res.setHeader('content-type', 'application/x-download');
      const rows = [...co.bars].reverse().map(([d, c]) => [d, c.toFixed(4), (c * 1.01).toFixed(4), (c * 0.99).toFixed(4), c.toFixed(4), '1000000'].join(','));
      return res.end('timestamp,open,high,low,close,volume\r\n' + rows.join('\r\n') + '\r\n');
    }
    if (fn === 'EARNINGS') {
      if (!co || !co.eps) return json({});
      return json({
        symbol: symbol,
        annualEarnings: [{ fiscalDateEnding: co.eps[0][0], reportedEPS: String(co.eps[0][1]) }],
        quarterlyEarnings: co.eps.map(([end, eps, est]) => ({ fiscalDateEnding: end, reportedDate: end.slice(0, 5) + '11-01', reportedEPS: eps === null ? 'None' : String(eps), estimatedEPS: est === undefined ? 'None' : String(est), surprise: 'None', surprisePercentage: 'None', reportTime: 'pre-market' }))
      });
    }
    if (fn === 'BALANCE_SHEET') {
      if (!co || !co.shares) return json({});
      return json({
        symbol: symbol,
        annualReports: [],
        quarterlyReports: co.shares.map(([end, n]) => ({ fiscalDateEnding: end, reportedCurrency: 'USD', totalAssets: '1000', totalLiabilities: '600', totalShareholderEquity: '400', commonStockSharesOutstanding: n === null ? 'None' : String(n) }))
      });
    }
    if (fn === 'SYMBOL_SEARCH') {
      const q = symbol.toLowerCase();
      const hits = [...state.companies.entries()].filter(([s, c]) => s.toLowerCase().startsWith(q.slice(0, 4)) || (c.name || '').toLowerCase().includes(q));
      return json({ bestMatches: hits.map(([s, c]) => ({ '1. symbol': s, '2. name': c.name || s, '3. type': 'Equity', '4. region': 'United States', '5. marketOpen': '09:30', '6. marketClose': '16:00', '7. timezone': 'UTC-04', '8. currency': 'USD', '9. matchScore': '0.8000' })) });
    }
    json({ 'Error Message': 'This API function (' + fn + ') does not exist.' });
  });

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    state: state,
    set: (symbol, company) => state.companies.set(symbol, company),
    reset() {
      state.companies.clear();
      state.calls = [];
      state.dayLimit = Infinity;
      state.minGapMs = 0;
      state.premium.clear();
      state.down = false;
      state.lastAt = 0;
    },
    count: (fn, symbol) => state.calls.filter((c) => (!fn || c.fn === fn) && (!symbol || c.symbol === symbol)).length,
    stop: () => new Promise((ok) => server.close(ok))
  };
}
