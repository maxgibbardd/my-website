/*
 * app.js — wires the pieces together: load, draw, redraw on every change.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, subscribe, load, loadMarket } from './store.js';
import { renderMoney } from './view-money.js';
import { renderMarkets } from './view-markets.js';
import { openUpdate, openAccount, openMonth, openCompany, openSettings } from './sheets.js';

const el = (id) => document.getElementById(id);
let tab = location.hash === '#markets' ? 'markets' : 'money';

const actions = {
  redraw: draw,
  update: openUpdate,
  account: openAccount,
  month: openMonth,
  company: openCompany
};

function setTab(next) {
  tab = next;
  history.replaceState(null, '', next === 'markets' ? '#markets' : location.pathname + location.search);
  if (next === 'markets' && !state.market) loadMarket();
  draw();
}

function draw() {
  for (const t of ['money', 'markets']) {
    el('tab-' + t).setAttribute('aria-selected', t === tab ? 'true' : 'false');
    el('view-' + t).hidden = t !== tab;
  }
  const act = el('act');
  if (tab === 'money') mount(act, icon('edit', 18), h('span', { class: 'long' }, state.accounts.length ? 'Update balances' : 'Add an account'), h('span', { class: 'short' }, state.accounts.length ? 'Update' : 'Add'));
  else mount(act, icon('plus', 18), h('span', { class: 'long' }, 'Add a company'), h('span', { class: 'short' }, 'Add'));
  if (!state.ready) return;
  document.body.dataset.ready = '1';
  if (tab === 'money') renderMoney(el('view-money'), state, actions);
  else renderMarkets(el('view-markets'), state, actions);
}

subscribe(draw);

el('tab-money').addEventListener('click', () => setTab('money'));
el('tab-markets').addEventListener('click', () => setTab('markets'));
el('act').addEventListener('click', () => (tab === 'money' ? openUpdate() : openCompany()));
el('open-settings').addEventListener('click', openSettings);
mount(el('open-settings'), icon('gear', 20));

// Charts are sized to their container, so they follow a resize or a rotation.
let resizeTimer = null;
let lastWidth = window.innerWidth;
window.addEventListener('resize', function () {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(draw, 150);
});

// Coming back to the tab later: balances may have been updated from another device, and a new close may be out.
let lastSeen = Date.now();
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState !== 'visible' || !state.ready) return;
  if (Date.now() - lastSeen < 5 * 60 * 1000) return;
  lastSeen = Date.now();
  if (document.getElementById('sheet').open) return;
  load().catch(() => {});
  if (state.market) loadMarket();
});

draw();
load()
  .then(function () {
    if (tab === 'markets') loadMarket();
  })
  .catch(function (err) {
    if (err.status === 401 || err.status === 503) return; // already on the way to the login page
    mount(el('view-money'), h('div', { class: 'empty' }, h('h3', null, 'Could not load your finances'), h('p', null, err.message), h('button', { class: 'primary', type: 'button', onclick: () => location.reload() }, 'Try again')));
    toast(err.message, 'error');
  });
