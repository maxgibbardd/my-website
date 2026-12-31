import test from 'node:test';
import assert from 'node:assert/strict';
import { client, baseEnv, tempDataFile } from './support/harness.mjs';
import { readStatements, summarize, periods, cardOf, printedTotals, looksLikeCsv } from '../private/finance/lib/statement.js';
import { merchantKey, merchantName, categoryOf, autoCategory, monthly, coverageOf, byCategory, subscriptions, PAYMENT } from '../private/finance/lib/spending.js';

/*
 * Made-up statements in the shapes the two banks print. Real ones are never
 * kept in the repo; these copy their layout, not their contents.
 */

// Chase, copied with the columns kept on one line.
const CHASE = `
Manage your account online at: www.chase.com/cardhelp
SAPPHIRE PREFERRED
Account Number: XXXX XXXX XXXX 1234
Previous Balance $500.00
Payment, Credits -$520.00
Purchases +$131.42
Cash Advances $0.00
Balance Transfers $0.00
Fees Charged +$95.00
Interest Charged $0.00
New Balance $206.42
Opening/Closing Date 12/20/25 - 01/19/26
ACCOUNT ACTIVITY
PAYMENTS AND OTHER CREDITS
01/16 AUTOMATIC PAYMENT - THANK YOU -500.00
01/02 RETURN VIVOBAREFOOT US -20.00
PURCHASE
12/21 SQ *CORNER CAFE Philadelphia PA 4.50
12/28 TIM HORTONS #0177 KINGSTON ON 2.75
12/29 CANADIAN DOLLAR
3.84 X 0.716145833 (EXCHG RATE)
01/05 NETFLIX.COM NETFLIX.COM CA 9.53
01/05 AMK VENDING RIDLEY PARK PA 1.79
01/05 AMK VENDING RIDLEY PARK PA 1.79
01/10 GIANT 6062 YARDLEY PA 111.06
FEES CHARGED
01/01 ANNUAL MEMBERSHIP FEE 95.00
TOTAL FEES FOR THIS PERIOD $95.00
2026 Totals Year-to-Date
Total fees charged in 2026 $95.00
`;

// Capital One, copied the way most PDF viewers do it: one cell per line, and
// the dollar amount of a foreign purchase arriving after the foreign one.
const CAPONE = `
Quicksilver Credit Card | World Elite Mastercard ending in 9876
Jan 13, 2026 - Feb 12, 2026 | 31 days in Billing Cycle
Previous Balance
$300.00
Payments
- $300.00
Other Credits
$0.00
Transactions
+ $203.31
Cash Advances
+ $0.00
Fees Charged
+ $0.00
Interest Charged
+ $12.34
Trans Date
Post Date
Description
Amount
Feb 1
Feb 1
CAPITAL ONE AUTOPAY PYMT
- $300.00
Jan 14
Jan 15
Wiener Linien M14 Wien AUT
$135.00
EUR
0.860585198 Exchange Rate
Additional Information on the next page
$156.87
Page 2 of 4
Jan 20
Jan 21
SPOTIFY P1234 NEW YORK NY
$7.41
Feb 3
Feb 4
WAWA 8159 800-444-9292 PA
$39.03
Interest Charge on Purchases
$12.34
Interest Charge on Cash Advances
$0.00
`;

const CHASE_CSV = `Transaction Date,Post Date,Description,Category,Type,Amount,Memo
01/16/2026,01/16/2026,AUTOMATIC PAYMENT - THANK,,Payment,500.00,
01/10/2026,01/11/2026,GIANT 6062,Groceries,Sale,-111.06,
01/05/2026,01/06/2026,NETFLIX.COM,Bills & Utilities,Sale,-9.53,
01/05/2026,01/06/2026,"AMK VENDING, RIDLEY",Food & Drink,Sale,-1.79,
01/05/2026,01/06/2026,"AMK VENDING, RIDLEY",Food & Drink,Sale,-1.79,
`;

const cents = (rows) => rows.map((r) => r.cents);

/* Statement ---------------------------------------------------------------- */

test('statement: a Chase statement reads to its printed totals', function () {
  const [s] = readStatements(CHASE);
  assert.equal(s.card.issuer, 'chase');
  assert.equal(s.card.last4, '1234');
  assert.match(s.card.name, /Sapphire Preferred ···1234/);
  assert.equal(s.from, '2025-12-20');
  assert.equal(s.through, '2026-01-19');
  const sum = summarize(s);
  assert.deepEqual({ charges: sum.charges, credits: sum.credits }, s.printed);
  assert.equal(sum.count, 9);
});

test('statement: December lines on a January statement are last year', function () {
  const [s] = readStatements(CHASE);
  assert.equal(s.rows.find((r) => /CORNER CAFE/.test(r.desc)).date, '2025-12-21');
  assert.equal(s.rows.find((r) => /NETFLIX/.test(r.desc)).date, '2026-01-05');
});

test('statement: the currency line under a foreign purchase is not a purchase', function () {
  const [s] = readStatements(CHASE);
  assert.ok(!s.rows.some((r) => /CANADIAN DOLLAR|EXCHG/.test(r.desc)));
  assert.equal(s.rows.find((r) => /TIM HORTONS/.test(r.desc)).cents, 275);
});

test('statement: two identical lines on one day are two transactions with different keys', function () {
  const [s] = readStatements(CHASE);
  const vend = s.rows.filter((r) => /AMK VENDING/.test(r.desc));
  assert.equal(vend.length, 2);
  assert.notEqual(vend[0].key, vend[1].key);
});

test('statement: Capital One one-cell-per-line, foreign amount first, reads to its totals', function () {
  const [s] = readStatements(CAPONE);
  assert.equal(s.card.issuer, 'capital-one');
  assert.equal(s.card.last4, '9876');
  const wien = s.rows.find((r) => /Wiener Linien/.test(r.desc));
  assert.equal(wien.cents, 15687, 'the dollar amount, not the euros');
  assert.equal(wien.date, '2026-01-14', 'the transaction date, not the posting date');
  const interest = s.rows.find((r) => /INTEREST CHARGE ON PURCHASES/.test(r.desc));
  assert.equal(interest.cents, 1234);
  assert.equal(interest.date, '2026-02-12');
  const sum = summarize(s);
  assert.deepEqual({ charges: sum.charges, credits: sum.credits }, s.printed);
});

test('statement: the same layout kept on one line per row reads the same', function () {
  const oneLine = CAPONE.replace(/\n(Jan|Feb) (\d+)\n(Jan|Feb) (\d+)\n/g, '\n$1 $2 $3 $4 ');
  const a = readStatements(CAPONE)[0].rows.map((r) => r.date + r.cents);
  const b = readStatements(oneLine)[0].rows.map((r) => r.date + r.cents);
  assert.deepEqual(b.sort(), a.sort());
});

test('statement: pasting the same text twice gives the same keys', function () {
  const a = readStatements(CHASE)[0].rows.map((r) => r.key);
  const b = readStatements(CHASE)[0].rows.map((r) => r.key);
  assert.deepEqual(a, b);
});

test('statement: two statements pasted together are read apart', function () {
  const both = readStatements(CHASE + '\n\n' + CAPONE);
  assert.equal(both.length, 2);
  assert.equal(both[0].card.issuer, 'chase');
  assert.equal(both[1].card.issuer, 'capital-one');
  assert.equal(both[0].printed, null, 'totals cannot be pinned to one of several');
});

test('statement: periods, cards and printed totals', function () {
  assert.deepEqual(
    periods(CAPONE).map((p) => [p.from, p.through]),
    [['2026-01-13', '2026-02-12']]
  );
  assert.equal(cardOf('nothing here'), null);
  assert.deepEqual(printedTotals(CHASE), { charges: 13142 + 9500, credits: 52000 });
});

test('statement: lines that are not transactions are ignored', function () {
  const noise = `Payment Due Date: 02/16/26\nOpening/Closing Date 12/20/25 - 01/19/26\nPage 1 of 3\n12/16/26\nJun 13, 2026 - Jul 13, 2026\nWe may assess 5 fees\n01/05 NETFLIX.COM NETFLIX.COM CA 9.53`;
  const [s] = readStatements(noise);
  assert.deepEqual(cents(s.rows), [953]);
});

test('statement: no transactions at all reads as nothing', function () {
  assert.deepEqual(readStatements('hello\nthere'), []);
  assert.deepEqual(readStatements(''), []);
});

test('statement: a bank CSV download, Chase signs flipped so a purchase is positive', function () {
  assert.ok(looksLikeCsv(CHASE_CSV));
  const [s] = readStatements(CHASE_CSV);
  assert.equal(s.csv, true);
  assert.equal(s.rows.find((r) => /GIANT/.test(r.desc)).cents, 11106);
  assert.equal(s.rows.find((r) => /AUTOMATIC PAYMENT/.test(r.desc)).cents, -50000);
  assert.equal(s.rows.filter((r) => /AMK VENDING, RIDLEY/.test(r.desc)).length, 2, 'quoted commas stay in the field');
});

test('statement: a CSV with debit and credit columns', function () {
  const csv = 'Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-01-20,2026-01-21,9876,SPOTIFY P1234,Other,7.41,\n2026-02-01,2026-02-01,9876,CAPITAL ONE AUTOPAY PYMT,Payment,,300.00\n';
  const [s] = readStatements(csv);
  assert.equal(s.card.last4, '9876');
  assert.deepEqual(cents(s.rows), [741, -30000]);
});

/* Spending ----------------------------------------------------------------- */

test('spending: merchant keys hold steady across a merchant’s lines', function () {
  assert.equal(merchantKey('GIANT 6062 YARDLEY PA'), merchantKey('GIANT 6062 YARDLEY PA'));
  assert.equal(merchantKey('TST*LADDER 15 Philadelphia PA'), 'ladder');
  assert.equal(merchantKey('NETFLIX.COM NETFLIX.COM CA'), merchantKey('NETFLIX.COM 408-5403700 CA'));
  assert.equal(merchantKey('SP FREEBIRD MYFREEBIRD.CO PA'), 'freebird');
  assert.equal(merchantKey('273 Kings Crossing Kingston ON'), 'kings-crossing-kingston');
  assert.equal(merchantName('GOOGLE *Google One MOUNTAIN VIEW CA'), 'Google One');
  assert.equal(merchantName('GOOGLE *CLOUD DZZDKM g.co/helppay#'), 'Google Cloud');
});

test('spending: categories, and a choice made by hand wins', function () {
  assert.equal(autoCategory('AUTOMATIC PAYMENT - THANK YOU'), PAYMENT);
  assert.equal(autoCategory('Returned ACH Card Payment - CONA'), PAYMENT);
  assert.equal(autoCategory('WAWA 8159 800-444-9292 PA'), 'convenience');
  assert.equal(autoCategory('SQ *BARBER MANIA 2 Philadelphia PA'), 'personal');
  assert.equal(autoCategory('SQ *THE MANN CENTER Philadelphia PA'), 'fun');
  assert.equal(autoCategory('TST*LADDER 15 Philadelphia PA'), 'dining');
  assert.equal(autoCategory('NETFLIX.COM NETFLIX.COM CA'), 'subscriptions');
  assert.equal(autoCategory('ANNUAL MEMBERSHIP FEE'), 'fees');
  assert.equal(autoCategory('Bistro Unknown Praha 1 CZE'), 'dining');
  assert.equal(autoCategory('Mystery Shop Wien AUT'), 'travel');
  assert.equal(autoCategory('SOMETHING ELSE ENTIRELY'), 'other');
  const tx = { desc: 'WAWA 8159 800-444-9292 PA', cents: 500 };
  assert.equal(categoryOf(tx, { wawa: 'groceries' }), 'groceries');
  assert.equal(categoryOf(tx, { wawa: 'not-a-category' }), 'convenience');
});

test('spending: monthly totals leave payments out, take refunds off, and fill gaps', function () {
  const txs = [
    { date: '2026-01-05', desc: 'GIANT 6062 YARDLEY PA', cents: 10000 },
    { date: '2026-01-06', desc: 'RETURN GIANT 6062 YARDLEY PA', cents: -2000 },
    { date: '2026-01-16', desc: 'AUTOMATIC PAYMENT - THANK YOU', cents: -50000 },
    { date: '2026-03-02', desc: 'WAWA 8159 PA', cents: 1500 }
  ];
  const m = monthly(txs, {}, { from: '2026-01-01', through: '2026-02-28' });
  assert.deepEqual(
    m.map((x) => [x.month, x.total, x.partial]),
    [
      ['2026-01', 8000, false],
      ['2026-02', 0, false],
      ['2026-03', 1500, true]
    ]
  );
  assert.deepEqual(byCategory(m).map((c) => [c.id, c.cents]), [
    ['groceries', 8000],
    ['convenience', 1500]
  ]);
});

test('spending: coverage is what every card has statements for', function () {
  assert.deepEqual(
    coverageOf([
      { card: 'a', from: '2026-01-20', through: '2026-02-19' },
      { card: 'a', from: '2026-02-20', through: '2026-03-19' },
      { card: 'b', from: '2026-01-13', through: '2026-03-12' }
    ]),
    { from: '2026-01-20', through: '2026-03-12' }
  );
  assert.equal(coverageOf([]), null);
});

/* Subscriptions ------------------------------------------------------------ */

function monthlyCharges(desc, cents, dates) {
  return dates.map((d) => ({ date: d, desc: desc, cents: cents }));
}

test('subscriptions: a known one, its last payment and when the next is due', function () {
  const txs = monthlyCharges('NETFLIX.COM NETFLIX.COM CA', 953, ['2026-01-05', '2026-02-05', '2026-03-05']);
  const [s] = subscriptions(txs, {}, '2026-03-20');
  assert.equal(s.name, 'Netflix');
  assert.equal(s.cadence, 'monthly');
  assert.equal(s.last, '2026-03-05');
  assert.equal(s.since, 15);
  assert.equal(s.status, 'active');
  assert.equal(s.amount, 953);
});

test('subscriptions: a steady price at a steady interval is spotted without being known', function () {
  const txs = monthlyCharges('SP FREEBIRD MYFREEBIRD.CO PA', 2645, ['2026-01-01', '2026-02-12', '2026-03-26', '2026-05-07']);
  const subs = subscriptions(txs, {}, '2026-05-20');
  assert.equal(subs.length, 1);
  assert.equal(subs[0].why, 'pattern');
  assert.equal(subs[0].days, 42);
});

test('subscriptions: groceries at varying prices are not a subscription', function () {
  const txs = [
    { date: '2026-01-05', desc: 'GIANT 6062 YARDLEY PA', cents: 8123 },
    { date: '2026-02-05', desc: 'GIANT 6062 YARDLEY PA', cents: 5410 },
    { date: '2026-03-05', desc: 'GIANT 6062 YARDLEY PA', cents: 9977 },
    { date: '2026-01-05', desc: 'AMK VENDING RIDLEY PARK PA', cents: 179 },
    { date: '2026-01-06', desc: 'AMK VENDING RIDLEY PARK PA', cents: 179 },
    { date: '2026-01-09', desc: 'AMK VENDING RIDLEY PARK PA', cents: 179 },
    { date: '2026-01-21', desc: 'AMK VENDING RIDLEY PARK PA', cents: 179 }
  ];
  assert.deepEqual(subscriptions(txs, {}, '2026-03-20'), []);
});

test('subscriptions: late after a missed cycle, lapsed after three months', function () {
  const txs = monthlyCharges('SPOTIFY P1234 NEW YORK NY', 741, ['2026-01-04', '2026-02-04', '2026-03-04']);
  assert.equal(subscriptions(txs, {}, '2026-04-01')[0].status, 'active');
  assert.equal(subscriptions(txs, {}, '2026-04-20')[0].status, 'late');
  assert.equal(subscriptions(txs, {}, '2026-06-03')[0].status, 'late');
  assert.equal(subscriptions(txs, {}, '2026-06-10')[0].status, 'lapsed');
});

test('subscriptions: a yearly plan gets a year and a month before it lapses', function () {
  const txs = [{ date: '2026-01-15', desc: 'STRAVA SUBSCRIPTION 415-4631', cents: 8479 }];
  const at = (d) => subscriptions(txs, {}, d)[0];
  assert.equal(at('2026-06-01').cadence, 'yearly');
  assert.equal(at('2026-06-01').status, 'active');
  assert.equal(at('2027-01-30').status, 'late');
  assert.equal(at('2027-03-01').status, 'lapsed');
});

test('subscriptions: removed by hand stays removed until it charges again', function () {
  const txs = monthlyCharges('NETFLIX.COM NETFLIX.COM CA', 953, ['2026-01-05', '2026-02-05']);
  const prefs = { netflix: { state: 'hide', at: '2026-02-05' } };
  assert.equal(subscriptions(txs, prefs, '2026-02-20')[0].hidden, true);
  const again = txs.concat(monthlyCharges('NETFLIX.COM NETFLIX.COM CA', 953, ['2026-03-05']));
  const s = subscriptions(again, prefs, '2026-03-20')[0];
  assert.equal(s.hidden, false);
  assert.equal(s.returned, true);
});

test('subscriptions: kept by hand never lapses; marked by hand is tracked from one charge', function () {
  const txs = monthlyCharges('SPOTIFY P1234 NEW YORK NY', 741, ['2026-01-04']);
  assert.equal(subscriptions(txs, { spotify: { state: 'keep' } }, '2026-09-01')[0].status, 'late');
  const gym = [{ date: '2026-01-02', desc: 'NEWTOWN ATHLETIC CLUB NEWTOWN PA', cents: 15347 }];
  assert.equal(subscriptions(gym, {}, '2026-01-10').length, 0);
  const marked = subscriptions(gym, { 'newtown-athletic-club': { state: 'track' } }, '2026-01-10');
  assert.equal(marked.length, 1);
  assert.equal(marked[0].why, 'marked');
});

/* API ---------------------------------------------------------------------- */

async function signedIn() {
  const c = client(baseEnv({ MG_DATA_FILE: await tempDataFile() }));
  await c.login();
  return c;
}

const snap = async (c) => (await c.get('/api/finance/spending')).json;

test('spending api: every route is closed without a session', async function () {
  const c = client(baseEnv({ MG_DATA_FILE: await tempDataFile() }));
  for (const [method, path] of [
    ['GET', '/api/finance/spending'],
    ['POST', '/api/finance/spending/import'],
    ['DELETE', '/api/finance/spending/imports/i_1'],
    ['PUT', '/api/finance/spending/rules/wawa'],
    ['PUT', '/api/finance/spending/subs/netflix']
  ]) {
    const r = await c.call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
    assert.equal(r.status, 401, method + ' ' + path);
  }
});

test('spending api: a dry run shows what would be added and saves nothing', async function () {
  const c = await signedIn();
  const r = await c.post('/api/finance/spending/import', { text: CHASE, dry: true });
  assert.equal(r.status, 200);
  assert.equal(r.json.statements[0].added, 9);
  assert.equal(r.json.statements[0].count, 9);
  assert.equal((await snap(c)).transactions.length, 0);
});

test('spending api: import, repeat, the same month as CSV, then undo', async function () {
  const c = await signedIn();
  let r = await c.post('/api/finance/spending/import', { text: CHASE });
  assert.equal(r.status, 200);
  assert.equal(r.json.statements[0].added, 9);
  let s = await snap(c);
  assert.equal(s.transactions.length, 9);
  assert.equal(Object.keys(s.cards).length, 1);
  assert.equal(s.imports.length, 1);

  r = await c.post('/api/finance/spending/import', { text: CHASE });
  assert.equal(r.json.statements[0].added, 0, 'the same statement twice adds nothing');
  assert.equal(r.json.statements[0].already, 9);

  const cardId = Object.keys(s.cards)[0];
  r = await c.post('/api/finance/spending/import', { text: CHASE_CSV, card: { id: cardId } });
  assert.equal(r.json.statements[0].added, 0, 'the CSV of the same month matches by day and amount');
  assert.equal((await snap(c)).transactions.length, 9);

  r = await c.del('/api/finance/spending/imports/' + s.imports[0].id);
  assert.equal(r.status, 200);
  s = await snap(c);
  assert.equal(s.transactions.length, 0);
  assert.equal(s.imports.length, 0);
  assert.deepEqual(s.cards, {});
});

test('spending api: a CSV that does not name its card has to be told', async function () {
  const c = await signedIn();
  let r = await c.post('/api/finance/spending/import', { text: CHASE_CSV, dry: true });
  assert.equal(r.json.needsCard, true);
  r = await c.post('/api/finance/spending/import', { text: CHASE_CSV });
  assert.equal(r.status, 400);
  r = await c.post('/api/finance/spending/import', { text: CHASE_CSV, card: { name: 'Chase Sapphire' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.statements[0].added, 5);
  assert.equal((await snap(c)).cards['chase-sapphire'].name, 'Chase Sapphire');
});

test('spending api: nothing readable is refused with a hint', async function () {
  const c = await signedIn();
  const r = await c.post('/api/finance/spending/import', { text: 'just some words' });
  assert.equal(r.status, 400);
  assert.match(r.json.message, /CSV/);
});

test('spending api: categories and subscription choices are kept', async function () {
  const c = await signedIn();
  let r = await c.put('/api/finance/spending/rules/wawa', { category: 'groceries' });
  assert.equal(r.status, 200);
  r = await c.put('/api/finance/spending/rules/wawa', { category: 'nonsense' });
  assert.equal(r.status, 400);
  r = await c.put('/api/finance/spending/subs/netflix', { state: 'hide', at: '2026-02-05' });
  assert.equal(r.status, 200);
  r = await c.put('/api/finance/spending/subs/netflix', { state: 'hide' });
  assert.equal(r.status, 400, 'removing needs the last charge date');
  r = await c.put('/api/finance/spending/subs/gym', { state: 'track' });
  assert.equal(r.status, 200);
  let s = await snap(c);
  assert.deepEqual(s.rules, { wawa: 'groceries' });
  assert.deepEqual(s.subs, { netflix: { state: 'hide', at: '2026-02-05' }, gym: { state: 'track' } });
  await c.put('/api/finance/spending/rules/wawa', { category: null });
  await c.put('/api/finance/spending/subs/netflix', { state: null });
  s = await snap(c);
  assert.deepEqual(s.rules, {});
  assert.deepEqual(Object.keys(s.subs), ['gym']);
});
