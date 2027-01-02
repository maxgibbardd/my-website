import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile, FileStore } from './support/harness.mjs';
import { startFakePlaid, account, ptx } from './support/fake-plaid.mjs';
import * as plaid from '../api/_lib/plaid.js';
import * as feeds from '../api/_lib/feeds.js';
import * as linked from '../api/_lib/linked.js';
import * as fin from '../api/_lib/finance.js';
import { mergeSpending } from '../private/finance/lib/linked-spending.js';
import { categoryOf, monthly, coverageOf } from '../private/finance/lib/spending.js';

let p;
test.before(async () => (p = await startFakePlaid()));
test.after(() => p.stop());

const NOON = Date.parse('2026-12-20T17:00:00Z');
const ORIGIN = 'https://site.test';

function world() {
  p.reset();
  const c = {
    env: { SESSION_SECRET: 'test-secret-test-secret-test-secret-0123', PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'shh', PLAID_API_BASE: p.origin },
    store: new FileStore(),
    fetch: globalThis.fetch,
    time: NOON,
    now: () => c.time
  };
  return c;
}

const chase = () => ({
  id: 'ins_1',
  name: 'Chase',
  accounts: [account('chk', 'TOTAL CHECKING', '1234', 'depository', 'checking', 4120.55), account('sav', 'SAVINGS', '5678', 'depository', 'savings', 12060), account('card', 'Sapphire', '9876', 'credit', 'credit card', 640.25)],
  transactions: [
    ptx('c1', 'chk', '2026-12-01', -2605.1, 'PAYROLL DIRECT DEP', 'INCOME_WAGES'),
    ptx('c2', 'chk', '2026-12-02', 1450, 'RENTCO WEB PMT', 'RENT_AND_UTILITIES_RENT'),
    ptx('c3', 'chk', '2026-12-03', 500, 'Transfer to SAV', 'TRANSFER_OUT_SAVINGS'),
    ptx('s1', 'sav', '2026-12-03', -500, 'Transfer from CHK', 'TRANSFER_IN_ACCOUNT_TRANSFER'),
    ptx('c4', 'chk', '2026-12-06', 812.4, 'CHASE CREDIT CRD AUTOPAY', 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
    ptx('k1', 'card', '2026-12-07', -812.4, 'AUTOMATIC PAYMENT - THANK', 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
    ptx('c5', 'chk', '2026-12-08', 88.12, 'PECO ENERGY AUTOPAY', 'RENT_AND_UTILITIES_GAS_AND_ELECTRICITY'),
    ptx('c6', 'chk', '2026-12-09', 40, 'Zelle payment to Sam', 'TRANSFER_OUT_ACCOUNT_TRANSFER'),
    ptx('c7', 'chk', '2026-12-09', 300, 'DISCOVER E-PAYMENT', 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
    ptx('k2', 'card', '2026-12-05', 84.2, 'GIANT 6062', 'FOOD_AND_DRINK_GROCERIES', { authorized_date: '2026-12-04' }),
    ptx('k3', 'card', '2026-12-10', 15.49, 'NETFLIX.COM', 'ENTERTAINMENT_TV_AND_MOVIES', { merchant_name: 'Netflix' }),
    ptx('k4', 'card', '2026-12-11', -20, 'AMAZON MKTPL', 'GENERAL_MERCHANDISE_ONLINE_MARKETPLACES'),
    ptx('k5', 'card', '2026-12-19', 9.99, 'NOT POSTED YET', null, { pending: true })
  ]
});

async function link(c, bank, input) {
  const { url } = await plaid.startLink(c, input || { kind: 'bank' }, ORIGIN);
  assert.ok(url.startsWith(p.origin));
  p.connect(bank);
  return plaid.finishLink(c, { tz: 'America/New_York' });
}

const book = async (c) => (await fin.snapshot(c.store)).accounts;
const named = async (c, name) => (await book(c)).find((a) => a.name === name);
const say = (list) => list.map((t) => t.t).sort();

test('plaid: the page asked for is read-only, reaches back two years, and comes back to Finances', async function () {
  const c = world();
  await plaid.startLink(c, { kind: 'bank' }, ORIGIN);
  const ask = p.state.calls[0].body;
  assert.deepEqual(ask.products, ['transactions']);
  assert.deepEqual(ask.transactions, { days_requested: 730 });
  assert.equal(ask.hosted_link.completion_redirect_uri, ORIGIN + '/private/finance/');
  assert.ok(ask.client_name.length <= 30);
  await plaid.startLink(c, { kind: 'invest' }, ORIGIN);
  assert.deepEqual(p.state.calls[1].body.products, ['investments']);
  const real = Object.assign(world(), { fetch: async () => new Response(JSON.stringify({ link_token: 'x', hosted_link_url: 'https://plaid.com.evil.example/hl' })) });
  delete real.env.PLAID_API_BASE;
  await assert.rejects(plaid.startLink(real, { kind: 'bank' }, ORIGIN), /did not hand back a page/);
});

test('plaid: connecting a bank brings in its accounts, balances and transactions, the right way round', async function () {
  const c = world();
  const out = await link(c, chase());
  assert.deepEqual([out.done, out.added, out.sync.ok, out.sync.accounts], [true, ['Chase'], true, 3]);
  const chk = await named(c, 'TOTAL CHECKING');
  const card = await named(c, 'Sapphire');
  assert.deepEqual([chk.kind, chk.type, chk.history], ['asset', 'cash', [['2026-12-20', 412055]]]);
  assert.deepEqual([card.kind, card.type, card.history], ['liability', 'card', [['2026-12-20', 64025]]], 'what is owed is positive');
  const { auto } = await feeds.summary(c);
  // In: pay. Out: rent, power, Zelle, the other bank's card, groceries, Netflix. The refund comes in.
  assert.equal(auto['2026-12'].in, 260510 + 2000);
  assert.equal(auto['2026-12'].out, 145000 + 8812 + 4000 + 30000 + 8420 + 1549);
  const all = await linked.allTransactions(c, await linked.readLink(c.store));
  assert.ok(!all.some((t) => /NOT POSTED/.test(t.text)), 'pending charges wait until they post');
});

test('plaid: tokens are encrypted at rest and never reach the page', async function () {
  const c = world();
  await link(c, chase());
  const stored = await c.store.get('fin:plaid');
  assert.ok(!stored.includes('access-sandbox'));
  const seen = JSON.stringify(await feeds.summary(c));
  assert.ok(!/access-|sealed|cursor|link-sandbox/.test(seen), seen);
});

test('plaid: spending takes what was spent and leaves out moves between your own pockets', async function () {
  const c = world();
  await link(c, chase());
  const s = await feeds.spending(c);
  assert.deepEqual(say(s.transactions), ['AMAZON MKTPL', 'GIANT 6062', 'NETFLIX.COM', 'PECO ENERGY AUTOPAY', 'RENTCO WEB PMT', 'Zelle payment to Sam']);
  assert.equal(s.transactions.find((t) => t.t === 'AMAZON MKTPL').n, -2000, 'a refund is spending in reverse');
  assert.equal(s.transactions.find((t) => t.t === 'GIANT 6062').d, '2026-12-04', 'filed by the day it was made');
  const m = mergeSpending({ cards: {}, imports: [], transactions: [] }, s);
  const cat = Object.fromEntries(m.transactions.map((t) => [t.desc, categoryOf(t, {})]));
  assert.equal(cat['PECO ENERGY AUTOPAY'], 'home', '"autopay" on a power bill is still spending');
  assert.equal(cat['RENTCO WEB PMT'], 'rent');
  assert.equal(cat['NETFLIX.COM'], 'subscriptions');
  assert.equal(monthly(m.transactions, {}, coverageOf(m.spans)).pop().total, 8420 + 1549 - 2000 + 8812 + 145000 + 4000);
});

test('plaid: a charge overruled by hand is respected, and survives the bank correcting it', async function () {
  const c = world();
  await link(c, chase());
  const list = await linked.monthDetail(c, '2026-12');
  await linked.overrule(c, '2026-12', { key: list.find((t) => t.text === 'GIANT 6062').key, x: 'skip' });
  assert.ok(!say((await feeds.spending(c)).transactions).includes('GIANT 6062'));
  p.item('Chase').log.push({ modified: ptx('k2', 'card', '2026-12-06', 85.2, 'GIANT 6062 PHILA', 'FOOD_AND_DRINK_GROCERIES') });
  await plaid.sync(c, { force: true });
  const now = (await linked.monthDetail(c, '2026-12')).filter((t) => /GIANT/.test(t.text));
  assert.deepEqual(now.map((t) => [t.cents, t.x, t.status]), [[-8520, 'skip', 'skipped']]);
});

test('plaid: later syncs ask only for changes; a charge can move month or be taken back', async function () {
  const c = world();
  await link(c, chase());
  const item = p.item('Chase');
  p.state.calls = [];
  item.log.push({ added: ptx('n1', 'card', '2026-12-19', 12, 'WAWA 99') }, { modified: ptx('k3', 'card', '2026-11-30', 15.49, 'NETFLIX.COM') }, { removed: { transaction_id: 'k4', account_id: 'card' } });
  await plaid.sync(c, { force: true });
  assert.equal(p.state.calls.find((x) => x.path === '/transactions/sync').body.cursor, 'c-13');
  const all = await linked.allTransactions(c, await linked.readLink(c.store));
  assert.equal(all.filter((t) => t.text === 'NETFLIX.COM').length, 1);
  assert.equal(all.find((t) => t.text === 'NETFLIX.COM').date, '2026-11-30');
  assert.ok(!all.some((t) => t.text === 'AMAZON MKTPL'));
  const before = all.length;
  await plaid.sync(c, { force: true });
  assert.equal((await linked.allTransactions(c, await linked.readLink(c.store))).length, before);
});

test('plaid: many pages, and data changing underneath them, still come out whole', async function () {
  const c = world();
  p.state.page = 5;
  await plaid.startLink(c, { kind: 'bank' }, ORIGIN);
  p.connect(chase());
  const real = c.fetch;
  let tripped = false;
  c.fetch = async function (url, init) {
    if (!tripped && String(url).endsWith('/accounts/get')) {
      tripped = true;
      p.item('Chase').mutate = 1;
    }
    return real(url, init);
  };
  const out = await plaid.finishLink(c, {});
  assert.equal(out.sync.ok, true);
  const syncs = p.state.calls.filter((x) => x.path === '/transactions/sync').map((x) => x.body.cursor || 'start');
  assert.deepEqual(syncs, ['start', 'c-5', 'start', 'c-5', 'c-10']);
  assert.equal((await linked.allTransactions(c, await linked.readLink(c.store))).length, 12);
});

test('plaid: a bank that wants a new sign-in says so, the rest carry on, and signing in again clears it', async function () {
  const c = world();
  await link(c, chase());
  await link(c, { id: 'ins_2', name: 'Fidelity', accounts: [account('ira', 'ROTH IRA', '4444', 'investment', 'roth', 9000.5), account('brk', 'Individual', '3333', 'investment', 'brokerage', 100)], transactions: [] }, { kind: 'invest' });
  assert.equal((await named(c, 'ROTH IRA')).type, 'retirement');
  assert.equal((await named(c, 'Individual')).type, 'invested');
  p.item('Chase').error = 'ITEM_LOGIN_REQUIRED';
  p.item('Fidelity').bank.accounts[1].balances.current = 150;
  c.time += 86400000;
  const out = await plaid.sync(c, { force: true });
  assert.deepEqual([out.ok, out.problem, out.bank], [false, 'login', 'Chase']);
  assert.deepEqual((await named(c, 'Individual')).history.pop(), ['2026-12-21', 15000]);

  const chaseItem = (await feeds.summary(c)).link.plaid.items.find((i) => i.name === 'Chase');
  assert.equal(chaseItem.problem, 'login');
  await plaid.startLink(c, { item: chaseItem.id }, ORIGIN);
  const ask = p.state.calls[p.state.calls.length - 1].body;
  assert.ok(ask.access_token && !ask.products, 'signing in again is the same connection, not a new one');
  p.item('Chase').error = null;
  p.signedInAgain();
  const back = await plaid.finishLink(c, {});
  assert.deepEqual([back.again, back.sync.ok], ['Chase', true]);
  assert.equal(p.state.items.size, 2);
});

test('plaid: leaving without connecting, not being finished yet, and nothing started', async function () {
  const c = world();
  assert.deepEqual(await plaid.finishLink(c), { done: false, waiting: false });
  await plaid.startLink(c, { kind: 'bank' }, ORIGIN);
  assert.deepEqual(await plaid.finishLink(c), { done: false, waiting: true });
  assert.equal((await feeds.summary(c)).link.plaid.pending, true);
  p.leave();
  assert.deepEqual(await plaid.finishLink(c), { done: true, cancelled: true });
  assert.equal((await feeds.summary(c)).link.plaid.pending, false);
  assert.deepEqual(await book(c), []);
});

test('plaid: linking the same bank twice does not count it twice', async function () {
  const c = world();
  await link(c, chase());
  const out = await link(c, chase());
  assert.deepEqual([out.added, out.already], [[], ['Chase']]);
  assert.equal((await book(c)).length, 3);
  assert.equal(p.state.items.size, 1, 'the second connection is ended at Plaid');
});

test('plaid: removing a bank ends its access and keeps the history; linking it again picks up where it was', async function () {
  const c = world();
  await link(c, chase());
  await fin.patchAccount(c.store, (await named(c, 'Sapphire')).id, { name: 'My card' });
  const id = (await feeds.summary(c)).link.plaid.items[0].id;
  assert.equal(await plaid.removeItem(c, id), true);
  assert.equal(p.state.items.size, 0);
  assert.equal((await book(c)).length, 3);
  assert.equal((await feeds.spending(c)).transactions.length, 6);

  const again = chase();
  again.accounts.forEach((a) => (a.account_id += '-new'));
  // This time the bank reaches back only to the 5th.
  again.transactions = again.transactions.filter((t) => t.date >= '2026-12-05').map((t) => Object.assign({}, t, { account_id: t.account_id + '-new', transaction_id: t.transaction_id + '-new' }));
  await link(c, again);
  assert.equal((await book(c)).length, 3, 'the same three accounts');
  assert.ok(await named(c, 'My card'), 'under the name given by hand');
  assert.deepEqual(say((await feeds.spending(c)).transactions), ['AMAZON MKTPL', 'GIANT 6062', 'NETFLIX.COM', 'PECO ENERGY AUTOPAY', 'RENTCO WEB PMT', 'Zelle payment to Sam'], 'nothing lost, nothing twice');
});

test('plaid: an account deleted here stays deleted', async function () {
  const c = world();
  await link(c, chase());
  const sav = await named(c, 'SAVINGS');
  await fin.deleteAccount(c.store, sav.id);
  await linked.forget(c, sav);
  await plaid.sync(c, { force: true });
  assert.equal(await named(c, 'SAVINGS'), undefined);
});

test('spending: a card both pasted and linked is one card, and no charge counts twice', function () {
  const pasted = {
    cards: { 'chase-9876': { name: 'Chase Sapphire ···9876' } },
    imports: [{ card: 'chase-9876', from: '2026-10-01', through: '2026-12-08' }],
    transactions: [{ key: 'a', card: 'chase-9876', date: '2026-12-04', cents: 8420, desc: 'GIANT 6062 PHILADELPHIA PA' }, { key: 'b', card: 'chase-9876', date: '2026-10-02', cents: 500, desc: 'WAWA' }]
  };
  const feed = {
    accounts: [{ id: 'x', name: 'Sapphire', mask: '9876', card: true, from: '2026-11-15', through: '2026-12-20' }, { id: 'y', name: 'Checking', mask: '1234', card: false, from: '2026-11-15', through: '2026-12-20' }],
    transactions: [
      { k: '1', c: 'x', d: '2026-12-06', n: 8420, t: 'GIANT 6062' },
      { k: '2', c: 'x', d: '2026-12-07', n: 8420, t: 'GIANT 6062' },
      { k: '3', c: 'x', d: '2026-12-15', n: 300, t: 'SEPTA' },
      { k: '4', c: 'y', d: '2026-12-04', n: 8420, t: 'ELECTRICIAN' }
    ]
  };
  const m = mergeSpending(pasted, feed);
  assert.deepEqual(m.transactions.map((t) => t.key).sort(), ['2', '3', '4', 'a', 'b'], 'one of the two linked groceries is the pasted one');
  assert.deepEqual(Object.keys(m.cards).sort(), ['chase-9876', 'y']);
  assert.ok(m.transactions.filter((t) => t.key === '3').every((t) => t.card === 'chase-9876'));
  assert.deepEqual(coverageOf(m.spans.filter((s) => s.card === 'chase-9876')), { from: '2026-10-01', through: '2026-12-20' });
});

test('plaid over HTTP: closed without a session, clear without keys, and whole with both', async function () {
  p.reset();
  const file = await tempDataFile();
  const bare = client(baseEnv({ MG_DATA_FILE: file }));
  assert.equal((await bare.post('/api/finance/plaid/start', { kind: 'bank' })).status, 401);
  await bare.login();
  const no = await bare.post('/api/finance/plaid/start', { kind: 'bank' });
  assert.equal(no.status, 409);
  assert.match(no.json.message, /PLAID_CLIENT_ID/);

  const wrong = client(baseEnv({ MG_DATA_FILE: file, PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'nope', PLAID_API_BASE: p.origin }));
  await wrong.login();
  assert.match((await wrong.post('/api/finance/plaid/start', {})).json.message, /did not accept this site’s keys/);

  const c = client(baseEnv({ MG_DATA_FILE: file, PLAID_CLIENT_ID: 'id', PLAID_SECRET: 'shh', PLAID_API_BASE: p.origin }));
  await c.login();
  assert.ok((await c.post('/api/finance/plaid/start', { kind: 'bank' })).json.url);
  p.connect(chase());
  assert.deepEqual((await c.post('/api/finance/plaid/finish', {})).json.added, ['Chase']);
  const all = (await c.get('/api/finance')).json;
  assert.equal(all.link.connected, true);
  assert.equal(all.accounts.length, 3);
  assert.equal((await c.get('/api/finance/spending')).json.linked.transactions.length, 6);
  assert.equal((await c.post('/api/finance/link/sync', { force: true })).json.result.ok, true);
  assert.ok(!(await c.get('/api/finance/export')).text.includes('access-sandbox'));
  assert.equal((await c.del('/api/finance/plaid/' + all.link.plaid.items[0].id)).status, 200);
});

test('spending: rent and loans repeat like subscriptions but are not listed as them', async function () {
  const { subscriptions } = await import('../private/finance/lib/spending.js');
  const months = ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'];
  const txs = months.flatMap((d) => [
    { date: d, desc: 'RENTCO WEB PMT', cents: 127500, group: 'RENT_AND_UTILITIES_RENT', sure: true },
    { date: d, desc: 'SOME GYM CLUB', cents: 4500, group: 'PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS', sure: true }
  ]);
  assert.deepEqual(subscriptions(txs, {}, '2026-12-20').map((s) => s.key), ['some-gym-club']);
});

test('subscriptions: every cancel link belongs to a service the page can name, and the rest get a search', async function () {
  const { cancelPage, CANCEL_NAMES } = await import('../private/finance/lib/cancel.js');
  const { readFileSync } = await import('node:fs');
  const rules = readFileSync(new URL('../private/finance/lib/spending.js', import.meta.url), 'utf8');
  for (const name of CANCEL_NAMES) {
    assert.ok(rules.includes(", '" + name + "', "), name + ' is a name the page uses');
    assert.ok(cancelPage(name).known && new URL(cancelPage(name).url).protocol === 'https:');
  }
  const other = cancelPage('Some Gym & Co');
  assert.equal(other.known, false);
  assert.equal(new URL(other.url).searchParams.get('q'), 'how to cancel Some Gym & Co subscription');
});
