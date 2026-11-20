/*
 * app.js — wires the pieces together: load, draw, redraw on every change.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, subscribe, load, loadMarket, loadSpending, syncBank } from './store.js';
import { renderMoney } from './view-money.js';
import { renderSpending } from './view-spending.js';
import { openPaste, openRecategorize } from './sheets-spending.js';
import { renderMarkets } from './view-markets.js';
import { openUpdate, openAccount, openMonth, openCompany, openSettings, syncNow, linkProblem } from './sheets.js';
import { ago } from '../lib/money.js';

const el = (id) => document.getElementById(id);
const TABS = ['spending', 'money', 'markets'];
// Spending is the page's front door; the others are a hash away.
let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'spending';

const actions = {
  redraw: draw,
  update: openUpdate,
  account: openAccount,
  month: openMonth,
  company: openCompany,
  settings: openSettings,
  paste: openPaste,
  recategorize: openRecategorize,
  reloadSpending: loadSpending
};

const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;

/** True when every open account is fed by the bank, so there is nothing to type. */
function allLinked() {
  const open = state.accounts.filter((a) => !a.closed);
  return state.link.connected && open.length > 0 && open.every((a) => a.source);
}

function drawSync() {
  const btn = el('sync');
  btn.hidden = !state.link.connected;
  if (btn.hidden) return;
  const last = state.link.last_sync;
  btn.dataset.busy = state.syncing ? '1' : '';
  btn.dataset.trouble = !state.syncing && linkProblem(last) ? '1' : '';
  btn.lastChild.textContent = state.syncing ? 'Syncing…' : linkProblem(last) ? 'Bank link needs attention' : 'Accounts · ' + (last ? ago(last.at) : 'not synced yet');
}

/** Opening the page is a good moment to ask the bank for news, if it has been a while. The server refuses if it is too soon. */
function syncIfDue() {
  const last = state.link.last_sync;
  if (!state.link.connected || state.syncing) return;
  if (last && Date.now() - Date.parse(last.at) < SYNC_EVERY_MS) return;
  syncBank(false).catch(() => {});
}

function setTab(next) {
  tab = next;
  history.replaceState(null, '', next === 'spending' ? location.pathname + location.search : '#' + next);
  if (next === 'markets' && !state.market) loadMarket();
  if (next === 'spending' && !state.spending) loadSpending();
  draw();
}

function draw() {
  for (const t of TABS) {
    el('tab-' + t).setAttribute('aria-selected', t === tab ? 'true' : 'false');
    el('view-' + t).hidden = t !== tab;
  }
  const act = el('act');
  if (tab === 'spending') mount(act, icon('plus', 18), h('span', { class: 'long' }, 'Paste a statement'), h('span', { class: 'short' }, 'Paste'));
  else if (tab === 'money' && allLinked()) mount(act, icon('sync', 18), h('span', { class: 'long' }, 'Sync accounts'), h('span', { class: 'short' }, 'Sync'));
  else if (tab === 'money') mount(act, icon('edit', 18), h('span', { class: 'long' }, state.accounts.length ? 'Update balances' : 'Add an account'), h('span', { class: 'short' }, state.accounts.length ? 'Update' : 'Add'));
  else mount(act, icon('plus', 18), h('span', { class: 'long' }, 'Add a company'), h('span', { class: 'short' }, 'Add'));
  if (!state.ready) return;
  document.body.dataset.ready = '1';
  drawSync();
  if (tab === 'spending') renderSpending(el('view-spending'), state, actions);
  else if (tab === 'money') renderMoney(el('view-money'), state, actions);
  else renderMarkets(el('view-markets'), state, actions);
}

subscribe(draw);

for (const t of TABS) el('tab-' + t).addEventListener('click', () => setTab(t));
el('act').addEventListener('click', () => (tab === 'spending' ? openPaste() : tab === 'money' ? openUpdate() : openCompany()));
el('open-settings').addEventListener('click', openSettings);
mount(el('open-settings'), icon('gear', 20));
mount(el('sync'), icon('sync', 15), h('span', null, ''));
el('sync').addEventListener('click', () => (linkProblem(state.link.last_sync) ? openSettings() : syncNow()));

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
  load()
    .then(syncIfDue)
    .catch(() => {});
  if (state.market) loadMarket();
  if (state.spending) loadSpending();
});

draw();
if (tab === 'spending') loadSpending();
load()
  .then(function () {
    if (tab === 'markets') loadMarket();
    syncIfDue();
  })
  .catch(function (err) {
    if (err.status === 401 || err.status === 503) return; // already on the way to the login page
    if (tab === 'spending') return toast(err.message, 'error'); // the Spending tab loads on its own and says so itself
    mount(el('view-money'), h('div', { class: 'empty' }, h('h3', null, 'Could not load your finances'), h('p', null, err.message), h('button', { class: 'primary', type: 'button', onclick: () => location.reload() }, 'Try again')));
    toast(err.message, 'error');
  });
