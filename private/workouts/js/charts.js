/*
 * charts.js — three small SVG charts, drawn by hand.
 *
 * Shared rules: thin marks, hairline solid gridlines, labels in ink colours
 * (never the series colour), a tooltip on hover and on keyboard focus, and
 * every value also readable without the tooltip.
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

/** Round an axis maximum up to something a person would have chosen. */
function niceMax(v) {
  if (v <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * pow) return m * pow;
  return 10 * pow;
}

/* --------------------------------------------------------------- Heatmap */

/**
 * A calendar of weeks as columns, days as rows.
 * cells: [{ date, count, label, lines, future, today }] in date order, starting on a week boundary.
 */
export function heatmap(cells, opts) {
  const size = opts.cell || 13;
  const gap = 3;
  const weeks = Math.ceil(cells.length / 7);
  const left = 22;
  const top = 16;
  const width = left + weeks * (size + gap);
  const height = top + 7 * (size + gap);
  const svg = h('svg', { class: 'heat', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });

  ['M', '', 'W', '', 'F', '', ''].forEach(function (d, i) {
    const row = opts.weekStart === 0 ? (i + 1) % 7 : i;
    if (d) svg.appendChild(h('text', { class: 'axis', x: 0, y: top + row * (size + gap) + size - 3 }, d));
  });

  let lastMonth = -1;
  cells.forEach(function (c, i) {
    const col = Math.floor(i / 7);
    const row = i % 7;
    const x = left + col * (size + gap);
    const y = top + row * (size + gap);
    if (row === 0) {
      const month = Number(c.date.slice(5, 7));
      if (month !== lastMonth && col < weeks - 1) {
        if (lastMonth !== -1 || Number(c.date.slice(8, 10)) <= 7) {
          svg.appendChild(h('text', { class: 'axis', x: x, y: 10 }, opts.months[month - 1]));
        }
        lastMonth = month;
      }
    }
    if (c.future) return;
    const level = c.count >= 2 ? 2 : c.count;
    const rect = h('rect', {
      class: 'heat-cell' + (c.today ? ' is-today' : ''),
      'data-level': level,
      x: x,
      y: y,
      width: size,
      height: size,
      rx: 2.5,
      tabindex: c.count ? 0 : null
    });
    tipOn(rect, c.label, c.lines);
    if (opts.onPick) rect.addEventListener('click', () => opts.onPick(c));
    svg.appendChild(rect);
  });
  return svg;
}

/* ------------------------------------------------------------------ Bars */

/**
 * Columns over time with one optional target line.
 * bars: [{ label, value, strong, lines, met, current }]
 */
export function columns(bars, opts) {
  const width = opts.width;
  const height = opts.height || 180;
  const pad = { top: 22, right: 8, bottom: 26, left: 8 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(opts.target || 0, ...bars.map((b) => b.value)));
  const band = innerW / bars.length;
  const bw = Math.min(24, Math.max(6, band - 6));
  const y = (v) => pad.top + innerH - (v / max) * innerH;

  const svg = h('svg', { class: 'chart', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });
  svg.appendChild(h('line', { class: 'grid', x1: pad.left, x2: width - pad.right, y1: y(0), y2: y(0) }));

  if (opts.target) {
    svg.appendChild(h('line', { class: 'target', x1: pad.left, x2: width - pad.right, y1: y(opts.target), y2: y(opts.target) }));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right, y: y(opts.target) - 5, 'text-anchor': 'end' }, opts.targetLabel));
  }

  const every = Math.ceil(bars.length / Math.max(1, Math.floor(innerW / 56)));
  bars.forEach(function (b, i) {
    const cx = pad.left + band * i + band / 2;
    const top = y(b.value);
    const hgt = y(0) - top;
    if (b.value > 0) {
      // Rounded at the data end, square on the baseline.
      const r = Math.min(4, bw / 2, hgt);
      const x0 = cx - bw / 2;
      const d = ['M', x0, y(0), 'V', top + r, 'Q', x0, top, x0 + r, top, 'H', x0 + bw - r, 'Q', x0 + bw, top, x0 + bw, top + r, 'V', y(0), 'Z'].join(' ');
      svg.appendChild(h('path', { class: 'bar' + (b.met ? ' is-met' : '') + (b.current ? ' is-current' : ''), d: d }));
      svg.appendChild(h('text', { class: 'value', x: cx, y: top - 6, 'text-anchor': 'middle' }, b.value));
    }
    if (i % every === 0 || i === bars.length - 1) {
      svg.appendChild(h('text', { class: 'axis', x: cx, y: height - 8, 'text-anchor': 'middle' }, b.label));
    }
    const hit = h('rect', { class: 'hit', x: cx - band / 2, y: pad.top, width: band, height: innerH, tabindex: 0 });
    tipOn(hit, b.strong, b.lines);
    svg.appendChild(hit);
  });
  return svg;
}

/* ------------------------------------------------------------------ Line */

/**
 * One series over time. points: [{ x: Date ms, y, strong, lines }], oldest first.
 * opts.invert draws smaller values higher (a faster pace is up).
 */
export function trend(points, opts) {
  const width = opts.width;
  const height = opts.height || 200;
  const pad = { top: 16, right: 56, bottom: 26, left: 8 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const ys = points.map((p) => p.y);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (lo === hi) {
    lo -= Math.abs(lo) * 0.1 || 1;
    hi += Math.abs(hi) * 0.1 || 1;
  }
  const span = hi - lo;
  lo -= span * 0.15;
  hi += span * 0.15;
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const px = (v) => (x1 === x0 ? pad.left + innerW / 2 : pad.left + ((v - x0) / (x1 - x0)) * innerW);
  const py = (v) => {
    const t = (v - lo) / (hi - lo);
    return pad.top + (opts.invert ? t : 1 - t) * innerH;
  };

  const svg = h('svg', { class: 'chart', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });
  for (const frac of [0, 0.5, 1]) {
    const v = lo + (hi - lo) * frac;
    svg.appendChild(h('line', { class: 'grid', x1: pad.left, x2: width - pad.right, y1: py(v), y2: py(v) }));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right + 8, y: py(v) + 4 }, opts.format(v)));
  }
  svg.appendChild(h('text', { class: 'axis', x: pad.left, y: height - 8 }, opts.xLabel(x0)));
  if (x1 !== x0) svg.appendChild(h('text', { class: 'axis', x: width - pad.right, y: height - 8, 'text-anchor': 'end' }, opts.xLabel(x1)));

  if (points.length > 1) {
    svg.appendChild(h('polyline', { class: 'line', points: points.map((p) => px(p.x) + ',' + py(p.y)).join(' ') }));
  }
  points.forEach(function (p, i) {
    const cx = px(p.x);
    const cy = py(p.y);
    svg.appendChild(h('circle', { class: 'dot' + (p.best ? ' is-best' : ''), cx: cx, cy: cy, r: i === points.length - 1 || p.best ? 5 : 4 }));
    const hit = h('circle', { class: 'hit', cx: cx, cy: cy, r: 14, tabindex: 0 });
    tipOn(hit, p.strong, p.lines);
    svg.appendChild(hit);
  });
  return svg;
}
