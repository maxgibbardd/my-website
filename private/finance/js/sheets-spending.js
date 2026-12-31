/*
 * sheets-spending.js: the Spending tab's two forms: pasting a statement in,
 * and moving a merchant to another category (or marking it a subscription).
 */

import { h, mount, toast } from '/private/assets/dom.js';
import { show, field, seg, closeSheet } from './sheets.js';
import { state, importStatement, setCategory, setSubscription } from './store.js';
import { CATEGORIES, autoCategory, categoryOf, merchantKey, merchantName } from '../lib/spending.js';
import { dollars, day } from '../lib/money.js';

const thisYear = () => Number(state.today.slice(0, 4));

/* Paste -------------------------------------------------------------------- */

export function openPaste() {
  const area = h('textarea', {
    class: 'in-paste',
    rows: 9,
    spellcheck: 'false',
    autocomplete: 'off',
    placeholder: 'Paste a statement here: open the PDF, select all, copy.\n\nOr paste the CSV of transactions your bank lets you download from its website: that one is always exact.'
  });
  const preview = h('div', { class: 'paste-preview', 'aria-live': 'polite' });
  const cardBox = h('div', { class: 'paste-card' });
  const go = h('button', { class: 'primary', type: 'submit', disabled: true }, 'Add');

  let read = null; // the latest dry run
  let card = null; // { id } or { name }, when the text does not say which card
  let newName = '';
  let timer = null;
  let asked = 0;

  async function check() {
    const text = area.value;
    const mine = ++asked;
    if (!text.trim()) {
      read = null;
      mount(preview);
      mount(cardBox);
      go.disabled = true;
      return;
    }
    mount(preview, h('p', { class: 'loading' }, 'Reading…'));
    try {
      const out = await importStatement(text, card, true);
      if (mine !== asked) return;
      read = out;
      // The card picker is drawn once, when first needed, so typing a name does not lose its place.
      if (read.needsCard && !cardBox.firstChild) {
        drawCard();
        if (card) return check(); // a card is now chosen: read again against it
      }
      drawPreview();
    } catch (err) {
      if (mine !== asked) return;
      read = null;
      mount(preview, h('p', { class: 'fld-hint is-bad' }, err.message));
      go.disabled = true;
    }
  }

  // When the text does not say which card it is: one of the cards already here, or a new one by name.
  let mode = null; // a card id, or 'new'
  function drawCard() {
    if (!read || (!read.needsCard && !mode)) return mount(cardBox);
    const cards = Object.entries(state.spending.cards || {});
    if (!mode) mode = cards.length ? cards[0][0] : 'new';
    const options = cards.map(([id, c]) => [id, c.name]).concat([['new', 'Another card']]);
    const nameIn = h('input', {
      type: 'text',
      value: newName,
      placeholder: 'e.g. Chase Sapphire',
      maxlength: 60,
      oninput: function () {
        newName = nameIn.value;
        card = newName.trim() ? { name: newName.trim() } : null;
        clearTimeout(timer);
        timer = setTimeout(check, 350);
      }
    });
    card = mode === 'new' ? (newName.trim() ? { name: newName.trim() } : null) : { id: mode };
    mount(
      cardBox,
      field(
        'Which card is this?',
        h('div', { class: 'paste-cards' }, cards.length ? seg(options, mode, pick) : null, mode === 'new' ? nameIn : null),
        'A CSV download does not always say which card it is from. A pasted statement does, and is filed by itself.'
      )
    );
    function pick(id) {
      mode = id;
      drawCard();
      check();
    }
  }

  function drawPreview() {
    const year = thisYear();
    let adding = 0;
    const blocks = read.statements.map(function (s) {
      adding += s.added;
      const checkLine = s.printed
        ? s.printed.charges === s.charges && s.printed.credits === s.credits
          ? h('p', { class: 'chk is-ok' }, 'Matches the totals printed on the statement.')
          : h(
              'p',
              { class: 'chk is-bad' },
              'Read ' + dollars(s.charges, { cents: true }) + ' of charges; the statement prints ' + dollars(s.printed.charges, { cents: true }) + '. Some lines came through out of order. The CSV download from the bank’s site is exact.'
            )
        : s.csv
          ? h('p', { class: 'chk' }, 'Read from a CSV download.')
          : null;
      return h(
        'div',
        { class: 'paste-stmt' },
        h('div', { class: 'paste-head' }, h('b', null, (s.card && s.card.name) || 'Which card?'), h('span', null, day(s.from, year) + ' – ' + day(s.through, year))),
        h(
          'dl',
          { class: 'kv' },
          h('div', null, h('dt', null, 'Lines'), h('dd', null, s.count + ' read' + (s.already ? ', ' + s.already + ' already here' : ''))),
          h('div', null, h('dt', null, 'Charges'), h('dd', null, dollars(s.charges, { cents: true }))),
          h('div', null, h('dt', null, 'Payments & credits'), h('dd', null, dollars(s.credits, { cents: true })))
        ),
        checkLine,
        h(
          'details',
          { class: 'tx-more' },
          h('summary', null, 'See the lines'),
          h(
            'ul',
            { class: 'txs' },
            s.sample.map((t) => h('li', { class: 'tx' }, h('span', { class: 'tx-date' }, day(t.d, year)), h('span', { class: 'tx-what' }, h('b', null, t.t)), h('span', { class: 'tx-n' }, dollars(t.n, { cents: true })), h('span')))
          )
        )
      );
    });
    mount(preview, blocks);
    go.disabled = read.needsCard || adding === 0;
    go.textContent = read.needsCard ? 'Choose the card first' : adding ? 'Add ' + adding + ' transaction' + (adding === 1 ? '' : 's') : 'Nothing new to add';
  }

  area.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(check, 350);
  });
  area.addEventListener('paste', () => setTimeout(check, 0));

  show(
    'Paste a statement',
    [h('div', { class: 'fld' }, area), cardBox, preview],
    [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, 'Cancel'), go],
    async function () {
      const out = await importStatement(area.value, card, false);
      const added = out.statements.reduce((n, s) => n + s.added, 0);
      closeSheet();
      toast(added ? 'Added ' + added + ' transaction' + (added === 1 ? '' : 's') + '.' : 'Everything there was already here.');
    }
  );
  setTimeout(() => area.focus(), 50);
}

/* Move a merchant ---------------------------------------------------------- */

export function openRecategorize(tx) {
  const key = merchantKey(tx.desc);
  const rules = state.spending.rules || {};
  const auto = autoCategory(tx.desc);
  let picked = categoryOf(tx, rules);
  const pref = (state.spending.subs || {})[key];
  let track = Boolean(pref && pref.state === 'track');
  const others = state.spending.transactions.filter((t) => merchantKey(t.desc) === key);

  const pills = h('div', { class: 'cat-pills' });
  function drawPills() {
    mount(
      pills,
      CATEGORIES.map((c) =>
        h(
          'button',
          {
            class: 'pill' + (c.id === picked ? ' is-on' : ''),
            type: 'button',
            'aria-pressed': c.id === picked ? 'true' : 'false',
            onclick: function () {
              picked = c.id;
              drawPills();
            }
          },
          c.name
        )
      )
    );
  }
  drawPills();

  const trackRow = h('div', { class: 'opt-row' });
  function drawTrack() {
    mount(
      trackRow,
      h('button', { class: 'pill' + (track ? ' is-on' : ''), type: 'button', 'aria-pressed': track ? 'true' : 'false', onclick: () => ((track = !track), drawTrack()) }, track ? 'Tracked as a subscription' : 'Track as a subscription'),
      h('span', { class: 'fld-hint' }, 'For a regular charge that was not spotted as one.')
    );
  }
  drawTrack();

  show(
    merchantName(tx.desc),
    [
      h('p', { class: 'set-p' }, others.length + ' charge' + (others.length === 1 ? '' : 's') + ' from this merchant, the latest ' + day(others[0] ? others[0].date : tx.date, thisYear()) + '. A category chosen here applies to all of them, and to future ones.'),
      field('Category', pills, picked === auto ? 'This is the one it was filed under automatically.' : 'Filed automatically under ' + (CATEGORIES.find((c) => c.id === auto) || { name: auto }).name + '.'),
      h('div', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Subscription'), trackRow)
    ],
    [h('button', { class: 'secondary', type: 'button', onclick: closeSheet }, 'Cancel'), h('button', { class: 'primary', type: 'submit' }, 'Save')],
    async function () {
      const was = rules[key] || null;
      const next = picked === auto ? null : picked;
      if (next !== was) await setCategory(key, next);
      const wasTracked = Boolean(pref && pref.state === 'track');
      if (track !== wasTracked) await setSubscription(key, track ? 'track' : null);
      closeSheet();
      toast('Saved.');
    }
  );
}
