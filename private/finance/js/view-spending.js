/*
 * view-spending.js — the Spending tab: what went out each month, by category,
 * and every subscription with when it was last paid.
 *
 * Everything on it is worked out here from the transactions off linked accounts
 * and pasted statements (lib/spending.js has the rules). The tab keeps no state of its
 * own beyond which month is picked and which category is open.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { monthly, coverageOf, byCategory, subscriptions, categoryOf, merchantName } from '../lib/spending.js';
import { dollars, day, month as monthName } from '../lib/money.js';
import { spendChart } from './charts.js';
import { linkProblem } from './sheets.js';
import { cancelPage } from '../lib/cancel.js';
import { pickMonth, setSubscription, undoImport } from './store.js';

let openCategory = null; // which category's transactions are showing, in the picked month

const thisYear = (state) => Number(state.today.slice(0, 4));

/** How long ago, in words that read well next to a date. */
function sinceWords(days) {
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 45) return days + ' days ago';
  if (days < 365) return Math.round(days / 30.44) + ' months ago';
  return 'over a year ago';
}

/** Everything the tab draws, from the stored transactions. */
export function workOut(spending) {
  const txs = spending.transactions;
  const rules = spending.rules || {};
  const coverage = coverageOf(spending.spans);
  const asOf = spending.spans.length ? spending.spans.map((i) => i.through).sort().pop() : txs.length ? txs[0].date : null;
  const months = monthly(txs, rules, coverage).map(function (m) {
    m.top = byCategory([m]).map((c) => [c.name, c.cents]);
    return m;
  });
  const subs = asOf ? subscriptions(txs, spending.subs || {}, asOf) : [];
  return { txs: txs, rules: rules, coverage: coverage, asOf: asOf, months: months, subs: subs };
}

export function renderSpending(el, state, actions) {
  if (state.spendingError && !state.spending) {
    return mount(el, h('div', { class: 'empty' }, h('h3', null, 'Could not load spending'), h('p', null, state.spendingError), h('button', { class: 'primary', type: 'button', onclick: actions.reloadSpending }, 'Try again')));
  }
  if (!state.spending) return mount(el, h('p', { class: 'loading' }, 'Loading…'));
  if (!state.spending.transactions.length) return mount(el, emptyState(actions));

  const w = workOut(state.spending);
  const whole = w.months.filter((m) => !m.partial);
  const latestWhole = whole.length ? whole[whole.length - 1].month : null;
  const picked = w.months.find((m) => m.month === state.pickedMonth) || w.months.find((m) => m.month === latestWhole) || w.months[w.months.length - 1];
  const average = whole.length ? Math.round(whole.reduce((s, m) => s + m.total, 0) / whole.length) : null;

  const trouble = state.link.connected && !state.syncing ? linkProblem(state.link.last_sync) : null;
  const notice = trouble ? h('div', { class: 'notice' }, h('span', null, trouble), h('button', { class: 'textbtn', type: 'button', onclick: actions.settings }, 'Settings')) : null;
  mount(el, notice, lead(w, picked, average, whole.length), h('div', { class: 'pair' }, categoryPanel(w, picked, whole, state, actions), subsPanel(w, state, actions)), statementsPanel(state, actions));
}

/* ------------------------------------------------------------------ Empty */

function emptyState(actions) {
  return h(
    'div',
    { class: 'empty' },
    h('h3', null, 'Nothing spent here yet'),
    h('p', null, 'Connect a bank or card and every charge lands here by month and by category, with your subscriptions picked out.'),
    h('div', { class: 'empty-acts' }, h('button', { class: 'primary', type: 'button', onclick: actions.connect }, icon('link', 18), 'Connect a bank'), h('button', { class: 'secondary', type: 'button', onclick: () => actions.paste() }, 'Paste a statement'))
  );
}

/* ------------------------------------------------------- The month, large */

/** One panel: the picked month's figure, how it compares, and the chart that picks it. */
function lead(w, picked, average, wholeCount) {
  const active = w.subs.filter((s) => !s.hidden && s.status !== 'lapsed');
  const subMonthly = active.reduce((sum, s) => sum + s.monthly, 0);
  const diff = average !== null && !picked.partial ? picked.total - average : null;
  const box = h('div', { class: 'chart-box' });
  const panel = h(
    'section',
    { class: 'panel lead', 'aria-label': 'Spending by month' },
    h(
      'div',
      { class: 'lead-top' },
      h(
        'div',
        { class: 'lead-main' },
        h('p', { class: 'tile-label' }, monthName(picked.month, true) + (picked.partial ? ' so far' : '')),
        h(
          'div',
          { class: 'figure' },
          h('p', { class: 'figure-n' }, dollars(picked.total)),
          diff ? h('span', { class: 'move ' + (diff > 0 ? 'is-poor' : 'is-good') }, icon(diff > 0 ? 'up' : 'down', 15), dollars(Math.abs(diff)) + (diff > 0 ? ' over' : ' under') + ' average') : null
        )
      ),
      h(
        'dl',
        { class: 'lead-side' },
        h('div', null, h('dt', null, 'Monthly average'), h('dd', null, average === null ? '—' : dollars(average)), h('dd', { class: 'sub-note' }, wholeCount ? 'over ' + wholeCount + (wholeCount === 1 ? ' whole month' : ' whole months') : 'needs one whole month')),
        h('div', { class: active.length ? 'is-link' : null }, h('dt', null, 'Subscriptions'), h('dd', null, active.length ? h('button', { type: 'button', 'aria-label': 'Subscriptions, ' + dollars(subMonthly) + ' a month. Show what makes it up.', onclick: showSubs }, dollars(subMonthly), h('small', null, '/mo'), icon('down', 16)) : [dollars(subMonthly), h('small', null, '/mo')]), h('dd', { class: 'sub-note' }, active.length + ' active'))
      )
    ),
    box
  );
  // Drawn once the panel is on the page and has a width.
  requestAnimationFrame(function () {
    const width = Math.max(280, box.clientWidth);
    mount(box, spendChart(w.months, { width: width, height: width < 560 ? 210 : 260, picked: picked.month, label: 'Spending by month', onPick: pickAndShow }).svg);
  });
  return panel;
}

function pickAndShow(month) {
  openCategory = null;
  pickMonth(month);
}

/* ------------------------------------------------------------- Categories */

function categoryPanel(w, picked, whole, state, actions) {
  const cats = byCategory([picked]);
  const avg = {};
  if (whole.length) for (const c of byCategory(whole)) avg[c.id] = Math.round(c.cents / whole.length);
  const max = Math.max(1, ...cats.map((c) => c.cents));

  const rows = cats.map(function (c) {
    const isOpen = openCategory === c.id;
    const usual = avg[c.id];
    const change = usual ? (c.cents - usual) / usual : null;
    const head = h(
      'button',
      {
        class: 'cat-row',
        type: 'button',
        'aria-expanded': isOpen ? 'true' : 'false',
        onclick: function () {
          openCategory = isOpen ? null : c.id;
          actions.redraw();
        }
      },
      h('span', { class: 'cat-name' }, c.name),
      h('span', { class: 'cat-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(1, (c.cents / max) * 100).toFixed(1) + '%' })),
      h('span', { class: 'cat-n' }, dollars(c.cents)),
      h('span', { class: 'cat-vs' + (change === null ? '' : change > 0.15 ? ' is-up' : change < -0.15 ? ' is-down' : '') }, change === null || picked.partial ? '' : usual ? (change >= 0 ? '+' : '−') + Math.abs(Math.round(change * 100)) + '%' : '')
    );
    return h('li', { class: 'cat' + (isOpen ? ' is-open' : '') }, head, isOpen ? categoryDetail(w, picked.month, c.id, state, actions) : null);
  });

  return h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', null, monthName(picked.month, true) + ' by category'), h('p', null, whole.length > 1 && !picked.partial ? 'against the monthly average' : 'tap a category for its charges')),
    cats.length ? h('ul', { class: 'cats' }, rows) : h('p', { class: 'panel-empty' }, 'Nothing was spent this month.')
  );
}

function categoryDetail(w, month, cat, state, actions) {
  const list = w.txs.filter((t) => t.date.slice(0, 7) === month && categoryOf(t, w.rules) === cat).sort((a, b) => (a.date < b.date ? 1 : -1));
  const year = Number(month.slice(0, 4)); // the heading already says which
  return h(
    'ul',
    { class: 'txs cat-txs' },
    list.map((t) =>
      h(
        'li',
        { class: 'tx' },
        h('span', { class: 'tx-date' }, day(t.date, year)),
        h('span', { class: 'tx-what' }, h('b', null, merchantName(t.desc)), h('small', null, t.desc)),
        h('span', { class: 'tx-n' }, dollars(t.cents, { cents: true })),
        h('button', { class: 'textbtn', type: 'button', onclick: () => actions.recategorize(t) }, 'Move')
      )
    )
  );
}

/* ---------------------------------------------------------- Subscriptions */

/** From the figure at the top to the subscriptions it adds up: bring the list into view and light them for a moment. */
function showSubs() {
  const panel = document.getElementById('subs');
  if (!panel) return;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  panel.querySelector('h3').focus({ preventScroll: true });
  panel.classList.add('is-lit');
  clearTimeout(showSubs.timer);
  showSubs.timer = setTimeout(() => panel.classList.remove('is-lit'), 1900);
}

function subsPanel(w, state, actions) {
  const shown = w.subs.filter((s) => !s.hidden && s.status !== 'lapsed');
  const lapsed = w.subs.filter((s) => !s.hidden && s.status === 'lapsed');
  const removed = w.subs.filter((s) => s.hidden);
  const year = thisYear(state);

  return h(
    'section',
    { class: 'panel', id: 'subs' },
    h(
      'div',
      { class: 'panel-head' },
      h('h3', { tabindex: -1 }, 'Subscriptions'),
      h('p', null, w.asOf ? 'as of ' + day(w.asOf, year) : '')
    ),
    shown.length ? h('ul', { class: 'subs' }, shown.map((s) => subRow(s, year))) : h('p', { class: 'panel-empty' }, 'No subscriptions found yet. A charge at the same price on a steady cycle shows up here once it has repeated three times; a known service shows up straight away.'),
    lapsed.length
      ? h(
          'details',
          { class: 'sub-more' },
          h('summary', null, lapsed.length + ' not charged in over three months, taken as cancelled'),
          h('ul', { class: 'subs is-quiet' }, lapsed.map((s) => subRow(s, year)))
        )
      : null,
    removed.length
      ? h(
          'details',
          { class: 'sub-more' },
          h('summary', null, removed.length + ' hidden by you'),
          h('ul', { class: 'subs is-quiet' }, removed.map((s) => subRow(s, year)))
        )
      : null,
    h('p', { class: 'sub-foot' }, 'Something missing? Open its category above, choose Move on one of its charges, and mark it as a subscription.')
  );
}

function subRow(s, year) {
  const status = s.hidden ? 'removed' : s.status;
  const badge = {
    active: ['is-ok', 'Paid ' + day(s.last, year), sinceWords(s.since)],
    late: ['is-late', 'Last paid ' + day(s.last, year), 'next was due ' + day(s.next, year)],
    lapsed: ['is-gone', 'Last paid ' + day(s.last, year), sinceWords(s.since)],
    removed: ['is-gone', 'Last paid ' + day(s.last, year), sinceWords(s.since)]
  }[status];

  // Cancelling happens on the service's own site; this is the way there.
  const cancel = s.hidden || status === 'lapsed' ? null : cancelPage(s.name);
  let act;
  if (s.hidden) act = ['Restore', () => setSubscription(s.key, null)];
  else if (status === 'lapsed') act = ['Keep', () => setSubscription(s.key, 'keep')];
  else act = ['Hide', () => setSubscription(s.key, 'hide', s.last)];

  return h(
    'li',
    { class: 'sub' + (s.returned ? ' is-returned' : '') },
    h(
      'span',
      { class: 'sub-what' },
      h('b', null, s.name),
      h('small', null, [dollars(s.amount, { cents: true }) + ' ' + s.cadence, s.count > 1 ? s.count + ' charges, ' + dollars(s.total) + ' in all' : null, s.why === 'marked' ? 'marked by you' : null].filter(Boolean).join(' · ')),
      s.returned ? h('small', { class: 'sub-warn' }, 'Charged again after you hid it') : null
    ),
    h('span', { class: 'paid ' + badge[0], title: 'Last charged ' + day(s.last) }, h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, badge[1]), h('small', null, badge[2]))),
    h('span', { class: 'sub-n' }, dollars(s.monthly), h('small', null, '/mo')),
    h(
      'span',
      { class: 'sub-acts' },
      cancel ? h('a', { class: 'textbtn', href: cancel.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': (cancel.known ? 'Cancel ' : 'Search for how to cancel ') + s.name + ' (opens in a new tab)' }, cancel.known ? 'Cancel' : 'How to cancel') : null,
      h(
        'button',
        {
          class: 'textbtn' + (s.hidden || status === 'lapsed' ? '' : ' is-quiet'),
          type: 'button',
          onclick: async function () {
            try {
              await act[1]();
            } catch (err) {
              toast(err.message, 'error');
            }
          }
        },
        act[0]
      )
    )
  );
}

/* ------------------------------------------------------------- Statements */

function statementsPanel(state, actions) {
  const sp = state.spending;
  if (!sp.imports.length) return h('p', { class: 'sub-foot' }, 'A card Plaid cannot reach? ', h('button', { class: 'textbtn', type: 'button', onclick: () => actions.paste() }, 'Paste its statement'));
  const byCard = new Map();
  for (const i of sp.imports) {
    if (!byCard.has(i.card)) byCard.set(i.card, []);
    byCard.get(i.card).push(i);
  }
  const year = thisYear(state);
  return h(
    'section',
    { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', null, 'Pasted statements'), h('button', { class: 'secondary', type: 'button', onclick: () => actions.paste() }, icon('plus', 16), 'Paste another')),
    h(
      'div',
      { class: 'stmt-cards' },
      [...byCard.entries()].map(([card, list]) =>
        h(
          'div',
          { class: 'stmt-card' },
          h('h4', null, (sp.cards[card] && sp.cards[card].name) || card),
          h(
            'ul',
            { class: 'stmts' },
            list
              .slice()
              .reverse()
              .map((i) =>
                h(
                  'li',
                  null,
                  h('span', null, day(i.from, year) + ' – ' + day(i.through, year)),
                  h('small', null, i.added + ' added' + (i.count > i.added ? ', ' + (i.count - i.added) + ' already here' : '')),
                  h(
                    'button',
                    {
                      class: 'textbtn is-quiet',
                      type: 'button',
                      onclick: async function () {
                        if (!confirmUndo(i)) return;
                        try {
                          await undoImport(i.id);
                          toast('Taken back out.');
                        } catch (err) {
                          toast(err.message, 'error');
                        }
                      }
                    },
                    'Undo'
                  )
                )
              )
          )
        )
      )
    ),
    h('p', { class: 'sub-foot' }, coverageNote(sp, year))
  );
}

/* A native confirm would block the page; a second tap within a few seconds confirms instead. */
let armed = null;
function confirmUndo(i) {
  if (armed && armed.id === i.id && Date.now() - armed.at < 4000) {
    armed = null;
    return true;
  }
  armed = { id: i.id, at: Date.now() };
  toast('Tap Undo again to take out the ' + i.added + ' transactions this statement added.');
  return false;
}

function coverageNote(sp, year) {
  const cov = coverageOf(sp.imports);
  if (!cov) return '';
  const cards = Object.keys(sp.cards).length;
  if (cov.from > cov.through) return 'Your cards’ statements do not overlap yet, so no month is whole on every card.';
  return (cards > 1 ? 'Every card has statements from ' : 'Statements cover ') + day(cov.from, year) + ' to ' + day(cov.through, year) + '. Months outside that are drawn lighter in the chart.';
}

