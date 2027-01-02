import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile, FileStore } from './support/harness.mjs';
import { startFakeSimpleFin, tx } from './support/fake-simplefin.mjs';
import * as bank from '../api/_lib/simplefin.js';
import * as fin from '../api/_lib/finance.js';
import { classify, totalsByMonth } from '../private/finance/lib/flow.js';

let sf;
test.before(async () => (sf = await startFakeSimpleFin()));
test.after(() => sf.stop());

const DAY = 86400 * 1000;
const NOON = Date.parse('2026-11-12T17:00:00Z'); // midday in New York
const epoch = (iso) => Math.floor(Date.parse(iso) / 1000);

function world(extra) {
  const c = {
    env: Object.assign({ SESSION_SECRET: 'test-secret-test-secret-test-secret-0123', SIMPLEFIN_ALLOW_ORIGIN: sf.origin }, extra || {}),
    store: new FileStore(),
    fetch: globalThis.fetch,
    time: NOON,
    now: () => c.time
  };
  sf.state.now = () => c.time;
  return c;
}

/** Checking, savings, a card and a brokerage, with a month of ordinary activity. */
function household() {
  sf.reset();
  sf.state.accounts = [
    {
      id: 'ACT-chk',
      name: 'TOTAL CHECKING (...1234)',
      balance: '4120.55',
      'balance-date': epoch('2026-11-12T11:00:00Z'),
      transactions: [
        tx('c1', '2026-10-30T15:00:00Z', '2605.10', 'Payroll'),
        tx('c2', '2026-11-02T15:00:00Z', '-1450.00', 'Rent'),
        tx('c3', '2026-11-03T15:00:00Z', '-500.00', 'Transfer to savings'),
        tx('c4', '2026-11-06T15:00:00Z', '-812.40', 'Card payment'),
        tx('c5', '2026-11-07T15:00:00Z', '-300.00', 'To brokerage'),
        tx('c6', '2026-11-09T15:00:00Z', '-410.00', 'Student loan payment')
      ]
    },
    { id: 'ACT-sav', name: 'Savings', balance: '12060.00', 'balance-date': epoch('2026-11-12T11:00:00Z'), transactions: [tx('s1', '2026-11-04T15:00:00Z', '500.00', 'Transfer from checking'), tx('s2', '2026-11-10T15:00:00Z', '31.07', 'Interest')] },
    {
      id: 'ACT-card',
      name: 'Sapphire Preferred',
      balance: '-640.25',
      'balance-date': epoch('2026-11-12T11:00:00Z'),
      transactions: [tx('k1', '2026-11-05T15:00:00Z', '-84.20', 'Groceries'), tx('k2', '2026-11-07T15:00:00Z', '812.40', 'Payment thank you'), tx('k3', '2026-11-08T15:00:00Z', '-15.99', 'Streaming')]
    },
    { id: 'ACT-brk', name: 'Individual Brokerage', balance: '14560.00', 'balance-date': epoch('2026-11-12T11:00:00Z'), holdings: [{ symbol: 'VTI' }], transactions: [tx('b1', '2026-11-09T15:00:00Z', '300.00', 'Deposit'), tx('b2', '2026-11-10T15:00:00Z', '12.50', 'Dividend')] }
  ];
}

const book = async (c) => fin.snapshot(c.store);
const named = async (c, name) => (await book(c)).accounts.find((a) => a.name === name);

/* ------------------------------------------------------------- The rules */

test('flow: transfers between your own accounts are neither income nor spending', function () {
  const accounts = new Map([
    ['chk', { kind: 'asset', type: 'cash' }],
    ['sav', { kind: 'asset', type: 'cash' }],
    ['card', { kind: 'liability', type: 'card' }],
    ['brk', { kind: 'asset', type: 'invested' }],
    ['loan', { kind: 'liability', type: 'loan' }]
  ]);
  const t = (key, src, date, cents, x) => ({ key, src, date, cents, x });
  const out = classify(
    [
      t('pay', 'chk', '2026-10-01', 260000),
      t('to-sav', 'chk', '2026-10-03', -50000),
      t('from-chk', 'sav', '2026-10-04', 50000),
      t('groceries', 'card', '2026-10-05', -4200),
      t('pay-card', 'chk', '2026-10-20', -80000),
      t('card-paid', 'card', '2026-10-21', 80000),
      t('to-brk', 'chk', '2026-10-25', -30000),
      t('brk-in', 'brk', '2026-10-26', 30000),
      t('dividend', 'brk', '2026-10-27', 1200),
      t('loan-pay', 'chk', '2026-10-28', -41000),
      t('loan-rcv', 'loan', '2026-10-28', 41000)
    ],
    accounts
  );
  const status = Object.fromEntries(out.map((x) => [x.key, x.status]));
  assert.deepEqual(status, {
    pay: 'in',
    'to-sav': 'transfer',
    'from-chk': 'transfer',
    groceries: 'out',
    'pay-card': 'transfer',
    'card-paid': 'transfer',
    'to-brk': 'transfer',
    'brk-in': 'transfer',
    dividend: 'outside',
    'loan-pay': 'out',
    'loan-rcv': 'outside'
  });
  assert.deepEqual(totalsByMonth(out), { '2026-10': { in: 260000, out: 45200, count: 3 } });
});

test('flow: a pair needs equal and opposite amounts, different accounts, and a few days at most', function () {
  const accounts = new Map([['a', { kind: 'asset', type: 'cash' }], ['b', { kind: 'asset', type: 'cash' }]]);
  const t = (key, src, date, cents, x) => ({ key, src, date, cents, x });
  const st = (list) => Object.fromEntries(classify(list, accounts).map((x) => [x.key, x.status]));
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100), t('2', 'b', '2026-10-05', 100)]), { 1: 'transfer', 2: 'transfer' }, 'four days apart');
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100), t('2', 'b', '2026-10-06', 100)]), { 1: 'out', 2: 'in' }, 'five is too far');
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100), t('2', 'a', '2026-10-01', 100)]), { 1: 'out', 2: 'in' }, 'a refund on the same account is not a transfer');
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100), t('2', 'b', '2026-10-01', 101)]), { 1: 'out', 2: 'in' });
  assert.deepEqual(st([t('1', 'a', '2026-10-31', -100), t('2', 'b', '2026-11-01', 100)]), { 1: 'transfer', 2: 'transfer' }, 'across a month end');
  // Two candidates: the nearer one is taken, and each is used once.
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100), t('2', 'b', '2026-10-04', 100), t('3', 'b', '2026-10-02', 100)]), { 1: 'transfer', 3: 'transfer', 2: 'in' });
  // Overruled by hand.
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100, 'count'), t('2', 'b', '2026-10-01', 100)]), { 1: 'out', 2: 'in' });
  assert.deepEqual(st([t('1', 'a', '2026-10-01', -100, 'skip'), t('2', 'b', '2026-10-01', 100)]), { 1: 'skipped', 2: 'in' });
  assert.deepEqual(st([t('1', 'gone', '2026-10-01', -100)]), { 1: 'outside' }, 'an account no longer tracked');
});

test('amounts: decimal strings become whole cents without passing through a float', function () {
  assert.equal(bank.toCents('113845.51'), 11384551);
  assert.equal(bank.toCents('-33293.43'), -3329343);
  assert.equal(bank.toCents('0.00'), 0);
  assert.equal(bank.toCents('-0.00'), 0);
  assert.equal(bank.toCents('12.3'), 1230);
  assert.equal(bank.toCents('5'), 500);
  assert.equal(bank.toCents('1.005'), 101);
  assert.equal(bank.toCents('0.1') + bank.toCents('0.2'), 30);
  for (const junk of ['abc', '', '1,000.00', '1e5', null, undefined, '12.3.4']) assert.equal(bank.toCents(junk), null, String(junk));
});

test('dates: a balance is filed under the day it was reported where the owner lives', function () {
  assert.equal(bank.localDate(Date.parse('2026-11-13T01:00:00Z'), 'America/New_York'), '2026-11-12');
  assert.equal(bank.localDate(Date.parse('2026-11-13T01:00:00Z'), 'Europe/Vienna'), '2026-11-13');
  assert.equal(bank.localDate(Date.parse('2026-07-01T03:59:00Z'), 'America/New_York'), '2026-06-30');
});

test('first guess at an account: by name, and by whether it is below zero', function () {
  assert.deepEqual(bank.guessKind('TOTAL CHECKING', 5000), { kind: 'asset', type: 'cash' });
  assert.deepEqual(bank.guessKind('Sapphire Preferred', -64025), { kind: 'liability', type: 'card' });
  assert.deepEqual(bank.guessKind('Freedom Credit Card', 0), { kind: 'liability', type: 'card' });
  assert.deepEqual(bank.guessKind('Auto Loan', 880000), { kind: 'liability', type: 'loan' });
  assert.deepEqual(bank.guessKind('Roth IRA', 100), { kind: 'asset', type: 'retirement' });
  assert.deepEqual(bank.guessKind('401(k) Plan', 100), { kind: 'asset', type: 'retirement' });
  assert.deepEqual(bank.guessKind('Individual', 100, true), { kind: 'asset', type: 'invested' });
  assert.deepEqual(bank.guessKind('Premier Savings', 100, true), { kind: 'asset', type: 'cash' }, 'a savings account stays cash even if the bank lists holdings in it');
});

/* ------------------------------------------------------------ Connecting */

test('connect: only a real SimpleFIN token is followed, and only to SimpleFIN', async function () {
  household();
  const c = world();
  const b64 = (s) => Buffer.from(s).toString('base64');
  const bad = ['', 'not a token', b64('hello'), b64('https://evil.example/simplefin/claim/x'), b64('http://bridge.simplefin.org/simplefin/claim/x'), b64('https://simplefin.org.evil.example/claim/x'), b64('https://notsimplefin.org/claim/x'), b64('file:///etc/passwd'), 'x'.repeat(2000)];
  let asked = 0;
  const spy = Object.assign({}, c, { fetch: (...a) => (asked++, c.fetch(...a)) });
  for (const token of bad) await assert.rejects(bank.connect(spy, { token }), (e) => e.status === 400 && /not a SimpleFIN setup token/.test(e.message), token.slice(0, 30));
  assert.equal(asked, 0, 'nothing was requested for a bad token');
  assert.equal(sf.state.calls.length, 0);
  assert.equal((await bank.summary(c)).link.connected, false);
});

test('connect: accounts arrive with balances, transactions and a first guess at each', async function () {
  household();
  const c = world();
  const out = await bank.connect(c, { token: sf.token(), tz: 'America/New_York' });
  assert.deepEqual({ ran: out.ran, ok: out.ok, accounts: out.accounts }, { ran: true, ok: true, accounts: 4 });
  assert.deepEqual(out.created, ['TOTAL CHECKING (...1234)', 'Savings', 'Sapphire Preferred', 'Individual Brokerage']);

  const b = await book(c);
  assert.deepEqual(
    b.accounts.map((a) => [a.name, a.kind, a.type, a.history]),
    [
      ['TOTAL CHECKING (...1234)', 'asset', 'cash', [['2026-11-12', 412055]]],
      ['Savings', 'asset', 'cash', [['2026-11-12', 1206000]]],
      ['Sapphire Preferred', 'liability', 'card', [['2026-11-12', 64025]]],
      ['Individual Brokerage', 'asset', 'invested', [['2026-11-12', 1456000]]]
    ]
  );
  assert.deepEqual(b.accounts[0].source, { provider: 'simplefin', key: 'CON-1|ACT-chk', conn: 'First Bank' });
  assert.deepEqual(b.accounts[2].source, { provider: 'simplefin', key: 'CON-1|ACT-card', conn: 'First Bank', signs: 'set', invert: false });

  const s = await bank.summary(c);
  assert.equal(s.link.connected, true);
  assert.deepEqual(s.link.connections, [{ id: 'CON-1', name: 'First Bank' }]);
  assert.equal(s.link.last_sync.ok, true);
  // October: pay arrived. November: rent, the loan payment, card spending and interest; the three transfers are not counted.
  assert.deepEqual(s.auto, { '2026-10': { in: 260510, out: 0, count: 1 }, '2026-11': { in: 3107, out: 145000 + 41000 + 8420 + 1599, count: 5 } });

  const asked = sf.requests();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].query.version, '2');
  assert.equal(Number(asked[0].query['start-date']), Math.floor((NOON - 89 * DAY) / 1000), 'the first sync reaches back as far as one request may');
});

test('connect: the access URL is stored encrypted and never shown', async function () {
  household();
  const file = await tempDataFile();
  const c = Object.assign(world(), { store: new FileStore(file) });
  await bank.connect(c, { token: sf.token() });
  const fs = await import('node:fs');
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('secret-pass'), 'the password in the access URL is not in the database in the clear');
  assert.ok(!JSON.stringify(await bank.summary(c)).includes('secret-pass'));
  assert.ok(!JSON.stringify(await bank.exportData(c)).includes('secret-pass'));
  assert.match(JSON.parse(JSON.parse(raw).kv['fin:link'].v).sealed, /^s1\./);
});

test('connect: a token works once, and a refused one is explained', async function () {
  household();
  const c = world();
  const token = sf.token();
  await bank.connect(c, { token });
  await assert.rejects(bank.connect(c, { token: sf.token() }), (e) => e.status === 409);
  await bank.disconnect(c);
  await assert.rejects(bank.connect(c, { token }), (e) => e.status === 400 && /used already/.test(e.message) && /disable it/.test(e.message));
  assert.equal((await bank.summary(c)).link.connected, false);
});

/* --------------------------------------------------------------- Syncing */

test('sync: running it again changes nothing; a new day adds a point, not an account', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const before = JSON.stringify([await book(c), (await bank.summary(c)).auto, await bank.exportData(c)]);
  for (let i = 0; i < 3; i++) await bank.sync(c, { force: true });
  assert.equal(JSON.stringify([await book(c), (await bank.summary(c)).auto, await bank.exportData(c)]), before);
  assert.equal((await bank.exportData(c)).transactions.length, 13);

  c.time += DAY;
  sf.state.accounts[0].balance = '3900.00';
  sf.state.accounts[0]['balance-date'] = Math.floor(c.time / 1000);
  sf.state.accounts[0].transactions.push(tx('c7', '2026-11-13T15:00:00Z', '-220.55', 'Utilities'));
  const out = await bank.sync(c, {});
  assert.deepEqual(out.created, []);
  const b = await book(c);
  assert.equal(b.accounts.length, 4);
  assert.deepEqual(b.accounts[0].history, [['2026-11-12', 412055], ['2026-11-13', 390000]]);
  assert.equal((await bank.summary(c)).auto['2026-11'].out, 145000 + 41000 + 8420 + 1599 + 22055);
});

test('sync: later requests overlap the last week instead of asking for everything again', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  c.time += 3 * DAY;
  await bank.sync(c, {});
  const asked = sf.requests();
  assert.equal(Number(asked[1].query['start-date']), Math.floor((NOON - 7 * DAY) / 1000));
  // After a long gap it never asks for more than one request may hold.
  c.time += 200 * DAY;
  await bank.sync(c, {});
  assert.equal(Number(sf.requests()[2].query['start-date']), Math.floor((c.time - 89 * DAY) / 1000));
});

test('sync: paced for a service that expects about one request an hour', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  assert.deepEqual(await bank.sync(c, {}), { ran: false, why: 'recent' });
  c.time += 10 * 60 * 1000;
  assert.deepEqual(await bank.sync(c, {}), { ran: false, why: 'recent' });
  assert.equal(sf.requests().length, 1);
  c.time += 6 * 60 * 1000;
  assert.equal((await bank.sync(c, {})).ran, true);
  // Asked for by hand, it goes straight away, up to a daily ceiling below the service's own.
  for (let i = 0; i < bank.DAY_CAP - 2; i++) assert.equal((await bank.sync(c, { force: true })).ran, true);
  assert.equal(sf.requests().length, bank.DAY_CAP);
  await assert.rejects(bank.sync(c, { force: true }), (e) => e.status === 429);
  c.time += 16 * 60 * 1000;
  assert.deepEqual(await bank.sync(c, {}), { ran: false, why: 'quota' });
  assert.equal(sf.requests().length, bank.DAY_CAP);
  c.time += DAY;
  assert.equal((await bank.sync(c, {})).ran, true);
});

test('sync: two at once make one request', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const n = sf.requests().length;
  const out = await Promise.all([bank.sync(c, { force: true }), bank.sync(c, { force: true })]);
  assert.equal(sf.requests().length, n + 1);
  assert.deepEqual(out.map((o) => o.ran).sort(), [false, true]);
});

test('sync: balances are filed under the owner’s day, and never under tomorrow', async function () {
  household();
  const c = world();
  sf.state.accounts[0]['balance-date'] = epoch('2026-11-12T03:30:00Z'); // still the 11th in New York
  sf.state.accounts[1]['balance-date'] = epoch('2026-11-13T12:00:00Z'); // a bank whose clock runs ahead: tomorrow, by the owner's calendar
  sf.state.accounts[2]['balance-date'] = 0;
  await bank.connect(c, { token: sf.token(), tz: 'America/New_York' });
  const b = await book(c);
  assert.equal(b.accounts[0].history[0][0], '2026-11-11');
  assert.equal(b.accounts[1].history[0][0], '2026-11-12', 'a date ahead of today is filed under today');
  assert.equal(b.accounts[2].history[0][0], '2026-11-12', 'no date at all means now');
  // A browser in another zone sees it as its own day; a nonsense zone is ignored.
  const vienna = world();
  sf.state.accounts[0]['balance-date'] = epoch('2026-11-11T23:30:00Z');
  await bank.connect(vienna, { token: sf.token(), tz: 'Europe/Vienna' });
  assert.equal((await book(vienna)).accounts[0].history[0][0], '2026-11-12');
  const odd = world();
  await bank.connect(odd, { token: sf.token(), tz: 'Mars/Olympus' });
  assert.equal((await book(odd)).accounts[0].history[0][0], '2026-11-11');
});

test('sync: pending and undated transactions are left for when they post', async function () {
  household();
  sf.state.accounts[0].transactions.push(tx('p1', '2026-11-11T15:00:00Z', '-77.00', 'Pending coffee', { pending: true }), Object.assign(tx('p2', '2026-11-11T15:00:00Z', '-5.00', 'No date'), { posted: 0 }), Object.assign(tx('p3', '2026-11-11T15:00:00Z', 'n/a', 'No amount')));
  const c = world();
  await bank.connect(c, { token: sf.token() });
  assert.ok(!(await bank.exportData(c)).transactions.some((t) => /^CON-1\|ACT-chk\|p/.test(t.key)));
  assert.equal(sf.requests()[0].query.pending, undefined, 'they are not asked for');
  // And if a bank sends them anyway, they are still not taken.
  sf.state.careless = true;
  await bank.sync(c, { force: true });
  const kept = (await bank.exportData(c)).transactions;
  assert.ok(!kept.some((t) => /^CON-1\|ACT-chk\|p/.test(t.key)));
  assert.equal(kept.length, 13);
});

test('sync: a card whose bank reports debt as a positive number is read the right way round', async function () {
  household();
  // The same card as the household's, reported by a bank that uses the opposite signs.
  sf.state.accounts[2] = { id: 'ACT-card', name: 'Sapphire Preferred', balance: '640.25', 'balance-date': epoch('2026-11-12T11:00:00Z'), transactions: [tx('k1', '2026-11-05T15:00:00Z', '84.20', 'Groceries'), tx('k2', '2026-11-07T15:00:00Z', '-812.40', 'Payment thank you'), tx('k3', '2026-11-08T15:00:00Z', '15.99', 'Streaming')] };
  const c = world();
  await bank.connect(c, { token: sf.token() });
  // Nothing in its name or its sign says "card", so the first guess is wrong: it looks like money owned.
  let card = await named(c, 'Sapphire Preferred');
  assert.deepEqual([card.kind, card.source.invert], ['asset', undefined]);
  assert.notDeepEqual((await bank.summary(c)).auto['2026-11'], { in: 3107, out: 145000 + 41000 + 8420 + 1599, count: 5 });

  // The owner moves it to the "owe" side, which is all it takes.
  await fin.patchAccount(c.store, card.id, { kind: 'liability' });
  await bank.reconsider(c, card.id);
  card = await named(c, 'Sapphire Preferred');
  assert.deepEqual([card.kind, card.type, card.source.invert, card.history], ['liability', 'card', true, [['2026-11-12', 64025]]]);
  assert.deepEqual((await bank.summary(c)).auto['2026-11'], { in: 3107, out: 145000 + 41000 + 8420 + 1599, count: 5 }, 'identical to the same card reported with negative debt');

  // Paid down past zero, it does not flip, and syncing again changes nothing.
  sf.state.accounts[2].balance = '-20.00';
  await bank.sync(c, { force: true });
  assert.equal((await named(c, 'Sapphire Preferred')).source.invert, true);
  assert.equal((await bank.summary(c)).auto['2026-11'].out, 145000 + 41000 + 8420 + 1599);

  // Moved back, it is read as the bank wrote it again.
  await fin.patchAccount(c.store, card.id, { kind: 'asset' });
  await bank.reconsider(c, card.id);
  assert.equal((await named(c, 'Sapphire Preferred')).source.invert, undefined);

  // A card named as one is recognised from the start, whichever way its bank writes it.
  sf.state.accounts[2] = Object.assign({}, sf.state.accounts[2], { id: 'ACT-card2', name: 'Freedom Credit Card', balance: '640.25' });
  const d = world();
  await bank.connect(d, { token: sf.token() });
  const freedom = await named(d, 'Freedom Credit Card');
  assert.deepEqual([freedom.kind, freedom.source.invert], ['liability', true]);
  assert.deepEqual((await bank.summary(d)).auto['2026-11'], { in: 3107, out: 145000 + 41000 + 8420 + 1599, count: 5 });
});

test('sync: accounts that cannot be added to a dollar total are left out, and said so', async function () {
  household();
  sf.state.accounts.push({ id: 'ACT-eur', name: 'Euro account', currency: 'EUR', balance: '900.00', 'balance-date': epoch('2026-11-12T11:00:00Z') }, { id: 'ACT-miles', name: 'Miles', currency: 'https://airline.example/miles', balance: '52000', 'balance-date': 1 }, { id: 'ACT-odd', name: 'Odd', balance: 'unavailable', 'balance-date': 1 });
  const c = world();
  await bank.connect(c, { token: sf.token() });
  assert.equal((await book(c)).accounts.length, 4);
  assert.deepEqual((await bank.summary(c)).link.last_sync.errors.map((e) => e.msg), ['Euro account is not in US dollars and was left out.', 'Miles is not in US dollars and was left out.', 'Odd came back without a balance.']);
});

test('sync: what the bank says is wrong is passed on; notes for the programmer are not', async function () {
  household();
  sf.state.errlist = [{ code: 'con.auth', msg: 'Authentication required for First Bank - Me ' + 'x'.repeat(400), conn_id: 'CON-1' }, { code: 'gen.api', msg: 'Requested date range exceeds limit of 90 days and was capped.' }];
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const errors = (await bank.summary(c)).link.last_sync.errors;
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, 'con.auth');
  assert.equal(errors[0].msg.length, 200);
});

test('sync: when it cannot get through, what is here stays and the reason is kept', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const before = JSON.stringify(await book(c));
  for (const [setup, problem] of [[() => (sf.state.status = 402), 'payment'], [() => (sf.state.status = 500), 'network'], [() => (sf.state.down = true), 'network'], [() => sf.state.logins.clear(), 'revoked']]) {
    sf.state.status = 200;
    sf.state.down = false;
    setup();
    const out = await bank.sync(c, { force: true });
    assert.deepEqual([out.ran, out.ok, out.problem], [true, false, problem]);
    assert.equal((await bank.summary(c)).link.last_sync.problem, problem);
    assert.equal(JSON.stringify(await book(c)), before);
  }
});

test('sync: if the site’s secret changes the access URL is unreadable, and that is reported rather than guessed around', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const n = sf.requests().length;
  c.env.SESSION_SECRET = 'another-secret-another-secret-another-0123';
  const out = await bank.sync(c, { force: true });
  assert.deepEqual([out.ok, out.problem], [false, 'revoked']);
  assert.equal(sf.requests().length, n);
});

/* --------------------------------------------------- Not counting twice */

test('deleting a linked account sticks; it can be brought back on purpose', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const savings = await named(c, 'Savings');
  await fin.deleteAccount(c.store, savings.id);
  await bank.forget(c, savings);
  assert.deepEqual((await bank.summary(c)).link.skipped, [{ key: 'CON-1|ACT-sav', name: 'Savings' }]);
  // With savings no longer tracked, the $500 sent there has nowhere to land: it now counts as money out.
  assert.equal((await bank.summary(c)).auto['2026-11'].out, 145000 + 41000 + 8420 + 1599 + 50000);

  await bank.sync(c, { force: true });
  await bank.sync(c, { force: true });
  assert.deepEqual((await book(c)).accounts.map((a) => a.name), ['TOTAL CHECKING (...1234)', 'Sapphire Preferred', 'Individual Brokerage']);

  assert.equal(await bank.restore(c, 'CON-1|ACT-sav'), true);
  assert.equal(await bank.restore(c, 'CON-1|ACT-sav'), false);
  await bank.sync(c, { force: true });
  assert.equal((await book(c)).accounts.length, 4);
  assert.equal((await bank.summary(c)).auto['2026-11'].out, 145000 + 41000 + 8420 + 1599);
});

test('a linked account that was already being tracked by hand becomes one account, not two', async function () {
  household();
  const c = world();
  const mine = await fin.createAccount(c.store, { name: 'Checking', kind: 'asset', type: 'cash', balance: 300000, date: '2026-09-01' });
  await fin.setBalances(c.store, { date: '2026-11-12', balances: { [mine.id]: 410000 } });
  await bank.connect(c, { token: sf.token() });
  assert.equal((await book(c)).accounts.length, 5, 'the feed cannot know they are the same; until told, both are there');

  const linked = await named(c, 'TOTAL CHECKING (...1234)');
  await assert.rejects(bank.absorb(c, mine.id, linked.id), (e) => e.status === 400, 'only a hand-kept account folds into a linked one');
  await assert.rejects(bank.absorb(c, linked.id, (await named(c, 'Savings')).id), (e) => e.status === 400);
  assert.equal(await bank.absorb(c, linked.id, 'a_missing'), null);

  const merged = await bank.absorb(c, linked.id, mine.id);
  assert.deepEqual([merged.name, merged.id, merged.source.key], ['Checking', linked.id, 'CON-1|ACT-chk']);
  const b = await book(c);
  assert.equal(b.accounts.length, 4);
  assert.deepEqual(b.accounts.find((a) => a.name === 'Checking').history, [['2026-09-01', 300000], ['2026-11-12', 412055]], 'the hand-kept history, with the bank’s figure where both had one');
  assert.equal(await c.store.get('fin:hist:' + mine.id), null);

  await bank.sync(c, { force: true });
  assert.equal((await book(c)).accounts.length, 4, 'and the next sync updates it rather than adding it again');
  assert.equal((await bank.summary(c)).auto['2026-11'].out, 145000 + 41000 + 8420 + 1599);
});

test('disconnecting keeps everything; reconnecting picks the same accounts up again', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const before = (await book(c)).accounts.map((a) => a.id);
  assert.equal(await bank.disconnect(c), true);
  assert.equal(await bank.disconnect(c), false);
  const s = await bank.summary(c);
  assert.deepEqual([s.link.connected, s.link.last_sync, s.link.connections], [false, null, []]);
  assert.equal(JSON.parse(await c.store.get('fin:link')).sealed, undefined);
  await assert.rejects(bank.sync(c, { force: true }), (e) => e.status === 409);
  assert.equal((await book(c)).accounts.length, 4);
  assert.equal(Object.keys(s.auto).length, 2);

  await bank.connect(c, { token: sf.token() });
  assert.deepEqual((await book(c)).accounts.map((a) => a.id), before);
});

test('one transaction can be overruled, and the choice survives the next sync', async function () {
  household();
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const base = 145000 + 41000 + 8420 + 1599;
  let rows = await bank.monthDetail(c, '2026-11');
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.find((r) => r.text === 'Rent'), { key: 'CON-1|ACT-chk|c2', date: '2026-11-02', cents: -145000, text: 'Rent', payee: null, account: 'TOTAL CHECKING (...1234)', status: 'out', x: null });
  assert.equal(rows.find((r) => r.text === 'Card payment').status, 'transfer');
  assert.equal(rows.find((r) => r.text === 'Dividend').status, 'outside');
  assert.ok(rows[0].date >= rows[rows.length - 1].date, 'newest first');

  rows = await bank.overrule(c, '2026-11', { key: 'CON-1|ACT-chk|c2', x: 'skip' });
  assert.equal(rows.find((r) => r.text === 'Rent').status, 'skipped');
  assert.equal((await bank.summary(c)).auto['2026-11'].out, base - 145000);
  // The brokerage deposit was really a gift to someone else: count it.
  await bank.overrule(c, '2026-11', { key: 'CON-1|ACT-chk|c5', x: 'count' });
  assert.equal((await bank.summary(c)).auto['2026-11'].out, base - 145000 + 30000);

  await bank.sync(c, { force: true });
  assert.equal((await bank.summary(c)).auto['2026-11'].out, base - 145000 + 30000);

  await bank.overrule(c, '2026-11', { key: 'CON-1|ACT-chk|c2', x: null });
  await bank.overrule(c, '2026-11', { key: 'CON-1|ACT-chk|c5', x: null });
  assert.equal((await bank.summary(c)).auto['2026-11'].out, base);
  await assert.rejects(bank.overrule(c, '2026-11', { key: 'nope', x: 'skip' }), (e) => e.status === 404);
  await assert.rejects(bank.overrule(c, '2026-11', { key: 'CON-1|ACT-chk|c2', x: 'double' }), (e) => e.status === 400);
  await assert.rejects(bank.overrule(c, '2026-11', { key: '__proto__', x: 'skip' }), (e) => e.status === 404);
});

test('the month the feed starts in is marked as partial', async function () {
  household();
  sf.state.accounts[0].transactions.unshift(tx('c0', '2026-08-20T15:00:00Z', '-40.00', 'August, after the feed begins'));
  const c = world();
  await bank.connect(c, { token: sf.token() });
  const s = await bank.summary(c);
  assert.equal(s.link.from, '2026-08-15');
  assert.deepEqual(s.auto['2026-08'], { in: 0, out: 4000, count: 1, partial: true });
  assert.equal(s.auto['2026-10'].partial, undefined);
});

/* ---------------------------------------------------------- Through HTTP */

async function site(extra) {
  const c = client(baseEnv(Object.assign({ MG_DATA_FILE: await tempDataFile(), SIMPLEFIN_ALLOW_ORIGIN: sf.origin, CRON_SECRET: 'cron-secret-cron-secret' }, extra || {})));
  await c.login();
  return c;
}

test('bank over HTTP: closed without a session', async function () {
  const c = client(baseEnv({ MG_DATA_FILE: await tempDataFile() }));
  for (const [method, path] of [['POST', '/api/finance/link'], ['POST', '/api/finance/link/sync'], ['DELETE', '/api/finance/link'], ['POST', '/api/finance/link/restore'], ['GET', '/api/finance/tx/2026-11'], ['PATCH', '/api/finance/tx/2026-11'], ['POST', '/api/finance/accounts/a_1/absorb']]) {
    assert.equal((await c.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {})).status, 401, method + ' ' + path);
  }
});

test('bank over HTTP: connect, see it in the ledger, change a side, delete, export', async function () {
  household();
  sf.state.now = null;
  for (const a of sf.state.accounts) a['balance-date'] = Math.floor(Date.now() / 1000);
  const c = await site();
  assert.deepEqual((await c.get('/api/finance')).json.link, { connected: false, connected_at: null, last_sync: null, connections: [], skipped: [], from: null, simplefin: false, plaid: { configured: false, sandbox: false, pending: false, filling: false, items: [] } });
  assert.equal((await c.post('/api/finance/link', { token: 'nonsense' })).status, 400);
  assert.equal((await c.post('/api/finance/link/sync', {})).status, 409);

  const made = await c.post('/api/finance/link', { token: sf.token(), tz: 'America/New_York' });
  assert.equal(made.status, 200);
  assert.equal(made.json.result.accounts, 4);
  const b = (await c.get('/api/finance')).json;
  assert.equal(b.link.connected, true);
  assert.equal(b.accounts.length, 4);
  assert.ok(Object.keys(b.auto).length >= 1);
  assert.ok(!JSON.stringify(b).includes('secret-pass'));
  assert.equal((await c.post('/api/finance/link/sync', {})).json.result.why, 'recent');

  // Calling the brokerage a cash account means its dividend is now income.
  const brk = b.accounts.find((a) => a.name === 'Individual Brokerage');
  const month = Object.keys(b.auto).sort().pop();
  const rows = (await c.get('/api/finance/tx/' + month)).json.transactions;
  assert.ok(rows.length > 0);
  await c.patch('/api/finance/accounts/' + brk.id, { type: 'cash' });
  const after = (await c.get('/api/finance')).json.auto;
  assert.equal(after['2026-11'].in, 3107 + 1250);

  // Deleting through the API is remembered.
  assert.equal((await c.del('/api/finance/accounts/' + brk.id)).status, 200);
  await c.post('/api/finance/link/sync', { force: true });
  const again = (await c.get('/api/finance')).json;
  assert.equal(again.accounts.length, 3);
  assert.deepEqual(again.link.skipped, [{ key: 'CON-1|ACT-brk', name: 'Individual Brokerage' }]);
  assert.equal((await c.post('/api/finance/link/restore', { key: 'CON-1|ACT-brk' })).status, 200);
  assert.equal((await c.post('/api/finance/link/restore', { key: 'CON-1|ACT-brk' })).status, 404);

  const exported = await c.get('/api/finance/export');
  assert.ok(exported.json.transactions.length >= 13);
  assert.ok(!exported.text.includes('secret-pass') && !exported.text.includes('sealed'));

  const over = await c.patch('/api/finance/tx/2026-11', { key: 'CON-1|ACT-chk|c2', x: 'skip' });
  assert.equal(over.json.transactions.find((r) => r.text === 'Rent').status, 'skipped');
  assert.equal((await c.del('/api/finance/link')).status, 200);
  assert.equal((await c.del('/api/finance/link')).status, 409);
  assert.equal((await c.get('/api/finance')).json.accounts.length, 3);
});

test('nightly job: syncs linked accounts, and says so when none are linked', async function () {
  household();
  sf.state.now = null;
  const c = await site();
  const none = await c.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' });
  assert.deepEqual(none.json.bank, { skipped: 'no accounts linked' });
  await c.post('/api/finance/link', { token: sf.token() });
  const n = sf.requests().length;
  const out = await c.get('/api/cron/sync', { authorization: 'Bearer cron-secret-cron-secret' });
  assert.deepEqual(out.json.bank, { ran: false, why: 'recent' }, 'not twice in a quarter of an hour, even from the nightly job');
  assert.equal(sf.requests().length, n);
});
