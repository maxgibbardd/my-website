import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile, FileStore } from './support/harness.mjs';
import { startFakeAlphaVantage, dailyBars } from './support/fake-alphavantage.mjs';
import * as market from '../api/_lib/market.js';
import { valuation } from '../private/finance/lib/compute.js';

let av;
test.before(async () => (av = await startFakeAlphaVantage()));
test.after(() => av.stop());

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// Wednesday 11 Nov 2026, 19:00 in New York: that day's close has been published.
const WED_EVENING = Date.parse('2026-11-12T00:00:00Z');

const EPS = [['2026-09-30', 1.1, 1.0], ['2026-06-30', 0.9, 1.0], ['2026-03-31', 1.0], ['2025-12-31', 1.0], ['2025-09-30', 0.5]];

function seedCompanies(end) {
  av.reset();
  av.set('BA', { name: 'Boeing Company', bars: dailyBars(end, [200, 204, 210]), eps: EPS, shares: [['2026-09-30', 754e6]] });
  av.set('GOOGL', { name: 'Alphabet Inc - Class A', bars: dailyBars(end, [300, 310, 305]), eps: EPS, shares: [['2026-09-30', 12.1e9]] });
  av.set('SPCX', { name: 'SpaceX', bars: dailyBars(end, [143.09, 139.75]), eps: [['2026-09-30', 0.2], ['2026-06-30', null]], shares: [['2026-09-30', null], ['2026-06-30', 11.6e9]] });
  av.set('LUNR', { name: 'Intuitive Machines Inc', bars: dailyBars(end, [11.81, 12.18]), eps: [['2026-09-30', -0.1], ['2026-06-30', -0.2], ['2026-03-31', -0.05], ['2025-12-31', -0.3]], shares: [['2026-06-30', 162172470]] });
}

/** The module's own context, with a clock the test moves by hand. */
function world(extra) {
  const c = {
    env: Object.assign({ ALPHA_VANTAGE_KEY: 'av-test-key', ALPHA_VANTAGE_BASE: av.base, ALPHA_VANTAGE_GAP_MS: '0' }, extra || {}),
    store: new FileStore(),
    fetch: globalThis.fetch,
    time: WED_EVENING,
    now: () => c.time
  };
  return c;
}

test('trading days: the newest bar that should exist by now', function () {
  const at = (iso) => market.expectedBarDate(Date.parse(iso));
  assert.equal(at('2026-11-12T15:00:00Z'), '2026-11-11', 'Thursday morning: Wednesday');
  assert.equal(at('2026-11-12T22:29:00Z'), '2026-11-11', 'a minute before it is published');
  assert.equal(at('2026-11-12T22:30:00Z'), '2026-11-12');
  assert.equal(at('2026-11-14T15:00:00Z'), '2026-11-13', 'Saturday: Friday');
  assert.equal(at('2026-11-16T12:00:00Z'), '2026-11-13', 'Monday before the close: still Friday');
  assert.equal(at('2026-07-06T21:30:00Z'), '2026-07-06', 'summer time shifts the UTC hour, not the rule');
  assert.equal(at('2026-03-09T04:30:00Z'), '2026-03-06', 'the night after clocks change');
});

test('market: the first refresh fills everything, prices first, and the second asks for nothing', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  const before = await market.view(c);
  assert.equal(before.configured, true);
  assert.equal(before.pending, 12);
  assert.deepEqual(before.items.map((i) => [i.symbol, i.daily]), [['BA', null], ['GOOGL', null], ['SPCX', null], ['LUNR', null]]);
  assert.equal(av.state.calls.length, 0, 'looking at the list costs nothing');

  const out = await market.refresh(c);
  assert.equal(out.pending, 0);
  assert.equal(av.state.calls.length, 12);
  assert.deepEqual(av.state.calls.slice(0, 4).map((x) => x.fn), Array(4).fill('TIME_SERIES_DAILY'));
  assert.deepEqual(out.budget, { used: 12, max: 22, spent: false });

  const ba = valuation(out.items[0]);
  assert.deepEqual([ba.price, ba.asOf, ba.change], [210, '2026-11-11', 6]);
  assert.ok(Math.abs(ba.eps - 4.0) < 1e-9);
  assert.ok(Math.abs(ba.pe - 52.5) < 1e-9);
  assert.equal(ba.cap, 210 * 754e6);
  assert.equal(out.items[0].name, 'Boeing', 'the name on the list is the one it was added with');

  await market.refresh(c);
  await market.refresh(c);
  assert.equal(av.state.calls.length, 12);
});

test('market: gaps in what the provider sends are skipped, not turned into numbers', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  const out = await market.refresh(c);
  const spcx = out.items.find((i) => i.symbol === 'SPCX');
  assert.deepEqual(spcx.earnings.quarters.map((q) => q.eps), [0.2], 'a quarter reported as "None" is left out');
  assert.deepEqual([spcx.shares.value, spcx.shares.as_of], [11.6e9, '2026-06-30'], 'the newest balance sheet that actually has a share count');
  assert.deepEqual([valuation(spcx).pe, valuation(spcx).peWhy], [null, 'short']);
  assert.equal(valuation(out.items.find((i) => i.symbol === 'LUNR')).peWhy, 'loss');
});

test('market: one price request per company per trading day; earnings and shares once a week', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  await market.refresh(c);
  av.state.calls = [];

  c.time += 20 * HOUR; // Thursday afternoon, before that day's close is out
  assert.equal((await market.view(c)).pending, 0);
  await market.refresh(c);
  assert.equal(av.state.calls.length, 0);

  c.time = Date.parse('2026-11-12T23:00:00Z'); // Thursday 18:00 New York
  for (const co of av.state.companies.values()) co.bars = co.bars.concat([['2026-11-12', co.bars[co.bars.length - 1][1] + 1]]);
  assert.equal((await market.view(c)).pending, 4);
  const out = await market.refresh(c);
  assert.deepEqual(av.state.calls.map((x) => x.fn), Array(4).fill('TIME_SERIES_DAILY'));
  assert.deepEqual([valuation(out.items[0]).price, valuation(out.items[0]).asOf], [211, '2026-11-12']);

  av.state.calls = [];
  c.time = WED_EVENING + 7 * DAY + HOUR; // a week on
  for (const co of av.state.companies.values()) co.bars = co.bars.concat([['2026-11-18', 99]]);
  await market.refresh(c);
  assert.equal(av.count('TIME_SERIES_DAILY'), 4);
  assert.equal(av.count('EARNINGS'), 4);
  assert.equal(av.count('BALANCE_SHEET'), 4);
});

test('market: a bar that is not out yet is asked for once more, then left alone (a holiday)', async function () {
  seedCompanies('2026-11-10'); // the provider is a day behind what the calendar expects
  const c = world();
  await market.refresh(c);
  assert.equal(av.count('TIME_SERIES_DAILY'), 4);
  assert.equal(valuation((await market.view(c)).items[0]).asOf, '2026-11-10');

  c.time += HOUR;
  await market.refresh(c);
  assert.equal(av.count('TIME_SERIES_DAILY'), 4, 'not again within a few hours');

  c.time += 3 * HOUR;
  assert.equal((await market.view(c)).pending, 4);
  await market.refresh(c);
  assert.equal(av.count('TIME_SERIES_DAILY'), 8, 'one more try');

  c.time += 6 * HOUR;
  await market.refresh(c);
  assert.equal(av.count('TIME_SERIES_DAILY'), 8, 'and then no more until the next trading day');
  assert.equal((await market.view(c)).pending, 0);
});

test('market: stops at its own daily allowance and says so', async function () {
  seedCompanies('2026-11-11');
  for (const s of ['AAA', 'BBB', 'CCC', 'DDD']) av.set(s, { name: s, bars: dailyBars('2026-11-11', [10, 11]), eps: EPS, shares: [['2026-09-30', 1e6]] });
  const c = world();
  for (const s of ['AAA', 'BBB', 'CCC', 'DDD']) await market.addSymbol(c, { symbol: s, name: s + ' Corp' });
  assert.equal(av.state.calls.length, 0, 'adding with a name already known costs nothing');

  const out = await market.refresh(c, { budgetMs: 60000 });
  assert.equal(av.state.calls.length, market.DAY_BUDGET, 'never more than the allowance, with three requests left of the provider’s 25');
  assert.equal(out.pending, 2);
  assert.deepEqual(out.budget, { used: 22, max: 22, spent: true });
  assert.ok(out.items.every((i) => i.daily && i.daily.bars.length), 'prices come first, so every company has one');

  await market.refresh(c);
  assert.equal(av.state.calls.length, market.DAY_BUDGET, 'and nothing more today');

  c.time += DAY; // a new day by the calendar the counter uses
  await c.store.del('fin:mkt:blocked');
  const next = await market.refresh(c);
  assert.equal(next.budget.spent, false);
});

test('market: when the provider says the day is used up, what is stored keeps being served', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  av.state.dayLimit = 5;
  const out = await market.refresh(c);
  assert.equal(av.state.calls.length, 6, 'the sixth request is the one refused');
  assert.equal(out.budget.spent, true);
  assert.equal(out.pending, 7);
  assert.ok(out.items.every((i) => i.daily && i.daily.bars.length === (i.symbol === 'BA' || i.symbol === 'GOOGL' ? 3 : 2)));
  assert.equal(out.items[0].earnings.quarters.length, 5);
  assert.equal(out.items[1].earnings, null);

  av.state.dayLimit = Infinity;
  await market.refresh(c);
  assert.equal(av.state.calls.length, 6, 'no asking again for a few hours after a refusal');
  assert.equal(valuation((await market.view(c)).items[0]).price, 210);
});

test('market: requests are spaced out, and a too-fast refusal is retried once after a pause', async function () {
  seedCompanies('2026-11-11');
  const spaced = world({ ALPHA_VANTAGE_GAP_MS: '45' });
  av.state.minGapMs = 30;
  const out = await market.refresh(spaced);
  assert.equal(out.pending, 0);
  assert.equal(av.state.calls.length, 12, 'no request was refused, so none was repeated');
  const gaps = av.state.calls.slice(1).map((x, i) => x.at - av.state.calls[i].at);
  assert.ok(Math.min(...gaps) >= 40, 'closest pair ' + Math.min(...gaps) + 'ms');

  // The same, starting a refresh right on the heels of the previous one (the page asks in a loop).
  seedCompanies('2026-11-11');
  av.state.minGapMs = 30;
  const loop = world({ ALPHA_VANTAGE_GAP_MS: '45' });
  await market.refresh(loop, { budgetMs: 1 });
  await market.refresh(loop, { budgetMs: 1 });
  await market.refresh(loop);
  assert.equal(av.state.calls.length, 12);

  // Paced too tightly for the provider: the refusal is absorbed by one slower retry.
  seedCompanies('2026-11-11');
  av.state.minGapMs = 30;
  const tight = world({ ALPHA_VANTAGE_GAP_MS: '20' });
  // Two companies only: every repeat counts against the day, and four companies' worth would use it up.
  await market.removeSymbol(tight, 'SPCX');
  await market.removeSymbol(tight, 'LUNR');
  const done = await market.refresh(tight);
  assert.equal(done.pending, 0);
  assert.ok(av.state.calls.length > 6, 'some requests had to be repeated');
  assert.equal(done.budget.used, av.state.calls.length, 'and each repeat was counted');
  assert.ok(done.items.every((i) => i.daily.bars.length && i.shares.value));
});

test('market: two refreshes at once do the work once', async function () {
  seedCompanies('2026-11-11');
  const c = world({ ALPHA_VANTAGE_GAP_MS: '5' });
  const [a, b] = await Promise.all([market.refresh(c), market.refresh(c)]);
  assert.equal(av.state.calls.length, 12);
  assert.equal([a, b].filter((x) => x.busy).length, 1);
  assert.equal((await market.view(c)).pending, 0);
});

test('market: a paid-only endpoint is noted and left alone; an unknown ticker is not chased', async function () {
  seedCompanies('2026-11-11');
  av.state.premium.add('EARNINGS');
  const c = world();
  await market.addSymbol(c, { symbol: 'ZZZZ', name: 'Not A Company' });
  const out = await market.refresh(c);
  assert.equal(out.pending, 0);
  assert.equal(out.items[0].earnings.error, 'premium');
  assert.deepEqual(valuation(out.items[0]).peWhy, 'none');
  assert.equal(valuation(out.items[0]).cap, 210 * 754e6, 'market cap does not need earnings');
  const ghost = out.items.find((i) => i.symbol === 'ZZZZ');
  assert.equal(ghost.daily.error, 'unknown');
  assert.equal(av.count('EARNINGS', 'ZZZZ') + av.count('BALANCE_SHEET', 'ZZZZ'), 0);

  const n = av.state.calls.length;
  c.time += 2 * DAY;
  await market.refresh(c);
  assert.equal(av.count('EARNINGS'), 4, 'not asked again inside the week');
  assert.ok(av.state.calls.length > n, 'prices still refresh');
});

test('market: with the provider down nothing is lost and nothing is invented', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  await market.refresh(c);
  av.state.down = true;
  c.time += 2 * DAY;
  const out = await market.refresh(c);
  assert.equal(out.pending, 4);
  assert.deepEqual([valuation(out.items[0]).price, valuation(out.items[0]).asOf], [210, '2026-11-11']);
});

test('watchlist: adding looks the ticker up; near misses are offered instead of guessed', async function () {
  seedCompanies('2026-11-11');
  av.set('GOOG', { name: 'Alphabet Inc - Class C', bars: dailyBars('2026-11-11', [1, 2]) });
  av.set('RKLB', { name: 'Rocket Lab Corp', bars: dailyBars('2026-11-11', [50, 51]) });
  const c = world();

  const added = await market.addSymbol(c, { symbol: ' rklb ' });
  assert.deepEqual(added.items.map((i) => i.symbol), ['BA', 'GOOGL', 'SPCX', 'LUNR', 'RKLB']);
  assert.equal(added.items[4].name, 'Rocket Lab Corp');
  assert.equal(av.count('SYMBOL_SEARCH'), 1);

  await assert.rejects(market.addSymbol(c, { symbol: 'google' }), function (err) {
    assert.equal(err.status, 404);
    assert.deepEqual(err.extra.suggestions.map((s) => s.symbol).sort(), ['GOOG', 'GOOGL']);
    return true;
  });
  await assert.rejects(market.addSymbol(c, { symbol: 'BA' }), (err) => err.status === 409);
  for (const junk of ['', '9BA', 'B A', 'TOOLONGTICKERX', '<script>']) await assert.rejects(market.addSymbol(c, { symbol: junk }), (err) => err.status === 400, junk);

  for (const s of ['AAA', 'BBB', 'CCC']) await market.addSymbol(c, { symbol: s, name: s });
  await assert.rejects(market.addSymbol(c, { symbol: 'DDD', name: 'D' }), (err) => err.status === 400 && /holds 8/.test(err.message));
});

test('watchlist: removing a company forgets its data', async function () {
  seedCompanies('2026-11-11');
  const c = world();
  await market.refresh(c);
  const out = await market.removeSymbol(c, 'googl');
  assert.deepEqual(out.items.map((i) => i.symbol), ['BA', 'SPCX', 'LUNR']);
  assert.equal(await c.store.get('fin:mkt:GOOGL'), null);
  assert.equal(await market.removeSymbol(c, 'GOOGL'), null);
  // Removing every seeded company leaves an empty list, not the seeds again.
  for (const s of ['BA', 'SPCX', 'LUNR']) await market.removeSymbol(c, s);
  assert.deepEqual((await market.view(c)).items, []);
});

/* Through HTTP ------------------------------------------------------------- */

async function site(extra) {
  const c = client(baseEnv(Object.assign({ MG_DATA_FILE: await tempDataFile(), ALPHA_VANTAGE_KEY: 'av-test-key', ALPHA_VANTAGE_BASE: av.base, ALPHA_VANTAGE_GAP_MS: '0', CRON_SECRET: 'cron-secret-cron-secret' }, extra || {})));
  await c.login();
  return c;
}

test('market over HTTP: the page gets data and never the key', async function () {
  seedCompanies(market.expectedBarDate(Date.now()));
  const c = await site();
  const first = await c.get('/api/finance/market');
  assert.equal(first.status, 200);
  assert.equal(first.json.pending, 12);
  const done = await c.post('/api/finance/market/refresh');
  assert.equal(done.json.pending, 0);
  assert.equal(done.json.items[0].daily.bars.length, 3);
  for (const res of [first, done, await c.get('/api/finance/market'), await c.get('/api/finance/export')]) assert.ok(!res.text.includes('av-test-key'));
  assert.ok(av.state.calls.every((x) => x.key === 'av-test-key'));
});

test('market over HTTP: suggestions come back with the refusal', async function () {
  seedCompanies('2026-11-11');
  av.set('GOOG', { name: 'Alphabet Inc - Class C' });
  const c = await site();
  const miss = await c.post('/api/finance/watch', { symbol: 'goo' });
  assert.equal(miss.status, 404);
  assert.deepEqual(miss.json.suggestions.map((s) => s.symbol).sort(), ['GOOG', 'GOOGL']);
  const hit = await c.post('/api/finance/watch', { symbol: 'GOOG', name: 'Alphabet Inc - Class C' });
  assert.equal(hit.status, 200);
  assert.equal(hit.json.items.length, 5);
  assert.equal((await c.del('/api/finance/watch/GOOG')).json.items.length, 4);
  assert.equal((await c.del('/api/finance/watch/GOOG')).status, 404);
});

test('market over HTTP: without a key the list is shown and nothing is fetched', async function () {
  seedCompanies('2026-11-11');
  const c = await site({ ALPHA_VANTAGE_KEY: '' });
  const out = await c.get('/api/finance/market');
  assert.deepEqual([out.json.configured, out.json.pending, out.json.items.length], [false, 0, 4]);
  assert.equal((await c.post('/api/finance/market/refresh')).json.configured, false);
  assert.equal((await c.post('/api/finance/watch', { symbol: 'RKLB' })).status, 409);
  assert.equal(av.state.calls.length, 0);
});

test('nightly job: refreshes prices whether or not Strava is set up', async function () {
  seedCompanies(market.expectedBarDate(Date.now()));
  const c = await site();
  const out = await c.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' });
  assert.equal(out.status, 200);
  assert.equal(out.json.skipped, 'strava not configured');
  assert.deepEqual(out.json.market, { pending: 0, used: 12 });
  assert.equal((await c.get('/api/finance/market')).json.pending, 0);

  const bare = await site({ ALPHA_VANTAGE_KEY: '' });
  assert.deepEqual((await bare.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' })).json.market, { skipped: 'no price feed key' });
});
