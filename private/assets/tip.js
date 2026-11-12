/*
 * tip.js — one tooltip for every chart and table on the private side.
 * Shown on hover and on keyboard focus, placed above its target and kept
 * inside the window. Text only, like everything else that reaches the page.
 */

import { h } from './dom.js';

let tip = null;
function tooltip() {
  if (!tip) {
    tip = h('div', { class: 'tip', role: 'tooltip' });
    document.body.appendChild(tip);
  }
  return tip;
}

function showTip(target, strong, lines) {
  const t = tooltip();
  t.textContent = '';
  t.appendChild(h('strong', null, strong));
  for (const line of lines || []) t.appendChild(h('span', null, line));
  t.dataset.show = '1';
  const box = target.getBoundingClientRect();
  const w = t.offsetWidth;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, box.left + box.width / 2 - w / 2));
  let top = box.top - t.offsetHeight - 8;
  if (top < 8) top = box.bottom + 8;
  t.style.left = left + window.scrollX + 'px';
  t.style.top = top + window.scrollY + 'px';
}

function hideTip() {
  if (tip) delete tip.dataset.show;
}

export function tipOn(el, strong, lines) {
  el.addEventListener('pointerenter', () => showTip(el, strong, lines));
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', () => showTip(el, strong, lines));
  el.addEventListener('blur', hideTip);
}
