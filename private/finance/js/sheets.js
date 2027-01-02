/*
 * sheets.js — every form on the page, shown one at a time in the side sheet:
 * update balances, an account, a month of money in and out, add a company,
 * and settings.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { signOut } from '/private/assets/session.js';
import { state, addAccount, saveAccount, removeAccount, saveBalances, saveMonth, removeMonth, addCompany, goToBank, removeBank, syncBank, disconnectBank, trackAgain, foldTogether, monthTransactions, overrule } from './store.js';
import { parseMoney, dollars, editable, day, month as monthName, percent, ago } from '../lib/money.js';
import { latestEntry, savingsRate, addMonths } from '../lib/compute.js';

export const KINDS = { asset: 'Own', liability: 'Owe' };
export const TYPE_NAMES = {
  cash: 'Cash',
  invested: 'Invested',
  retirement: 'Retirement',
  property: 'Property',
  card: 'Credit card',
  loan: 'Loan',
  other: 'Other'
};
const TYPES = { asset: ['cash', 'invested', 'retirement', 'property', 'other'], liability: ['card', 'loan', 'other'] };

let dialog = null;

function sheet() {
  if (!dialog) {
    dialog = document.getElementById('sheet');
    dialog.addEventListener('close', () => document.documentElement.classList.remove('has-dialog'));
  }
  return dialog;
}

export function closeSheet() {
  if (dialog && dialog.open) dialog.close();
}

/** Put a form in the sheet. `submit` may throw; its message is shown above the buttons. */
export function show(title, body, foot, submit) {
  const msg = h('p', { class: 'ed-msg', role: 'alert' });
  let busy = false;
  const form = h(
    'form',
    {
      class: 'ed',
      novalidate: true,
      onsubmit: async function (e) {
        e.preventDefault();
        if (!submit || busy) return;
        busy = true;
        msg.textContent = '';
        const button = form.querySelector('.ed-foot .primary');
        if (button) button.disabled = true;
        try {
          await submit();
        } catch (err) {
          msg.textContent = err.message;
        } finally {
          busy = false;
          if (button) button.disabled = false;
        }
      }
    },
    h('header', { class: 'ed-head' }, h('h2', null, title), h('button', { class: 'mini', type: 'button', 'aria-label': 'Close', onclick: closeSheet }, icon('close', 20))),
    h('div', { class: 'ed-body' }, body),
    foot ? h('footer', { class: 'ed-foot' }, msg, foot) : null
  );
  const d = sheet();
  d.setAttribute('aria-label', title);
  mount(d, form);
  document.documentElement.classList.add('has-dialog');
  if (!d.open) d.showModal();
  d.querySelector('.ed-body').scrollTop = 0;
  return form;
}

export function field(label, control, hint) {
  return h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, label), control, hint ? h('span', { class: 'fld-hint' }, hint) : null);
}

function moneyInput(attrs) {
  return h('input', Object.assign({ type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'in-money' }, attrs));
}

/** Read a money box. Returns cents, null when empty, or throws naming the field. */
function readMoney(input, what, required) {
  const v = parseMoney(input.value);
  input.classList.toggle('is-bad', Number.isNaN(v) || (required && v === null));
  if (Number.isNaN(v)) throw new Error(what + ' is not an amount. Use digits, like 1,250.40.');
  if (required && v === null) throw new Error('Enter ' + what.toLowerCase() + '.');
  return v;
}

export function seg(options, value, onPick) {
  return h(
    'div',
    { class: 'seg', role: 'group' },
    options.map(([key, label]) => h('button', { class: 'seg-btn' + (key === value ? ' is-on' : ''), type: 'button', 'aria-pressed': key === value ? 'true' : 'false', onclick: () => onPick(key) }, label))
  );
}

const thisYear = () => Number(state.today.slice(0, 4));

/* -------------------------------------------------------- Update balances */

/** What went wrong with the bank link, in a sentence the owner can act on. */
export function linkProblem(last) {
  if (!last || last.ok) return null;
  const bank = last.bank || 'A bank';
  if (last.problem === 'login') return bank + ' wants you to sign in again.';
  if (last.problem === 'gone') return bank + ' has ended this site’s access. Remove it in Settings, then connect it again.';
  if (last.problem === 'down') return bank + ' could not be reached. Nothing is lost; it will be tried again.';
  if (last.problem === 'revoked') return 'SimpleFIN no longer accepts this site’s access. Disconnect it in Settings.';
  if (last.problem === 'payment') return 'SimpleFIN says its subscription needs paying before it will hand over anything new.';
  return 'SimpleFIN could not be reached. Nothing is lost; it will be tried again.';
}

/** Ask the bank link for anything new, and say what came of it. */
export async function syncNow() {
  try {
    const out = await syncBank(true);
    if (!out) return;
    if (!out.ran) toast(out.why === 'busy' ? 'A sync is already running.' : 'Synced a moment ago.');
    else if (!out.ok) toast(linkProblem(state.link.last_sync), 'error');
    else toast(out.created.length ? 'Synced. Added ' + out.created.join(', ') + '.' : 'Synced. Balances are up to date.');
  } catch (err) {
    toast(err.message, 'error');
  }
}

/** Is this account being fed by a bank right now? One that was cut off is kept by hand until it comes back. */
export const isLinked = (a) => Boolean(a.source) && !a.source.off && (a.source.provider === 'plaid' || state.link.simplefin);

export function openUpdate() {
  const linked = state.accounts.filter((a) => !a.closed && isLinked(a)).length;
  const open = state.accounts.filter((a) => !a.closed && !isLinked(a));
  if (!open.length) return linked ? syncNow() : openAccount(null);
  const date = h('input', { type: 'date', value: state.today, max: state.today });
  const inputs = new Map();

  const rows = (kind) =>
    open
      .filter((a) => a.kind === kind)
      .map(function (a) {
        const last = latestEntry(a);
        const input = moneyInput({ placeholder: last ? editable(last[1]) : '0', 'aria-label': a.name });
        inputs.set(a.id, input);
        return h(
          'li',
          { class: 'upd-row' },
          h('span', { class: 'upd-name' }, h('b', null, a.name), h('small', null, last ? dollars(last[1]) + ' on ' + day(last[0], thisYear()) : 'no balance yet')),
          input
        );
      });
  const group = (kind, title) => {
    const list = rows(kind);
    return list.length ? [h('h3', { class: 'ed-h' }, title), h('ul', { class: 'upd' }, list)] : null;
  };

  show(
    'Update balances',
    [
      h('p', { class: 'set-p' }, 'Type what each account stands at. Leave a box empty to leave that account as it was.' + (linked ? ' Your ' + (linked === 1 ? 'linked account updates' : linked + ' linked accounts update') + ' on their own and ' + (linked === 1 ? 'is' : 'are') + ' not listed.' : '')),
      field('As of', date),
      group('asset', 'What you own'),
      group('liability', 'What you owe'),
      h('button', { class: 'textbtn', type: 'button', onclick: () => openAccount(null) }, icon('plus', 16), 'Add an account')
    ],
    [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Save balances')],
    async function () {
      const balances = {};
      for (const a of open) {
        const v = readMoney(inputs.get(a.id), a.name);
        if (v !== null) balances[a.id] = v;
      }
      const n = Object.keys(balances).length;
      if (!n) throw new Error('Nothing was entered.');
      if (!date.value) throw new Error('Pick the date these balances are for.');
      await saveBalances(date.value, balances);
      closeSheet();
      toast(n === 1 ? 'Updated 1 balance.' : 'Updated ' + n + ' balances.');
    }
  );
  const first = sheet().querySelector('.in-money');
  if (first) first.focus();
}

/* ---------------------------------------------------------------- Account */

export function openAccount(account) {
  const draft = account ? { name: account.name, kind: account.kind, type: account.type, closed: account.closed } : { name: '', kind: 'asset', type: 'cash', closed: false, balance: '', date: state.today };
  let confirming = false;
  let showAll = false;
  const linked = Boolean(account && account.source);
  let foldWith = '';

  function draw() {
    // Accounts kept by hand that this linked one could turn out to be, likeliest (same side of the ledger) first.
    const byHand = linked ? state.accounts.filter((a) => !a.source && !a.closed).sort((a, b) => (a.kind === account.kind ? 0 : 1) - (b.kind === account.kind ? 0 : 1)) : [];
    const name = h('input', { type: 'text', value: draft.name, maxlength: 60, placeholder: draft.kind === 'asset' ? 'Checking, Roth IRA, the car' : 'Visa, student loan', oninput: (e) => (draft.name = e.target.value) });
    const balance = account ? null : moneyInput({ value: draft.balance, placeholder: '0', oninput: (e) => (draft.balance = e.target.value) });
    const date = account ? null : h('input', { type: 'date', value: draft.date, max: state.today, oninput: (e) => (draft.date = e.target.value) });

    const history = account ? account.history.slice().reverse() : [];
    const shown = showAll ? history : history.slice(0, 8);

    const form = show(
      account ? account.name : 'Add an account',
      [
        linked
          ? h(
              'div',
              { class: 'banner' },
              h('span', null, icon('link', 16), ' ' + (account.source.conn || 'Linked') + (account.source.mask ? ' ending ' + account.source.mask : '') + '. ' + (isLinked(account) ? 'Its balance and transactions update on their own.' : 'No longer connected, so it is updated by hand for now.'))
            )
          : null,
        field('Name', name),
        h(
          'div',
          { class: 'fld' },
          h('span', { class: 'fld-label' }, 'This is something you'),
          seg([['asset', 'Own'], ['liability', 'Owe']], draft.kind, function (k) {
            draft.kind = k;
            draft.type = TYPES[k][0];
            draw();
          }),
          h('span', { class: 'fld-hint' }, draft.kind === 'asset' ? 'An asset: money you have, or something you could sell.' : 'A liability: money you will have to pay back.')
        ),
        h(
          'div',
          { class: 'fld' },
          h('span', { class: 'fld-label' }, 'Kind'),
          seg(TYPES[draft.kind].map((t) => [t, TYPE_NAMES[t]]), draft.type, function (t) {
            draft.type = t;
            draw();
          })
        ),
        account
          ? null
          : [
              h('div', { class: 'ed-two' }, field(draft.kind === 'asset' ? 'What it holds' : 'What you owe on it', balance), field('As of', date)),
              h('p', { class: 'fld-hint' }, 'Earlier dates on the chart assume it stood at this amount then too. If it was only opened recently, add it with 0 on the day it was opened, then update its balance.')
            ],
        account
          ? [
              h('h3', { class: 'ed-h' }, 'Recorded balances'),
              history.length
                ? h(
                    'ul',
                    { class: 'hist' },
                    shown.map(([d, v]) =>
                      h(
                        'li',
                        null,
                        h('span', null, day(d)),
                        h('b', null, dollars(v, { cents: v % 100 !== 0 })),
                        h(
                          'button',
                          {
                            class: 'mini',
                            type: 'button',
                            'aria-label': 'Remove the balance from ' + day(d),
                            onclick: async function () {
                              try {
                                await saveBalances(d, { [account.id]: null });
                                account = state.accounts.find((a) => a.id === account.id);
                                if (!account) return closeSheet();
                                draw();
                                toast('Removed.');
                              } catch (err) {
                                toast(err.message, 'error');
                              }
                            }
                          },
                          icon('close', 16)
                        )
                      )
                    )
                  )
                : h('p', { class: 'set-p' }, 'None yet. Use Update balances to add one.'),
              history.length > shown.length ? h('button', { class: 'textbtn', type: 'button', onclick: () => ((showAll = true), draw()) }, 'Show all ' + history.length) : null,
              byHand.length
                ? [
                    h('h3', { class: 'ed-h' }, 'Already tracking this one by hand?'),
                    h('p', { class: 'set-p' }, 'If this is the same account as one you added yourself, fold them together so it is not counted twice. The name and history you kept are carried over.'),
                    h(
                      'div',
                      { class: 'opt-row' },
                      h(
                        'select',
                        { class: 'picker', 'aria-label': 'Account kept by hand', onchange: (e) => (foldWith = e.target.value) },
                        h('option', { value: '' }, 'Choose an account'),
                        byHand.map((a) => h('option', { value: a.id, selected: a.id === foldWith }, a.name))
                      ),
                      h(
                        'button',
                        {
                          class: 'secondary',
                          type: 'button',
                          onclick: async function () {
                            if (!foldWith) return toast('Choose which account it is the same as.', 'error');
                            try {
                              await foldTogether(account.id, foldWith);
                              closeSheet();
                              toast('Folded into one account.');
                            } catch (err) {
                              toast(err.message, 'error');
                            }
                          }
                        },
                        icon('merge', 16),
                        'Fold together'
                      )
                    )
                  ]
                : null,
              h('h3', { class: 'ed-h' }, 'Closing or removing'),
              h(
                'div',
                { class: 'opt-row' },
                h('button', { class: 'pill' + (draft.closed ? ' is-on' : ''), type: 'button', 'aria-pressed': draft.closed ? 'true' : 'false', onclick: () => ((draft.closed = !draft.closed), draw()) }, draft.closed ? 'Closed' : 'Mark as closed'),
                h('span', { class: 'fld-hint' }, 'A closed account keeps its history and drops out of Update balances.')
              ),
              h(
                'button',
                {
                  class: 'textbtn danger',
                  type: 'button',
                  onclick: async function () {
                    if (!confirming) {
                      confirming = true;
                      return draw();
                    }
                    try {
                      await removeAccount(account.id);
                      closeSheet();
                      toast(linked ? 'No longer tracked. It can be brought back from Settings.' : 'Deleted.');
                    } catch (err) {
                      toast(err.message, 'error');
                    }
                  }
                },
                icon('trash', 16),
                linked ? (confirming ? 'Remove it and its history, and stop adding it?' : 'Stop tracking this account') : confirming ? 'Delete it and its whole history?' : 'Delete this account'
              )
            ]
          : null
      ],
      [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, account ? 'Save' : 'Add account')],
      async function () {
        if (!draft.name.trim()) throw new Error('Give the account a name.');
        if (account) {
          await saveAccount(account.id, { name: draft.name, kind: draft.kind, type: draft.type, closed: draft.closed });
          closeSheet();
          return toast('Saved.');
        }
        const cents = readMoney(balance, 'The balance', true);
        if (!draft.date) throw new Error('Pick the date this balance is for.');
        await addAccount({ name: draft.name, kind: draft.kind, type: draft.type, balance: cents, date: draft.date });
        closeSheet();
        toast('Added ' + draft.name.trim() + '.');
      }
    );
    if (!account && !draft.name) form.querySelector('input[type="text"]').focus();
  }
  draw();
}

/* ---------------------------------------------------------- Month in/out */

const STATUS_NOTE = { transfer: 'between your accounts', outside: 'not an everyday account', skipped: 'left out by you' };

/** The transactions behind a month's linked totals, each with a way to overrule how it was counted. */
function transactionList(month, box, changed) {
  function row(t) {
    const counted = t.status === 'in' || t.status === 'out';
    // What the one button does depends on where the transaction stands now.
    const act = t.x ? ['Undo', null] : counted ? ['Leave out', 'skip'] : t.status === 'transfer' ? ['Count it', 'count'] : null;
    return h(
      'li',
      { class: 'tx' + (counted ? '' : ' is-off') },
      h('span', { class: 'tx-date' }, day(t.date, thisYear())),
      h('span', { class: 'tx-what' }, h('b', null, t.payee || t.text || 'Transaction'), h('small', null, [t.account, counted ? null : STATUS_NOTE[t.status], t.x === 'count' ? 'counted by you' : null].filter(Boolean).join(' · '))),
      h('span', { class: 'tx-n' }, dollars(t.cents, { cents: true, sign: true })),
      act
        ? h(
            'button',
            {
              class: 'textbtn',
              type: 'button',
              onclick: async function () {
                try {
                  draw(await overrule(month, t.key, act[1]));
                  changed();
                } catch (err) {
                  toast(err.message, 'error');
                }
              }
            },
            act[0]
          )
        : h('span')
    );
  }
  function draw(list) {
    const counted = list.filter((t) => t.status === 'in' || t.status === 'out');
    const rest = list.filter((t) => t.status !== 'in' && t.status !== 'out');
    mount(
      box,
      counted.length ? h('ul', { class: 'txs' }, counted.map(row)) : h('p', { class: 'set-p' }, 'Nothing was counted this month.'),
      rest.length ? h('details', { class: 'tx-more' }, h('summary', null, rest.length + ' not counted (transfers and the like)'), h('ul', { class: 'txs' }, rest.map(row))) : null
    );
  }
  mount(box, h('p', { class: 'loading' }, 'Loading transactions…'));
  monthTransactions(month)
    .then(draw)
    .catch((err) => mount(box, h('p', { class: 'fld-hint is-bad' }, err.message)));
}

export function openMonth(month) {
  const current = state.today.slice(0, 7);
  const known = (m) => Boolean(state.flow[m] || state.auto[m]);
  // With no month named: the newest month not recorded yet, starting from last month.
  if (!month) {
    month = addMonths(current, -1);
    if (known(month)) month = known(current) ? addMonths(current, -1) : current;
  }
  const years = [];
  for (let y = thisYear(); y >= thisYear() - 6; y--) years.push(y);
  const draft = { month: month };

  function draw() {
    const existing = state.flow[draft.month];
    const auto = state.auto[draft.month];
    const [yy, mm] = draft.month.split('-').map(Number);
    const monthSel = h(
      'select',
      { class: 'picker', 'aria-label': 'Month', onchange: (e) => ((draft.month = yy + '-' + e.target.value), draw()) },
      Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1).padStart(2, '0'), selected: i + 1 === mm }, monthName('2000-' + String(i + 1).padStart(2, '0'))))
    );
    const yearSel = h(
      'select',
      { class: 'picker', 'aria-label': 'Year', onchange: (e) => ((draft.month = e.target.value + '-' + String(mm).padStart(2, '0')), draw()) },
      years.map((y) => h('option', { value: y, selected: y === yy }, y))
    );
    const moneyIn = moneyInput({ value: existing ? editable(existing.in) : '', placeholder: '0' });
    const moneyOut = moneyInput({ value: existing ? editable(existing.out) : '', placeholder: '0' });
    const readout = h('p', { class: 'kept' });
    const update = function () {
      const a = parseMoney(moneyIn.value);
      const b = parseMoney(moneyOut.value);
      if (a === null || b === null || Number.isNaN(a) || Number.isNaN(b)) return mount(readout);
      const net = a - b;
      const rate = savingsRate({ in: a, out: b });
      mount(readout, h('b', null, dollars(Math.abs(net))), net >= 0 ? ' left over' : ' more went out than came in', rate !== null && net > 0 ? ', ' + percent(rate, 0).replace('+', '') + ' of what came in' : '', '.');
    };
    moneyIn.addEventListener('input', update);
    moneyOut.addEventListener('input', update);

    const typing = [
      h('div', { class: 'ed-two' }, field('Money in', moneyIn, 'Pay, refunds, interest: what arrived from outside.'), field('Money out', moneyOut, 'Rent, bills, spending: what left for good.')),
      readout,
      h('p', { class: 'set-p' }, 'Moving money between your own accounts is neither in nor out. This is cash flow: movement over a period, where a balance is a snapshot at one moment.'),
      existing
        ? h(
            'button',
            {
              class: 'textbtn danger',
              type: 'button',
              onclick: async function () {
                try {
                  await removeMonth(draft.month);
                  if (state.auto[draft.month]) {
                    toast('Using the linked figures for ' + monthName(draft.month, true) + '.');
                    return draw();
                  }
                  closeSheet();
                  toast('Removed ' + monthName(draft.month, true) + '.');
                } catch (err) {
                  toast(err.message, 'error');
                }
              }
            },
            icon('trash', 16),
            auto ? 'Remove what I typed and use the linked figures' : 'Remove this month'
          )
        : null
    ];

    const txBox = h('div', { class: 'tx-box' });
    const bankLine = h('p', { class: 'kept' });
    // Redrawn after a transaction is overruled, since that changes the totals.
    const fillBankLine = function () {
      const a = state.auto[draft.month] || { in: 0, out: 0 };
      mount(
        bankLine,
        h('b', null, dollars(a.in)),
        ' in − ',
        h('b', null, dollars(a.out)),
        ' out = ',
        h('b', null, dollars(a.in - a.out, { sign: true })),
        a.partial ? '. The link only reaches back to ' + day(state.link.from, thisYear()) + ', so this month is incomplete.' : draft.month === current ? ' so far.' : '.'
      );
    };
    if (auto) fillBankLine();
    const fromBank = auto ? [h('h3', { class: 'ed-h' }, 'From your linked accounts'), bankLine, existing ? h('p', { class: 'fld-hint' }, 'Not in use: you typed this month’s totals yourself, and those stand.') : null, txBox] : null;

    show(
      'Money in and out',
      [
        h('div', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Month'), h('div', { class: 'opt-row' }, monthSel, yearSel), draft.month === current && !auto ? h('span', { class: 'fld-hint' }, 'This month is not over. Save what it is so far and correct it later.') : null),
        fromBank,
        auto ? h('details', { class: 'type-instead', open: Boolean(existing) }, h('summary', null, existing ? 'The totals you typed' : 'Type this month’s totals yourself instead'), h('div', { class: 'type-body' }, typing)) : typing
      ],
      [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, auto && !existing ? 'Done' : 'Cancel'), h('button', { class: 'primary', type: 'submit' }, existing ? 'Save' : auto ? 'Save typed totals' : 'Add month')],
      async function () {
        if (draft.month > current) throw new Error('That month has not happened yet.');
        const a = readMoney(moneyIn, 'Money in', true);
        const b = readMoney(moneyOut, 'Money out', true);
        if (a < 0 || b < 0) throw new Error('Both are entered as positive amounts.');
        await saveMonth(draft.month, { in: a, out: b });
        closeSheet();
        toast('Saved ' + monthName(draft.month, true) + '.');
      }
    );
    update();
    if (auto) transactionList(draft.month, txBox, fillBankLine);
  }
  draw();
  if (!state.auto[draft.month]) sheet().querySelector('.in-money').focus();
}

/* ---------------------------------------------------------- Add a company */

export function openCompany() {
  const input = h('input', { type: 'text', maxlength: 12, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', placeholder: 'BA' });
  const offers = h('div', { class: 'offers' });

  async function add(symbol, name) {
    await addCompany(symbol, name);
    closeSheet();
    toast('Added ' + symbol.toUpperCase() + '.');
  }

  show(
    'Add a company',
    [
      field('Ticker', input, 'The short code a company trades under. Not sure of it? Type the name and pick from what comes back.'),
      offers,
      h('p', { class: 'set-p' }, 'The list holds up to eight, which is what the free price feed can keep current.')
    ],
    [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Add')],
    async function () {
      mount(offers);
      const symbol = input.value.trim();
      if (!symbol) throw new Error('Type a ticker.');
      try {
        await add(symbol);
      } catch (err) {
        const found = (err.body && err.body.suggestions) || [];
        if (found.length) {
          mount(
            offers,
            h('p', { class: 'fld-label' }, 'Did you mean'),
            found.map((s) =>
              h(
                'button',
                { class: 'offer', type: 'button', onclick: () => add(s.symbol, s.name).catch((e) => toast(e.message, 'error')) },
                h('b', null, s.symbol),
                h('span', null, s.name + (s.region ? ' · ' + s.region : ''))
              )
            )
          );
        }
        throw err;
      }
    }
  );
  input.focus();
}

/* --------------------------------------------------------- Connect a bank */

/** Off to Plaid. The button stays busy until the page has gone. */
async function leaveFor(button, input) {
  button.disabled = true;
  try {
    await goToBank(input);
  } catch (err) {
    button.disabled = false;
    toast(err.message, 'error');
  }
}

/** The two ways in, or what is missing on the server. */
function connectChoices() {
  const p = state.link.plaid;
  if (!p.configured) {
    return h(
      'ol',
      { class: 'steps' },
      h('li', null, 'Make a free account at ', h('a', { href: 'https://dashboard.plaid.com/signup', target: '_blank', rel: 'noopener noreferrer' }, 'dashboard.plaid.com'), ' and start the Trial plan. It covers ten banks.'),
      h('li', null, 'Under Developers, Keys, copy the client ID and the production secret.'),
      h('li', null, 'In Vercel, add them to this project’s environment variables as ', h('code', null, 'PLAID_CLIENT_ID'), ' and ', h('code', null, 'PLAID_SECRET'), ', then redeploy.')
    );
  }
  const choice = (kind, ico, name, what) =>
    h('button', { class: 'way', type: 'button', onclick: (e) => leaveFor(e.currentTarget, { kind: kind }) }, icon(ico, 22), h('span', null, h('b', null, name), h('small', null, what)), icon('next', 18));
  return h('div', { class: 'ways' }, choice('bank', 'bank', 'Bank or card', 'Checking, savings, credit cards, loans'), choice('invest', 'chart', 'Brokerage or retirement', 'Balances only'));
}

export function openConnect() {
  const p = state.link.plaid;
  show('Connect a bank', [
    connectChoices(),
    p.configured ? h('p', { class: 'set-p' }, 'You sign in on Plaid’s page, never here. This site gets to read balances and transactions. It cannot move money.') : null,
    p.sandbox ? h('p', { class: 'fld-hint' }, 'Plaid is in sandbox mode, so only its made-up banks will connect.') : null
  ]);
}

/* --------------------------------------------------------------- Settings */

export function openSettings() {
  let confirming = false;

  let removing = null; // the bank whose Remove has been pressed once

  function bankRow(item) {
    const status = item.problem === 'login' ? 'Needs you to sign in again' : item.problem === 'gone' ? 'Access ended' : item.problem === 'down' ? 'Could not be reached' : item.filling ? 'Bringing in history' : 'Synced ' + (item.last_ok ? ago(item.last_ok) : 'not yet');
    return h(
      'li',
      { class: 'bank', dataset: { state: item.problem ? 'bad' : item.filling ? 'busy' : 'ok' } },
      h('i', { class: 'bank-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'bank-what' }, h('b', null, item.name), h('small', null, item.problem ? status : status + ', ' + (item.accounts === 1 ? '1 account' : item.accounts + ' accounts'))),
      item.problem === 'login' ? h('button', { class: 'secondary', type: 'button', onclick: (e) => leaveFor(e.currentTarget, { item: item.id }) }, 'Sign in') : null,
      h(
        'button',
        {
          class: 'textbtn' + (removing === item.id ? ' danger' : ' is-quiet'),
          type: 'button',
          onclick: async function () {
            if (removing !== item.id) {
              removing = item.id;
              return draw();
            }
            removing = null;
            try {
              await removeBank(item.id);
              toast(item.name + ' is disconnected. Its history stays.');
            } catch (err) {
              toast(err.message, 'error');
            }
            draw();
          }
        },
        removing === item.id ? 'Remove ' + item.name : 'Remove'
      )
    );
  }

  function linkedAccounts() {
    const p = state.link.plaid;
    return h(
      'section',
      { class: 'set-sec' },
      h('h3', null, 'Banks'),
      p.items.length ? h('ul', { class: 'banks' }, p.items.map(bankRow)) : null,
      state.link.last_sync && state.link.last_sync.errors.length ? h('ul', { class: 'link-errors' }, state.link.last_sync.errors.map((e) => h('li', null, e.msg))) : null,
      connectChoices(),
      p.items.length ? h('p', { class: 'fld-hint' }, 'Syncs when you open this page and once a night. Removing a bank ends its access at Plaid and keeps what was recorded.') : null,
      state.link.skipped.length ? leftOut() : null
    );
  }

  /** A link made before Plaid was added. Shown only while there is one. */
  function olderLink() {
    const link = state.link;
    if (!link.simplefin) return null;
    const last = link.last_sync;
    const problem = linkProblem(last);
    return h(
      'section',
      { class: 'set-sec' },
      h('h3', null, 'SimpleFIN'),
      h(
        'dl',
        { class: 'kv' },
        h('div', null, h('dt', null, 'Through'), h('dd', null, 'SimpleFIN Bridge' + (link.connections.length ? ': ' + link.connections.map((x) => x.name).join(', ') : ''))),
        h('div', null, h('dt', null, 'Last synced'), h('dd', null, state.syncing ? 'Syncing…' : last ? (last.ok ? ago(last.at) + ', ' + (last.accounts === 1 ? '1 account' : last.accounts + ' accounts') : 'Tried ' + ago(last.at)) : 'Not yet')),
        h('div', null, h('dt', null, 'Refreshes'), h('dd', null, 'On its own, about once a day. Banks post to SimpleFIN daily, so asking more often changes nothing.'))
      ),
      problem ? h('p', { class: 'fld-hint is-bad' }, problem) : null,
      last && last.ok && last.errors.length ? h('ul', { class: 'link-errors' }, last.errors.map((e) => h('li', null, e.msg))) : null,
      h(
        'div',
        { class: 'opt-row' },
        h('button', { class: 'secondary', type: 'button', disabled: state.syncing, onclick: () => syncNow().then(draw) }, icon('sync', 16), 'Sync now'),
        h(
          'button',
          {
            class: 'textbtn danger',
            type: 'button',
            onclick: async function () {
              if (!confirming) {
                confirming = true;
                return draw();
              }
              try {
                await disconnectBank();
                confirming = false;
                toast('Disconnected. Your accounts and their history are still here.');
                draw();
              } catch (err) {
                toast(err.message, 'error');
              }
            }
          },
          confirming ? 'Disconnect? Accounts and history stay.' : 'Disconnect'
        )
      ),
      h('p', { class: 'fld-hint' }, 'To cut access at the source as well, disable this app on SimpleFIN’s site.')
    );
  }

  function leftOut() {
    return [
      h('p', { class: 'fld-label' }, 'Left out'),
      h(
        'ul',
        { class: 'label-list left-out' },
        state.link.skipped.map((s) =>
          h(
            'li',
            null,
            h('span', null, s.name),
            h(
              'button',
              {
                class: 'textbtn',
                type: 'button',
                onclick: async function () {
                  try {
                    await trackAgain(s.key);
                    toast(state.link.connected ? s.name + ' will be back after the next sync.' : s.name + ' will be added when accounts are linked again.');
                    draw();
                  } catch (err) {
                    toast(err.message, 'error');
                  }
                }
              },
              'Track again'
            )
          )
        )
      )
    ];
  }

  function draw() {
    const m = state.market;
    show('Settings', [
      linkedAccounts(),
      olderLink(),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Price feed'),
        m
          ? h(
              'dl',
              { class: 'kv' },
              h('div', null, h('dt', null, 'Source'), h('dd', null, 'Alpha Vantage, free tier. Closing prices, one day behind at most.')),
              h('div', null, h('dt', null, 'Key'), h('dd', null, m.configured ? 'Set on the server.' : 'Missing. Add ALPHA_VANTAGE_KEY to the site’s environment variables and redeploy.')),
              m.configured ? h('div', null, h('dt', null, 'Used today'), h('dd', null, m.budget.used + ' of ' + m.budget.max + ' requests')) : null
            )
          : h('p', { class: 'set-p' }, 'Open the Markets tab to see how the price feed is doing.')
      ),
      h(
        'section',
        { class: 'set-sec' },
        h('h3', null, 'Your data'),
        h('p', { class: 'set-p' }, 'Accounts, every recorded balance, transactions, the month totals and the watchlist, as one file. Nothing is kept on this device.'),
        h('a', { class: 'secondary', href: '/api/finance/export', download: '' }, icon('download', 16), 'Export everything')
      ),
      h('section', { class: 'set-sec' }, h('h3', null, 'This device'), h('button', { class: 'secondary', type: 'button', onclick: signOut }, 'Sign out'))
    ]);
  }
  draw();
}
