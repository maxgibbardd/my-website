/*
 * skeleton.js: a page's skeletons, kept so a view can show one again.
 *
 * Each is written once, in the page's HTML, so it's there before any script is
 * (shared/skeleton.css has the look). Drawing a view replaces it; a view that has
 * to go back to waiting asks for a fresh copy here.
 */

import { h } from './dom.js';

const kept = new Map();
for (const el of document.querySelectorAll('[data-skeleton]')) kept.set(el.dataset.skeleton, el.cloneNode(true));

/** Show a view's skeleton in `root`, leaving it be if it's already there. */
export function waitIn(root, name) {
  if (root.querySelector('[data-skeleton="' + name + '"]')) return;
  root.replaceChildren(kept.get(name).cloneNode(true));
}

/** Lines of a list on its way, for a panel opened after the page. */
export function waitingRows(label, count) {
  const widths = ['58%', '44%', '66%', '50%', '38%'];
  const row = (_, i) =>
    h('li', { class: 'tx' }, h('i', { class: 'bone is-line', style: '--w:40px' }), h('i', { class: 'bone is-line', style: '--line:38px;--w:' + widths[i % widths.length] }), h('i', { class: 'bone is-line', style: '--w:60px' }), h('span'));
  return h('div', null, h('p', { class: 'sr', role: 'status' }, label), h('div', { class: 'skel is-held', 'aria-hidden': 'true' }, h('ul', { class: 'txs' }, Array.from({ length: count }, row))));
}
