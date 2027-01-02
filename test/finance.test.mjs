import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile } from './support/harness.mjs';
import { parseMoney, dollars, compact, big, percent, editable } from '../private/finance/lib/money.js';
import { timeline, totalsAt, clip, changeOver, staleAccounts, flowMonths, mergeFlow, savingsRate, balanceAt, valuation, trailingEps } from '../private/finance/lib/compute.js';

async function signedIn(extra) {
  const c = client(baseEnv(Object.assign({ MG_DATA_FILE: await tempDataFile() }, extra || {})));
  await c.login();
  return c;
}

const book = async (c) => (await c.get('/api/finance')).json;
const today = () => new Date().toISOString().slice(0, 10);

/* -------------------------------------------------------------------- API */

test('finance: every route is closed without a session', async function () {
  const c = client(baseEnv({ MG_DATA_FILE: await tempDataFile() }));
  const closed = [
    ['GET', '/api/finance'],
    ['POST', '/api/finance/accounts'],
    ['PATCH', '/api/finance/accounts/a_1'],
    ['DELETE', '/api/finance/accounts/a_1'],
    ['PUT', '/api/finance/balances'],
    ['PUT', '/api/finance/flow/2026-10'],
    ['DELETE', '/api/finance/flow/2026-10'],
    ['GET', '/api/finance/market'],
    ['POST', '/api/finance/market/refresh'],
    ['POST', '/api/finance/watch'],
    ['DELETE', '/api/finance/watch/BA'],
    ['GET', '/api/finance/export']
  ];
  for (const [method, path] of closed) {
    const res = await c.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
    assert.equal(res.status, 401, method + ' ' + path);
    assert.ok(!/account|flow|items/.test(res.text), 'nothing leaks in the refusal');
  }
});

test('finance: starts empty, with no numbers of its own', async function () {
  const c = await signedIn();
  assert.deepEqual(await book(c), { accounts: [], flow: {}, link: { connected: false, connected_at: null, last_sync: null, connections: [], skipped: [], from: null, simplefin: false, plaid: { configured: false, sandbox: false, pending: false, filling: false, items: [] } }, auto: {} });
});

test('accounts: created with an opening balance, listed with history oldest first', async function () {
  const c = await signedIn();
  const made = await c.post('/api/finance/accounts', { name: '  Checking  ', kind: 'asset', type: 'cash', balance: 412055, date: '2026-11-01' });
  assert.equal(made.status, 200);
  const id = made.json.account.id;
  assert.match(id, /^a_[0-9a-f]{12}$/);
  assert.equal(made.json.account.name, 'Checking');

  await c.put('/api/finance/balances', { date: '2026-09-15', balances: { [id]: 300000 } });
  await c.put('/api/finance/balances', { date: '2026-11-10', balances: { [id]: 450000 } });
  const b = await book(c);
  assert.equal(b.accounts.length, 1);
  assert.deepEqual(b.accounts[0].history, [['2026-09-15', 300000], ['2026-11-01', 412055], ['2026-11-10', 450000]]);
});

test('accounts: bad input is refused and leaves nothing behind', async function () {
  const c = await signedIn();
  const bad = [
    { kind: 'asset' }, // no name
    { name: 'X', kind: 'pocket' },
    { name: 'X', kind: 'asset', type: 'card' }, // a liability type on an asset
    { name: 'X', kind: 'asset', balance: 12.5, date: '2026-11-01' }, // not whole cents
    { name: 'X', kind: 'asset', balance: '100', date: '2026-11-01' },
    { name: 'X', kind: 'asset', balance: 100, date: '2026-13-01' },
    { name: 'X', kind: 'asset', balance: 100, date: '2026-02-30' },
    { name: 'X', kind: 'asset', balance: 100, date: '2999-01-01' },
    { name: 'X', kind: 'asset', balance: 1e15, date: '2026-11-01' }
  ];
  for (const body of bad) assert.equal((await c.post('/api/finance/accounts', body)).status, 400, JSON.stringify(body));
  assert.deepEqual((await book(c)).accounts, []);
});

test('accounts: the default type follows the side of the ledger', async function () {
  const c = await signedIn();
  const own = (await c.post('/api/finance/accounts', { name: 'Savings', kind: 'asset' })).json.account;
  const owe = (await c.post('/api/finance/accounts', { name: 'Visa', kind: 'liability' })).json.account;
  assert.equal(own.type, 'cash');
  assert.equal(owe.type, 'card');

  // Moving an account to the other side cannot keep a type that does not exist there.
  const moved = (await c.patch('/api/finance/accounts/' + own.id, { kind: 'liability' })).json.account;
  assert.equal(moved.kind, 'liability');
  assert.equal(moved.type, 'card');
  assert.equal(moved.name, 'Savings');

  const renamed = (await c.patch('/api/finance/accounts/' + owe.id, { name: 'Sapphire', type: 'loan', closed: true })).json.account;
  assert.deepEqual([renamed.name, renamed.type, renamed.closed], ['Sapphire', 'loan', true]);
  assert.equal((await c.patch('/api/finance/accounts/a_missing', { name: 'x' })).status, 404);
  assert.equal((await c.patch('/api/finance/accounts/' + owe.id, { name: '   ' })).status, 400);
});

test('balances: one save covers several accounts; null takes an entry away', async function () {
  const c = await signedIn();
  const a = (await c.post('/api/finance/accounts', { name: 'Checking', kind: 'asset' })).json.account.id;
  const b = (await c.post('/api/finance/accounts', { name: 'Loan', kind: 'liability', type: 'loan' })).json.account.id;
  const saved = await c.put('/api/finance/balances', { date: '2026-11-10', balances: { [a]: 500000, [b]: 2100000 } });
  assert.deepEqual(saved.json, { date: '2026-11-10', updated: 2 });
  await c.put('/api/finance/balances', { date: '2026-11-10', balances: { [a]: 510000 } }); // corrected the same day
  await c.put('/api/finance/balances', { date: '2026-11-10', balances: { [b]: null } });
  const out = await book(c);
  assert.deepEqual(out.accounts.find((x) => x.id === a).history, [['2026-11-10', 510000]]);
  assert.deepEqual(out.accounts.find((x) => x.id === b).history, []);
});

test('balances: one bad line refuses the whole save', async function () {
  const c = await signedIn();
  const a = (await c.post('/api/finance/accounts', { name: 'Checking', kind: 'asset' })).json.account.id;
  const tries = [
    { date: '2026-11-10', balances: { [a]: 100, a_ghost: 200 } },
    { date: '2026-11-10', balances: { [a]: 1.5 } },
    { date: '2026-11-10', balances: {} },
    { date: 'yesterday', balances: { [a]: 100 } },
    { balances: { [a]: 100 } }
  ];
  for (const body of tries) assert.equal((await c.put('/api/finance/balances', body)).status, 400, JSON.stringify(body));
  assert.deepEqual((await book(c)).accounts[0].history, []);
  // An overdrawn account is a real thing; a negative balance is allowed.
  assert.equal((await c.put('/api/finance/balances', { date: '2026-11-10', balances: { [a]: -2500 } })).status, 200);
});

test('accounts: deleting one takes its history with it', async function () {
  const file = await tempDataFile();
  const c = await signedIn({ MG_DATA_FILE: file });
  const a = (await c.post('/api/finance/accounts', { name: 'Old', kind: 'asset', balance: 100, date: '2026-01-01' })).json.account.id;
  const keep = (await c.post('/api/finance/accounts', { name: 'Keep', kind: 'asset', balance: 900, date: '2026-01-01' })).json.account.id;
  assert.equal((await c.del('/api/finance/accounts/' + a)).status, 200);
  assert.equal((await c.del('/api/finance/accounts/' + a)).status, 404);
  const out = await book(c);
  assert.deepEqual(out.accounts.map((x) => x.id), [keep]);
  const stored = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).kv).filter((k) => k.startsWith('fin:hist:'));
  assert.deepEqual(stored, ['fin:hist:' + keep], 'no balances are left behind in the database');
  // A new account never inherits a deleted one's numbers.
  assert.equal((await c.put('/api/finance/balances', { date: '2026-01-02', balances: { [a]: 5 } })).status, 400);
});

test('cash flow: two totals per month, replaced by saving again', async function () {
  const c = await signedIn();
  assert.equal((await c.put('/api/finance/flow/2026-10', { in: 620000, out: 410000 })).status, 200);
  await c.put('/api/finance/flow/2026-09', { in: 600000, out: 655000 });
  await c.put('/api/finance/flow/2026-10', { in: 625000, out: 410000 });
  assert.deepEqual((await book(c)).flow, { '2026-10': { in: 625000, out: 410000 }, '2026-09': { in: 600000, out: 655000 } });

  for (const [month, body] of [['2026-10', { in: -1, out: 5 }], ['2026-10', { in: 5 }], ['2026-10', { in: 1.5, out: 1 }], ['2026-00', { in: 1, out: 1 }], ['202610', { in: 1, out: 1 }], ['2999-01', { in: 1, out: 1 }]]) {
    assert.equal((await c.put('/api/finance/flow/' + month, body)).status, 400, month + ' ' + JSON.stringify(body));
  }
  assert.equal((await c.del('/api/finance/flow/2026-09')).status, 200);
  assert.equal((await c.del('/api/finance/flow/2026-09')).status, 404);
  assert.deepEqual(Object.keys((await book(c)).flow), ['2026-10']);
});

test('finance: writes from another site are refused', async function () {
  const c = await signedIn();
  const res = await c.call('POST', '/api/finance/accounts', { name: 'X', kind: 'asset' }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.deepEqual((await book(c)).accounts, []);
});

test('export: the whole ledger and the watchlist in one file', async function () {
  const c = await signedIn();
  const a = (await c.post('/api/finance/accounts', { name: 'Checking', kind: 'asset', balance: 100000, date: today() })).json.account.id;
  await c.put('/api/finance/flow/2026-10', { in: 5, out: 3 });
  const out = await c.get('/api/finance/export');
  assert.match(out.headers['content-disposition'], /attachment; filename="finances-\d{4}-\d\d-\d\d\.json"/);
  assert.equal(out.json.accounts[0].id, a);
  assert.deepEqual(out.json.accounts[0].history, [[today(), 100000]]);
  assert.deepEqual(out.json.flow, { '2026-10': { in: 5, out: 3 } });
  assert.deepEqual(out.json.watchlist.map((w) => w.symbol), ['BA', 'GOOGL', 'SPCX', 'LUNR']);
});

/* ------------------------------------------------------------------- Sums */

const acct = (kind, history) => ({ kind: kind, history: history, closed: false });

test('balance sheet: own − owe = yours, with each balance carried forward', function () {
  const accounts = [
    acct('asset', [['2026-01-01', 1000], ['2026-03-01', 1500]]),
    acct('asset', [['2026-02-01', 400]]),
    acct('liability', [['2026-01-15', 700], ['2026-03-01', 600]]),
    acct('asset', [])
  ];
  assert.deepEqual(timeline(accounts), [
    { date: '2026-01-01', own: 1400, owe: 700, yours: 700 },
    { date: '2026-01-15', own: 1400, owe: 700, yours: 700 },
    { date: '2026-02-01', own: 1400, owe: 700, yours: 700 },
    { date: '2026-03-01', own: 1900, owe: 600, yours: 1300 }
  ]);
  assert.deepEqual(totalsAt(accounts, '2026-02-15'), { date: '2026-02-15', own: 1400, owe: 700, yours: 700 });
  assert.equal(balanceAt(accounts[0].history, '2026-02-28'), 1000);
  assert.equal(balanceAt(accounts[3].history, '2026-02-28'), null, 'nothing recorded is not the same as zero');
  assert.deepEqual(timeline([]), []);
});

test('balance sheet: an account written down late did not appear from nowhere', function () {
  // Checking tracked since October; a loan that has existed for years first entered in November.
  const accounts = [acct('asset', [['2026-10-01', 300000], ['2026-11-12', 412055]]), acct('liability', [['2026-11-12', 2100000]])];
  const t = timeline(accounts);
  assert.deepEqual(t.map((p) => p.owe), [2100000, 2100000], 'the loan is not counted as zero before it was first recorded');
  assert.equal(changeOver(t, 30).delta, 112055, 'so the change is what actually changed');
  assert.equal(balanceAt(accounts[1].history, '2020-01-01'), 2100000);
  // An account that really was opened later says so with a zero.
  const opened = [acct('asset', [['2026-06-01', 0], ['2026-09-01', 5000]])];
  assert.deepEqual(timeline(opened).map((p) => p.own), [0, 5000]);
  assert.equal(totalsAt(opened, '2026-01-01').own, 0);
});

test('balance sheet: owing more than is owned comes out negative, not clamped', function () {
  const t = timeline([acct('asset', [['2026-01-01', 500]]), acct('liability', [['2026-01-01', 2500]])]);
  assert.equal(t[0].yours, -2000);
});

test('balance sheet: a window starts at its edge with the values carried in', function () {
  const points = timeline([acct('asset', [['2026-01-01', 100], ['2026-06-01', 300], ['2026-09-01', 500]])]);
  assert.deepEqual(clip(points, '2026-04-01').map((p) => [p.date, p.own]), [['2026-04-01', 100], ['2026-06-01', 300], ['2026-09-01', 500]]);
  assert.deepEqual(clip(points, '2026-06-01').map((p) => p.date), ['2026-06-01', '2026-09-01']);
  assert.deepEqual(clip(points, '2025-01-01').map((p) => p.date), ['2026-01-01', '2026-06-01', '2026-09-01']);
  assert.equal(clip(points, null), points);
});

test('balance sheet: change is measured against a point a month back, or the start', function () {
  const points = timeline([acct('asset', [['2026-08-01', 100], ['2026-10-05', 300], ['2026-11-10', 450]])]);
  assert.deepEqual(changeOver(points, 30), { from: '2026-10-05', to: '2026-11-10', delta: 150 });
  assert.deepEqual(changeOver(points.slice(1), 365), { from: '2026-10-05', to: '2026-11-10', delta: 150 });
  assert.equal(changeOver(points.slice(2), 30), null);
});

test('balance sheet: accounts not updated lately are named, closed ones are not', function () {
  const accounts = [
    Object.assign(acct('asset', [['2026-11-01', 1]]), { name: 'fresh' }),
    Object.assign(acct('asset', [['2026-09-01', 1]]), { name: 'old' }),
    Object.assign(acct('asset', []), { name: 'never' }),
    Object.assign(acct('asset', [['2025-01-01', 1]]), { name: 'closed', closed: true })
  ];
  assert.deepEqual(staleAccounts(accounts, '2026-11-12', 35).map((a) => a.name), ['old', 'never']);
});

test('cash flow: months run consecutively, a skipped month stays as a gap', function () {
  const flow = { '2026-08': { in: 500, out: 300 }, '2026-10': { in: 600, out: 700 } };
  assert.deepEqual(flowMonths(flow), [
    { month: '2026-08', in: 500, out: 300, net: 200, recorded: true, source: 'typed', partial: false },
    { month: '2026-09', in: 0, out: 0, net: 0, recorded: false },
    { month: '2026-10', in: 600, out: 700, net: -100, recorded: true, source: 'typed', partial: false }
  ]);
  assert.deepEqual(flowMonths(flow, 2).map((m) => m.month), ['2026-09', '2026-10']);
  assert.deepEqual(flowMonths(flow, 12, '2026-12').map((m) => m.month), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(flowMonths({}), []);
  assert.deepEqual(flowMonths({ '2025-12': { in: 1, out: 1 }, '2026-01': { in: 1, out: 1 } }).map((m) => m.month), ['2025-12', '2026-01']);
});

test('cash flow: a month typed by hand stands over the one worked out from linked accounts', function () {
  const merged = mergeFlow({ '2026-10': { in: 600, out: 700 } }, { '2026-09': { in: 100, out: 50, count: 4, partial: true }, '2026-10': { in: 1, out: 2, count: 2 } });
  assert.deepEqual(merged, { '2026-09': { in: 100, out: 50, source: 'linked', partial: true }, '2026-10': { in: 600, out: 700, source: 'typed', partial: false } });
  assert.deepEqual(flowMonths(merged).map((m) => [m.month, m.source, m.partial, m.net]), [['2026-09', 'linked', true, 50], ['2026-10', 'typed', false, -100]]);
  assert.deepEqual(mergeFlow({}, undefined), {});
});

test('cash flow: savings rate is the share of income kept', function () {
  assert.equal(savingsRate({ in: 1000, out: 750 }), 0.25);
  assert.equal(savingsRate({ in: 1000, out: 1200 }), -0.2);
  assert.equal(savingsRate({ in: 0, out: 50 }), null);
});

/* ----------------------------------------------------------------- Market */

const quarter = (end, eps) => ({ end: end, reported: null, eps: eps, est: null });

test('valuation: market cap is price × shares, P/E is price ÷ four quarters of earnings', function () {
  // Boeing's last four reported quarters as of November 2026: three losses and one very large gain.
  const boeing = {
    symbol: 'BA',
    name: 'Boeing',
    daily: { bars: [['2026-11-10', 200], ['2026-11-11', 215.5]] },
    earnings: { quarters: [quarter('2026-09-30', -0.34), quarter('2026-06-30', -0.76), quarter('2026-03-31', -0.2), quarter('2025-12-31', 9.92), quarter('2025-09-30', -7.47)] },
    shares: { value: 754e6, as_of: '2026-09-30' }
  };
  const v = valuation(boeing);
  assert.equal(v.price, 215.5);
  assert.equal(v.asOf, '2026-11-11');
  assert.equal(v.change, 15.5);
  assert.equal(v.pct, 0.0775);
  assert.equal(v.cap, 215.5 * 754e6);
  assert.ok(Math.abs(v.eps - 8.62) < 1e-9);
  assert.ok(Math.abs(v.pe - 25) < 1e-9);
  assert.equal(v.peWhy, null);
  assert.deepEqual(v.quarters.map((q) => q.eps), [9.92, -0.2, -0.76, -0.34], 'the four quarters, oldest first, for the small chart');
});

test('valuation: no P/E without earnings, and the reason is kept', function () {
  const base = { symbol: 'X', name: 'X', daily: { bars: [['2026-11-11', 12.18]] }, shares: { value: 162172470, as_of: '2026-06-30' } };
  const loss = valuation(Object.assign({}, base, { earnings: { quarters: [quarter('a', -0.1), quarter('b', -0.2), quarter('c', 0.05), quarter('d', -0.3)] } }));
  assert.deepEqual([loss.pe, loss.peWhy], [null, 'loss']);
  assert.ok(Math.abs(loss.eps + 0.55) < 1e-9);
  const young = valuation(Object.assign({}, base, { earnings: { quarters: [quarter('a', 0.4), quarter('b', 0.3)] } }));
  assert.deepEqual([young.pe, young.peWhy, young.eps], [null, 'short', null]);
  const blank = valuation(Object.assign({}, base, { earnings: null }));
  assert.deepEqual([blank.pe, blank.peWhy], [null, 'none']);
  assert.equal(blank.change, null, 'one bar is not enough for a day change');
  assert.equal(blank.cap, 12.18 * 162172470);
  const empty = valuation({ symbol: 'Y', name: 'Y', daily: null, earnings: null, shares: null });
  assert.deepEqual([empty.price, empty.cap, empty.pe, empty.peWhy], [null, null, null, 'none']);
  assert.equal(trailingEps([quarter('a', 1), quarter('b', 1), quarter('c', 1)]), null);
});

/* ------------------------------------------------------------------ Money */

test('money: what gets typed becomes whole cents', function () {
  assert.equal(parseMoney('$1,234.56'), 123456);
  assert.equal(parseMoney(' 1234 '), 123400);
  assert.equal(parseMoney('1.2k'), 120000);
  assert.equal(parseMoney('-50'), -5000);
  assert.equal(parseMoney('0'), 0);
  assert.equal(parseMoney('19.99'), 1999);
  assert.equal(parseMoney('0.1') + parseMoney('0.2'), 30);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney(null), null);
  for (const junk of ['abc', '12abc', '1,2,3x', '--5', '1.2.3', '$']) assert.ok(Number.isNaN(parseMoney(junk)) || parseMoney(junk) === null, junk);
  assert.ok(Number.isNaN(parseMoney('twelve')));
});

test('money: figures read the way a person writes them', function () {
  assert.equal(dollars(1248000), '$12,480');
  assert.equal(dollars(-501200), '−$5,012');
  assert.equal(dollars(123456, { cents: true }), '$1,234.56');
  assert.equal(dollars(150000, { sign: true }), '+$1,500');
  assert.equal(dollars(-20), '$0', 'twenty cents short does not print as minus zero');
  assert.equal(dollars(null), '—');
  assert.equal(compact(1290000), '$12.9K');
  assert.equal(compact(2000000), '$20K');
  assert.equal(compact(-1550000), '−$15.5K');
  assert.equal(compact(95000), '$950');
  assert.equal(big(1.523e12), '$1.52T');
  assert.equal(big(160.3e9), '$160.3B');
  assert.equal(percent(0.0313), '+3.1%');
  assert.equal(percent(-0.0234), '−2.3%');
  assert.equal(percent(0.0001), '0.0%');
  assert.equal(editable(123450), '1234.50');
  assert.equal(editable(120000), '1200');
});
