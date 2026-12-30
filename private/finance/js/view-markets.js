/*
 * view-markets.js — the watchlist. Each row shows a company's price, its day,
 * its size and its P/E; opening a row shows how the last two were worked out,
 * because the arithmetic is the lesson.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { waitIn } from '/private/assets/skeleton.js';
import { spark, quarterBars } from './charts.js';
import { removeCompany } from './store.js';
import { valuation } from '../lib/compute.js';
import { big, count, price, percent, day } from '../lib/money.js';

export const ui = { open: new Set() };

function peText(v) {
  if (v.pe !== null) return v.pe >= 1000 ? Math.round(v.pe).toLocaleString('en-US') : v.pe.toFixed(1);
  return '—';
}

const PE_WHY = { loss: 'losing money', short: 'too new', none: 'no data' };

function change(v) {
  if (v.pct === null) return h('span', { class: 'chg' }, '—');
  const dir = v.change > 0 ? 'is-up' : v.change < 0 ? 'is-down' : 'is-flat';
  return h('span', { class: 'chg ' + dir }, h('i', { class: 'arrow ' + dir, 'aria-hidden': 'true' }), h('span', { class: 'sr' }, v.change > 0 ? 'up ' : v.change < 0 ? 'down ' : ''), percent(v.pct).replace(/^[+−]/, ''));
}

function working(label, sum, note, extra) {
  return h('div', { class: 'work' }, h('p', { class: 'tile-label' }, label), h('p', { class: 'work-sum' }, sum), h('p', { class: 'work-note' }, note), extra || null);
}

function detail(v, year) {
  const cap =
    v.cap !== null
      ? working(
          'Market cap = price × shares',
          [h('span', null, price(v.price)), ' × ', h('span', null, count(v.shares)), ' = ', h('b', null, big(v.cap))],
          'What every share together would cost at this price. The price of one share says nothing about size; this does.' + (v.sharesAsOf ? ' Share count from the ' + day(v.sharesAsOf, year) + ' balance sheet.' : '')
        )
      : working('Market cap = price × shares', '—', v.price === null ? 'No price yet.' : 'The share count has not arrived yet, or the free feed does not have one for this company.');

  let pe;
  if (v.pe !== null) {
    // Worth saying when it is true: one quarter can make a year of losses look like a profit.
    const best = Math.max(...v.quarters.map((q) => q.eps));
    const carried = best > v.eps;
    pe = working(
      'P/E = price ÷ earnings per share',
      [h('span', null, price(v.price)), ' ÷ ', h('span', null, price(v.eps)), ' = ', h('b', null, peText(v))],
      'You pay ' +
        price(v.pe) +
        ' for each $1 the company earned over its last four quarters. ' +
        (carried ? 'One quarter carries all of it here: the other three add up to a loss, so read this number with care.' : 'A high number means buyers expect those earnings to grow.'),
      quarterBars(v.quarters)
    );
  } else if (v.peWhy === 'loss') {
    pe = working(
      'P/E = price ÷ earnings per share',
      [h('span', null, price(v.price)), ' ÷ ', h('span', null, price(v.eps)), ' = ', h('b', null, 'no P/E')],
      'The last four quarters add up to a loss, so there are no earnings to put a price on. The price is a bet on future ones.',
      quarterBars(v.quarters)
    );
  } else if (v.peWhy === 'short') {
    pe = working('P/E = price ÷ earnings per share', 'not yet', 'A P/E uses four quarters of earnings and this company has reported ' + v.quarters.length + ' as a public company.', v.quarters.length ? quarterBars(v.quarters) : null);
  } else {
    pe = working('P/E = price ÷ earnings per share', '—', 'No earnings figures have arrived for this company yet.');
  }

  return h(
    'div',
    { class: 'wl-detail' },
    cap,
    pe,
    h(
      'button',
      {
        class: 'textbtn danger',
        type: 'button',
        onclick: () =>
          removeCompany(v.symbol)
            .then(() => toast('Removed ' + v.symbol + '.'))
            .catch((e) => toast(e.message, 'error'))
      },
      icon('trash', 16),
      'Remove ' + v.symbol
    )
  );
}

function row(v, maxCap, year, redraw, live) {
  const open = ui.open.has(v.symbol);
  const head = h(
    'button',
    {
      class: 'wl-row',
      type: 'button',
      'aria-expanded': open ? 'true' : 'false',
      onclick: function () {
        if (open) ui.open.delete(v.symbol);
        else ui.open.add(v.symbol);
        redraw();
      }
    },
    h('span', { class: 'wl-co' }, h('b', null, v.symbol), h('small', null, v.name)),
    h('span', { class: 'wl-price' }, v.price === null ? (live ? h('small', null, v.problem === 'unknown' ? 'no such ticker' : 'waiting') : '—') : price(v.price)),
    h('span', { class: 'wl-day' }, change(v)),
    h('span', { class: 'wl-spark' }, spark(v.closes.map((b) => b[1]), { width: 96, height: 28 })),
    h('span', { class: 'wl-cap' }, h('span', { 'data-label': 'cap' }, big(v.cap)), v.cap !== null ? h('i', { class: 'capbar' }, capFill(v.cap / maxCap)) : null),
    h('span', { class: 'wl-pe' }, h('span', { 'data-label': 'P/E' }, peText(v)), v.pe === null && v.price !== null ? h('small', null, PE_WHY[v.peWhy]) : null),
    h('span', { class: 'wl-chev' }, icon('chevron', 18))
  );
  return h('li', { class: open ? 'is-open' : null }, head, open ? detail(v, year) : null);
}

function capFill(fraction) {
  const fill = h('i');
  fill.style.width = Math.max(2, Math.round(fraction * 100)) + '%';
  return fill;
}

function status(state, values, year) {
  const m = state.market;
  if (!m.configured) return null;
  const dates = values.map((v) => v.asOf).filter(Boolean).sort();
  const parts = [];
  if (dates.length) parts.push('Closing prices for ' + day(dates[dates.length - 1], year) + ', from Alpha Vantage’s free feed.');
  if (state.marketBusy) parts.push('Fetching the rest…');
  else if (m.pending && m.budget.spent) parts.push('Today’s ' + m.budget.max + ' requests are used up, so some figures are waiting until tomorrow.');
  else if (state.marketError) parts.push(state.marketError);
  else if (m.pending) parts.push('Some figures have not arrived yet.');
  return h('p', { class: 'wl-status', 'aria-live': 'polite' }, parts.join(' '));
}

export function renderMarkets(el, state, actions) {
  const m = state.market;
  if (!m) {
    if (state.marketError) mount(el, h('p', { class: 'loading' }, state.marketError));
    else waitIn(el, 'markets');
    return;
  }
  mount(el);
  const year = Number(state.today.slice(0, 4));
  const values = m.items.map(valuation);
  const maxCap = Math.max(0, ...values.map((v) => v.cap || 0));

  if (!m.configured) {
    el.appendChild(
      h(
        'div',
        { class: 'banner' },
        h('span', null, 'Prices need a free Alpha Vantage key. Get one at alphavantage.co, add it to the site’s environment variables as ALPHA_VANTAGE_KEY, and redeploy. The list below is ready for it.')
      )
    );
  }

  const panel = h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', null, 'Watchlist'), h('p', null, 'open a row to see how its numbers are made')));
  el.appendChild(panel);
  if (!values.length) {
    panel.appendChild(h('div', { class: 'panel-empty' }, 'No companies yet.', h('br'), h('button', { class: 'textbtn', type: 'button', onclick: actions.company }, icon('plus', 16), 'Add a company')));
    return;
  }
  panel.appendChild(
    h(
      'div',
      { class: 'wl-head', 'aria-hidden': 'true' },
      h('span', null, 'Company'),
      h('span', null, 'Price'),
      h('span', null, 'Day'),
      h('span', null, '100 days'),
      h('span', null, 'Market cap'),
      h('span', null, 'P/E'),
      h('span')
    )
  );
  panel.appendChild(h('ul', { class: 'wl' + (state.marketBusy ? ' is-busy' : '') }, values.map((v) => row(v, maxCap, year, actions.redraw, m.configured))));
  const line = status(state, values, year);
  if (line) panel.appendChild(line);
}
