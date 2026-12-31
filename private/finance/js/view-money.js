/*
 * view-money.js: your own books: the balance sheet as it stands, how it got
 * there, the accounts behind it, and money in and out by month.
 */

import { h, mount, icon } from '/private/assets/dom.js';
import { tipOn } from '/private/assets/tip.js';
import { balanceChart, flowChart, spark } from './charts.js';
import { TYPE_NAMES, linkProblem } from './sheets.js';
import { timeline, totalsAt, clip, changeOver, staleAccounts, flowMonths, mergeFlow, latestEntry, addDays, savingsRate } from '../lib/compute.js';
import { dollars, day, month as monthName, percent } from '../lib/money.js';

export const ui = { range: 'all', closed: false };

const RANGES = [['6m', '6 months', 183, 6], ['1y', '1 year', 365, 12], ['all', 'All', 0, 36]];

/* The balance sheet -------------------------------------------------------- */

function term(kind, label, formal, value, big, negative) {
  return h(
    'div',
    { class: 'eq-term' + (big ? ' is-result' : '') + (negative ? ' is-neg' : '') },
    h('span', { class: 'eq-label' }, h('i', { class: 'key is-' + kind }), label),
    h('b', { class: big ? 'eq-n hero-figure' : 'eq-n' }, value),
    h('small', null, formal)
  );
}

/** One whole split into its parts: a 28px bar, each part a block with its share printed where it fits. */
function splitBar(parts, total, width, label) {
  const bar = h('div', { class: 'split', role: 'img', 'aria-label': label });
  for (const p of parts) {
    if (p.value <= 0) continue;
    const share = p.value / total;
    const block = h('div', { class: 'split-part is-' + p.kind, tabindex: 0 });
    block.style.flexGrow = String(p.value);
    // The share is printed only where the block is comfortably wider than the text.
    if (share * width >= 52) block.appendChild(h('span', null, Math.round(share * 100) + '%'));
    tipOn(block, p.name, [dollars(p.value) + ' · ' + Math.round(share * 100) + '% of ' + p.of]);
    bar.appendChild(block);
  }
  return bar;
}

function sheetNow(el, state, points, actions) {
  const now = totalsAt(state.accounts, state.today);
  const year = Number(state.today.slice(0, 4));
  const positive = now.yours >= 0;

  const eq = h(
    'div',
    { class: 'eq' },
    term('plus', 'What you own', 'assets', dollars(now.own)),
    h('span', { class: 'eq-op', 'aria-hidden': 'true' }, '−'),
    term('minus', 'What you owe', 'liabilities', dollars(now.owe)),
    h('span', { class: 'eq-op', 'aria-hidden': 'true' }, '='),
    term('result', 'What’s yours', 'equity, or net worth', dollars(now.yours), true, !positive)
  );

  const tile = h('section', { class: 'tile now', 'aria-label': 'Where things stand' }, eq);
  el.appendChild(tile);

  const width = tile.clientWidth - 48;
  let parts = null;
  let legend = null;
  if (positive && now.own > 0) {
    parts = splitBar(
      [
        { kind: 'minus', name: 'Owed to lenders', value: now.owe, of: 'what you own' },
        { kind: 'result', name: 'Yours', value: now.yours, of: 'what you own' }
      ],
      now.own,
      width,
      'Of ' + dollars(now.own) + ' owned, ' + dollars(now.owe) + ' is owed to lenders and ' + dollars(now.yours) + ' is yours.'
    );
    legend = [now.owe > 0 ? ['minus', 'Owed to lenders'] : null, ['result', 'Yours']];
  } else if (!positive) {
    const covered = Math.max(0, now.own);
    parts = splitBar(
      [
        { kind: 'plus', name: 'Covered by what you own', value: covered, of: 'what you owe' },
        { kind: 'short', name: 'Not covered', value: now.owe - covered, of: 'what you owe' }
      ],
      now.owe,
      width,
      'Of ' + dollars(now.owe) + ' owed, ' + dollars(covered) + ' is covered by what you own.'
    );
    legend = [covered > 0 ? ['plus', 'Covered by what you own'] : null, ['short', 'Not covered']];
  }
  if (parts) {
    tile.appendChild(parts);
    tile.appendChild(
      h(
        'div',
        { class: 'now-foot' },
        h('div', { class: 'legend' }, legend.filter(Boolean).map(([kind, name]) => h('span', { class: 'legend-item' }, h('i', { class: 'key is-' + kind }), name))),
        h('p', { class: 'now-note' }, positive ? 'Everything you own is paid for by a lender or by you. Assets = liabilities + equity.' : 'You owe more than you own right now, so equity is below zero. It climbs as the debt comes down.')
      )
    );
  }

  const change = changeOver(points, 30);
  const stale = staleAccounts(state.accounts, state.today, 35);
  const notes = [];
  if (change && change.delta !== 0) {
    notes.push(
      h('span', { class: 'delta' }, h('i', { class: 'arrow ' + (change.delta > 0 ? 'is-up' : 'is-down'), 'aria-hidden': 'true' }), dollars(Math.abs(change.delta)) + (change.delta > 0 ? ' up' : ' down') + ' since ' + day(change.from, year))
    );
  }
  const last = state.link.connected ? state.link.last_sync : null;
  const trouble = linkProblem(last) || (last && last.errors.length ? last.errors[0].msg : null);
  if (trouble) {
    notes.push(h('span', { class: 'stale is-trouble' }, 'Bank link: ' + trouble + ' ', h('button', { class: 'textbtn', type: 'button', onclick: actions.settings }, 'Settings')));
  }
  // New arrivals from the bank next to accounts kept by hand: the one case where something could be counted twice.
  const byHand = state.accounts.filter((a) => !a.source && !a.closed).length;
  if (last && last.ok && last.created.length && byHand) {
    notes.push(
      h(
        'span',
        { class: 'stale' },
        (last.created.length === 1 ? last.created[0] + ' was' : last.created.length + ' accounts were') + ' added from your bank. If one is an account you already track by hand, open it and fold the two together so it is not counted twice.'
      )
    );
  }
  if (stale.length) {
    notes.push(
      h(
        'span',
        { class: 'stale' },
        stale.length === 1 ? stale[0].name + ' has not been updated in over a month.' : stale.length + ' accounts have not been updated in over a month.',
        ' ',
        h('button', { class: 'textbtn', type: 'button', onclick: actions.update }, 'Update')
      )
    );
  }
  if (notes.length) el.appendChild(h('div', { class: 'now-notes' }, notes));
}

/* Net worth ---------------------------------------------------------------- */

function table(caption, head, rows) {
  return h(
    'details',
    { class: 'as-table' },
    h('summary', null, 'Show as a table'),
    h(
      'div',
      { class: 'table-scroll' },
      h('table', null, h('caption', { class: 'sr' }, caption), h('thead', null, h('tr', null, head.map((t, i) => h('th', { scope: 'col', class: i ? 'num' : null }, t)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', i ? { class: 'num' } : { scope: 'row' }, c))))))
    )
  );
}

function netWorth(el, state, points, actions) {
  const panel = h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', null, 'Net worth over time'), h('p', null, 'what you own, what you owe, and the gap between')));
  el.appendChild(panel);
  const range = RANGES.find((r) => r[0] === ui.range);
  const shown = clip(points, range[2] ? addDays(state.today, -range[2]) : null);
  if (shown.length < 2) {
    panel.appendChild(
      h(
        'div',
        { class: 'panel-empty' },
        points.length < 2 ? 'One day of balances is a snapshot. Update them again another day, once a month is plenty, and this becomes a line.' : 'Nothing was recorded in this window. Try a longer one.',
        h('br'),
        h('button', { class: 'textbtn', type: 'button', onclick: actions.update }, 'Update balances')
      )
    );
    return;
  }
  const box = h('div', { class: 'chart-box' });
  panel.appendChild(box);
  box.appendChild(balanceChart(shown, { width: box.clientWidth, height: 270, label: 'Net worth from ' + day(shown[0].date) + ' to ' + day(shown[shown.length - 1].date) }));
  panel.appendChild(
    h(
      'div',
      { class: 'legend' },
      h('span', { class: 'legend-item' }, h('i', { class: 'key-line is-plus' }), 'Own'),
      h('span', { class: 'legend-item' }, h('i', { class: 'key-line is-minus' }), 'Owe'),
      h('span', { class: 'legend-item' }, h('i', { class: 'key is-wash' }), 'Yours, the gap')
    )
  );
  panel.appendChild(
    table(
      'Net worth by date',
      ['Date', 'Own', 'Owe', 'Yours'],
      shown
        .slice()
        .reverse()
        .map((p) => [day(p.date), dollars(p.own), dollars(p.owe), dollars(p.yours)])
    )
  );
}

/* Accounts ----------------------------------------------------------------- */

function accountRow(a, state, actions) {
  const last = latestEntry(a);
  const year = Number(state.today.slice(0, 4));
  return h(
    'li',
    null,
    h(
      'button',
      { class: 'acct' + (a.closed ? ' is-closed' : ''), type: 'button', onclick: () => actions.account(a), 'aria-label': a.name + ', ' + (last ? dollars(last[1]) : 'no balance yet') + '. Edit.' },
      h('span', { class: 'acct-name' }, h('b', null, a.name), h('small', null, [TYPE_NAMES[a.type], a.source ? 'linked' + (a.source.conn ? ', ' + a.source.conn : '') : null, a.closed ? 'closed' : last ? day(last[0], year) : null].filter(Boolean).join(' · '))),
      spark(a.history.slice(-24).map((e) => e[1])),
      h('span', { class: 'acct-n' }, last ? dollars(last[1]) : '—')
    )
  );
}

function accounts(el, state, actions) {
  const col = function (kind, title, formal) {
    const open = state.accounts.filter((a) => a.kind === kind && !a.closed);
    const total = open.reduce((sum, a) => sum + ((latestEntry(a) || [0, 0])[1] || 0), 0);
    return h(
      'section',
      { class: 'ledger-col' },
      h('header', null, h('h3', null, h('i', { class: 'key is-' + (kind === 'asset' ? 'plus' : 'minus') }), title, h('small', null, formal)), h('b', null, dollars(total))),
      open.length ? h('ul', { class: 'accts' }, open.map((a) => accountRow(a, state, actions))) : h('p', { class: 'ledger-none' }, kind === 'asset' ? 'Nothing listed yet.' : 'Nothing owed. Add a card or a loan if there is one.')
    );
  };
  const closed = state.accounts.filter((a) => a.closed);
  el.appendChild(
    h(
      'section',
      { class: 'ledger', 'aria-label': 'Accounts' },
      col('asset', 'What you own', 'assets'),
      col('liability', 'What you owe', 'liabilities'),
      h(
        'div',
        { class: 'ledger-foot' },
        h('button', { class: 'textbtn', type: 'button', onclick: () => actions.account(null) }, icon('plus', 16), 'Add an account'),
        closed.length ? h('button', { class: 'textbtn is-quiet', type: 'button', 'aria-expanded': ui.closed ? 'true' : 'false', onclick: () => ((ui.closed = !ui.closed), actions.redraw()) }, (ui.closed ? 'Hide ' : 'Show ') + closed.length + ' closed') : null
      ),
      closed.length && ui.closed ? h('ul', { class: 'accts is-closed-list' }, closed.map((a) => accountRow(a, state, actions))) : null
    )
  );
}

/* Cash flow ---------------------------------------------------------------- */

function cashFlow(el, state, actions) {
  const current = state.today.slice(0, 7);
  const range = RANGES.find((r) => r[0] === ui.range);
  const months = flowMonths(mergeFlow(state.flow, state.auto), range[3]).map(function (m) {
    if (!m.recorded) return m;
    const early = m.partial; // the month the bank link starts in
    return Object.assign(m, { partial: early || m.month === current, partialWhy: early ? 'incomplete' : 'so far', note: m.source === 'linked' ? 'from linked accounts' : state.link.connected ? 'typed by you' : null });
  });
  const panel = h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', null, 'Cash flow'), h('p', null, 'money in, money out, and what was left, month by month'))
  );
  el.appendChild(panel);
  if (!months.length) {
    panel.appendChild(
      h(
        'div',
        { class: 'panel-empty' },
        state.link.connected
          ? 'A balance is a snapshot. Cash flow is the movement between two of them. It fills in from your linked accounts as their transactions arrive; you can also type a month yourself.'
          : 'A balance is a snapshot. Cash flow is the movement between two of them: what came in over a month and what went out. Two numbers a month is all this needs.',
        h('br'),
        h('button', { class: 'textbtn', type: 'button', onclick: () => actions.month(null) }, icon('plus', 16), 'Add last month')
      )
    );
    return;
  }
  const box = h('div', { class: 'chart-box' });
  panel.appendChild(box);
  box.appendChild(flowChart(months, { width: box.clientWidth, height: 250, label: 'Money in and out by month', onPick: (m) => actions.month(m.month) }));
  panel.appendChild(
    h(
      'div',
      { class: 'legend' },
      h('span', { class: 'legend-item' }, h('i', { class: 'key is-plus' }), 'In'),
      h('span', { class: 'legend-item' }, h('i', { class: 'key is-minus' }), 'Out'),
      h('span', { class: 'legend-item' }, h('i', { class: 'key-line is-result' }), 'Left over'),
      h('button', { class: 'textbtn legend-act', type: 'button', onclick: () => actions.month(null) }, icon('plus', 16), 'Add a month')
    )
  );

  const last = months.filter((m) => m.recorded).pop();
  if (last) {
    const rate = savingsRate(last);
    panel.appendChild(
      h(
        'p',
        { class: 'flow-line' },
        h('span', null, monthName(last.month, true) + (last.partial ? ' ' + last.partialWhy : '')),
        h('b', null, dollars(last.in)),
        ' in − ',
        h('b', null, dollars(last.out)),
        ' out = ',
        h('b', { class: 'is-result' }, dollars(last.net, { sign: true })),
        last.net >= 0 ? ' kept' : ' short',
        rate !== null && last.net > 0 ? ' (' + percent(rate, 0).replace('+', '') + ' of income)' : ''
      )
    );
  }
  panel.appendChild(
    table(
      'Money in and out by month',
      ['Month', 'In', 'Out', 'Left over'],
      months
        .slice()
        .reverse()
        .map((m) => (m.recorded ? [monthName(m.month, true), dollars(m.in), dollars(m.out), dollars(m.net, { sign: true })] : [monthName(m.month, true), '—', '—', '—']))
    )
  );
}

/* View --------------------------------------------------------------------- */

export function renderMoney(el, state, actions) {
  mount(el);
  if (!state.accounts.length) {
    el.appendChild(
      h(
        'div',
        { class: 'empty' },
        h('h3', null, 'Start with what you have'),
        h('p', null, 'Add each account once: a name, whether it is something you own or something you owe, and what it stands at today. After that, keeping this current is a minute a month.'),
        h('button', { class: 'primary', type: 'button', onclick: () => actions.account(null) }, icon('plus', 18), 'Add your first account')
      )
    );
    cashFlow(el, state, actions);
    return;
  }
  const points = timeline(state.accounts);
  sheetNow(el, state, points, actions);

  // One range control for both charts, shown once there is enough history for it to mean something.
  const span = points.length ? (Date.parse(state.today) - Date.parse(points[0].date)) / 86400000 : 0;
  const flowCount = Object.keys(state.flow).length;
  if (span > 200 || flowCount > 6) {
    el.appendChild(
      h(
        'div',
        { class: 'ranges', role: 'group', 'aria-label': 'Time range' },
        RANGES.map(([key, label]) => h('button', { class: 'pill' + (ui.range === key ? ' is-on' : ''), type: 'button', 'aria-pressed': ui.range === key ? 'true' : 'false', onclick: () => ((ui.range = key), actions.redraw()) }, label))
      )
    );
  } else {
    ui.range = 'all';
  }
  netWorth(el, state, points, actions);
  accounts(el, state, actions);
  cashFlow(el, state, actions);
}
