/*
 * app.js — wires the pieces together: load, draw, redraw on every change.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, subscribe, load, loadMarket, loadSpending, syncBank, finishBank } from './store.js';
import { renderMoney } from './view-money.js';
import { renderSpending } from './view-spending.js';
import { openPaste, openRecategorize } from './sheets-spending.js';
import { renderMarkets } from './view-markets.js';
import { openUpdate, openAccount, openMonth, openCompany, openSettings, openConnect, syncNow, linkProblem, isLinked } from './sheets.js';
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
  connect: openConnect,
  paste: openPaste,
  recategorize: openRecategorize,
  reloadSpending: loadSpending
};

const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;

/** True when every open account is fed by the bank, so there is nothing to type. */
function allLinked() {
  const open = state.accounts.filter((a) => !a.closed);
  return state.link.connected && open.length > 0 && open.every(isLinked);
}

function drawSync() {
  const btn = el('sync');
  const busy = state.syncing || state.connecting;
  document.querySelector('.bar').dataset.live = busy ? '1' : '';
  btn.hidden = !state.link.connected && !state.connecting;
  if (btn.hidden) return;
  const last = state.link.last_sync;
  btn.dataset.busy = busy ? '1' : '';
  btn.dataset.trouble = !busy && linkProblem(last) ? '1' : '';
  const says = state.connecting ? 'Connecting your bank' : state.link.plaid.filling ? 'Bringing in history' : state.syncing ? 'Syncing' : linkProblem(last) ? 'A bank needs you' : 'Synced ' + (last ? ago(last.at) : 'not yet');
  btn.lastChild.textContent = says;
  btn.setAttribute('aria-label', says);
}

/** Opening the page is a good moment to ask the bank for news, if it has been a while. The server refuses if it is too soon. */
function syncIfDue() {
  const last = state.link.last_sync;
  if (!state.link.connected || state.syncing) return;
  if (last && Date.now() - Date.parse(last.at) < SYNC_EVERY_MS) return;
  syncBank(false).catch(() => {});
}

/**
 * Back from Plaid, or the page was opened with a visit to it unfinished.
 * A bank hands over its older transactions over the first few minutes, so the
 * page keeps asking until they are in.
 */
async function finishIfDue() {
  if (!state.link.plaid.pending) return keepFilling(0);
  try {
    const out = await finishBank();
    if (!out || !out.done) return;
    if (out.cancelled) toast('No bank was connected.');
    else if (out.again) toast(out.sync && out.sync.ok ? out.again + ' is back.' : linkProblem(state.link.last_sync) || out.again + ' is back.');
    else if (out.added.length) toast(out.added.join(' and ') + ' connected.');
    else if (out.already.length) toast(out.already.join(' and ') + ' was already connected, so nothing was added.');
    keepFilling(0);
  } catch (err) {
    toast(err.message, 'error');
  }
}

let filling = null;
function keepFilling(tries) {
  clearTimeout(filling);
  if (!state.link.plaid.filling || tries >= 10) return;
  filling = setTimeout(async function () {
    if (document.visibilityState === 'visible') await syncBank(true).catch(() => {});
    keepFilling(tries + 1);
  }, 12000 + tries * 6000);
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
  const banks = state.link.plaid.items.length > 0;
  // An empty tab makes its own offer; a second button for the same thing is noise.
  const bare = (tab === 'spending' && !(state.spending && state.spending.transactions.length)) || (tab === 'money' && !state.accounts.length);
  act.hidden = !state.ready || (bare && !state.link.connected);
  // Syncing happens by itself, so once a bank is connected its button steps back.
  act.className = tab !== 'markets' && banks ? 'secondary' : 'primary';
  if (tab !== 'markets' && !state.link.connected) mount(act, icon('link', 18), h('span', { class: 'long' }, 'Connect a bank'), h('span', { class: 'short' }, 'Connect'));
  else if (tab === 'spending') mount(act, icon(banks ? 'sync' : 'plus', 18), h('span', { class: 'long' }, banks ? 'Sync' : 'Paste a statement'), h('span', { class: 'short' }, banks ? 'Sync' : 'Paste'));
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
el('act').addEventListener('click', function () {
  if (tab === 'markets') return openCompany();
  if (!state.link.connected) return openConnect();
  if (tab === 'money') return openUpdate();
  return state.link.plaid.items.length ? syncNow() : openPaste();
});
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
    .then(finishIfDue)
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
    return finishIfDue().then(syncIfDue);
  })
  .catch(function (err) {
    if (err.status === 401 || err.status === 503) return; // already on the way to the login page
    if (tab === 'spending') return toast(err.message, 'error'); // the Spending tab loads on its own and says so itself
    mount(el('view-money'), h('div', { class: 'empty' }, h('h3', null, 'Could not load your finances'), h('p', null, err.message), h('button', { class: 'primary', type: 'button', onclick: () => location.reload() }, 'Try again')));
    toast(err.message, 'error');
  });
