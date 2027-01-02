/*
 * charts.js — the finance page's drawings, by hand in SVG.
 *
 * Three colours do three jobs everywhere on the page: blue is what comes in or
 * is owned, orange is what goes out or is owed, and the kit's lime is what is
 * left. Marks are thin, gridlines are hairlines, text is always ink, and every
 * chart answers hover and keyboard focus with the same figures.
 */

import { h } from '/private/assets/dom.js';
import { tipOn } from '/private/assets/tip.js';
import { compact, dollars, day, month as monthName } from '../lib/money.js';

let serial = 0;

function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * pow) return m * pow;
  return 10 * pow;
}

/** Round axis values covering lo..hi, about `want` steps apart. */
function axis(lo, hi, want) {
  if (hi === lo) hi = lo + 1;
  const step = niceStep((hi - lo) / want);
  const first = Math.floor(lo / step) * step;
  const ticks = [];
  for (let i = 0; first + i * step < hi + step - step * 1e-9; i++) ticks.push(first + i * step);
  return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks: ticks };
}

const ms = (iso) => Date.parse(iso + 'T00:00:00Z');

/** A row for the tooltip: a short stroke of the series colour, the value, then what it is. */
function keyRow(kind, value, label) {
  return h('span', { class: 'tip-row' }, h('i', { class: 'tip-key is-' + kind }), h('b', null, value), ' ' + label);
}

/** First-of-month ticks across a date range, thinned until their labels have room. */
function monthTicks(t0, t1, px, minGap) {
  const out = [];
  const d = new Date(t0);
  d.setUTCDate(1);
  if (d.getTime() < t0) d.setUTCMonth(d.getUTCMonth() + 1);
  for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) out.push(d.getTime());
  if (out.length < 2) return out;
  const spacing = px(out[1]) - px(out[0]);
  const every = Math.max(1, Math.ceil(minGap / Math.max(1, spacing)));
  // Count back from the newest so the latest month is always one of the labels.
  return out.filter((_, i) => (out.length - 1 - i) % every === 0);
}

/* ------------------------------------------------------ Net worth, drawn */

/**
 * Two lines and the gap between them. points: [{ date, own, owe, yours }],
 * oldest first, at least two. The gap is shaded lime where more is owned than
 * owed and amber where it is the other way round.
 */
export function balanceChart(points, opts) {
  const width = opts.width;
  const height = opts.height || 260;
  const pad = { top: 16, right: 62, bottom: 28, left: 6 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const values = points.flatMap((p) => [p.own, p.owe]);
  const y = axis(Math.min(0, ...values), Math.max(...values), 4);
  const t0 = ms(points[0].date);
  const t1 = ms(points[points.length - 1].date);
  const pxT = (t) => (t1 === t0 ? pad.left + innerW / 2 : pad.left + ((t - t0) / (t1 - t0)) * innerW);
  const px = (p) => pxT(ms(p.date));
  const py = (v) => pad.top + (1 - (v - y.lo) / (y.hi - y.lo)) * innerH;
  const id = 'bc' + ++serial;
  const year = Number(points[points.length - 1].date.slice(0, 4));

  const svg = h('svg', { class: 'chart chart-balance', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });

  for (const v of y.ticks) {
    svg.appendChild(h('line', { class: v === 0 ? 'grid is-zero' : 'grid', x1: pad.left, x2: width - pad.right, y1: py(v), y2: py(v) }));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right + 8, y: py(v) + 4 }, compact(v)));
  }
  const ticks = monthTicks(t0, t1, pxT, 58);
  ticks.forEach(function (t, i) {
    const d = new Date(t);
    const label = monthName(d.toISOString().slice(0, 7), d.getUTCMonth() === 0 || i === 0);
    const x = pxT(t);
    // A label near either edge is pinned to it instead of being centred half off the plot.
    const anchor = x < pad.left + 24 ? 'start' : x > width - pad.right - 24 ? 'end' : 'middle';
    svg.appendChild(h('text', { class: 'axis', x: anchor === 'start' ? Math.max(x, pad.left) : anchor === 'end' ? Math.min(x, width - pad.right) : x, y: height - 8, 'text-anchor': anchor }, label));
  });
  if (!ticks.length) {
    svg.appendChild(h('text', { class: 'axis', x: pad.left, y: height - 8 }, day(points[0].date, year)));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right, y: height - 8, 'text-anchor': 'end' }, day(points[points.length - 1].date, year)));
  }

  const along = (key) => points.map((p) => px(p).toFixed(1) + ',' + py(p[key]).toFixed(1));
  const own = along('own');
  const owe = along('owe');
  const xa = px(points[0]).toFixed(1);
  const xb = px(points[points.length - 1]).toFixed(1);
  const bottom = pad.top + innerH;
  const band = 'M' + own.join('L') + 'L' + owe.slice().reverse().join('L') + 'Z';
  svg.appendChild(
    h(
      'defs',
      null,
      h('clipPath', { id: id + 'u' }, h('path', { d: 'M' + own.join('L') + 'L' + xb + ',' + bottom + 'L' + xa + ',' + bottom + 'Z' })),
      h('clipPath', { id: id + 'o' }, h('path', { d: 'M' + own.join('L') + 'L' + xb + ',' + pad.top + 'L' + xa + ',' + pad.top + 'Z' }))
    )
  );
  // Under the "own" line the gap is equity; above it, the gap is a shortfall.
  svg.appendChild(h('path', { class: 'band is-yours', d: band, 'clip-path': 'url(#' + id + 'u)' }));
  svg.appendChild(h('path', { class: 'band is-short', d: band, 'clip-path': 'url(#' + id + 'o)' }));
  svg.appendChild(h('polyline', { class: 'line is-minus', points: owe.join(' ') }));
  svg.appendChild(h('polyline', { class: 'line is-plus', points: own.join(' ') }));

  const sparse = points.length <= 24;
  points.forEach(function (p, i) {
    const last = i === points.length - 1;
    if (!sparse && !last) return;
    if (p.carried) return;
    svg.appendChild(h('circle', { class: 'dot is-minus', cx: px(p), cy: py(p.owe), r: last ? 5 : 4 }));
    svg.appendChild(h('circle', { class: 'dot is-plus', cx: px(p), cy: py(p.own), r: last ? 5 : 4 }));
  });

  // Names at the line ends, only where they will not sit on top of each other.
  const end = points[points.length - 1];
  const yOwn = py(end.own);
  const yOwe = py(end.owe);
  const gapPx = Math.abs(yOwn - yOwe);
  if (gapPx >= 30 && innerW > 260) {
    const mid = (yOwn + yOwe) / 2;
    const inside = px(end) - 12;
    svg.appendChild(h('text', { class: 'mark', x: inside, y: mid + 4, 'text-anchor': 'end' }, (end.yours >= 0 ? 'Yours ' : 'Short ') + compact(Math.abs(end.yours))));
  }

  points.forEach(function (p, i) {
    const x = px(p);
    const left = i === 0 ? pad.left : (px(points[i - 1]) + x) / 2;
    const right = i === points.length - 1 ? width - pad.right : (x + px(points[i + 1])) / 2;
    const slot = h('g', { class: 'slot' }, h('line', { class: 'cross', x1: x, x2: x, y1: pad.top, y2: bottom }));
    const hit = h('rect', { class: 'hit', x: left, y: pad.top, width: Math.max(1, right - left), height: innerH, tabindex: 0 });
    tipOn(hit, day(p.date, year) + (p.carried ? ' (carried in)' : ''), [
      keyRow('plus', dollars(p.own), 'own'),
      keyRow('minus', dollars(p.owe), 'owe'),
      keyRow('result', dollars(p.yours), p.yours >= 0 ? 'yours' : 'short')
    ]);
    slot.appendChild(hit);
    svg.appendChild(slot);
  });
  return svg;
}

/* ------------------------------------------------------- Cash flow, drawn */

/**
 * Money in (up) and out (down) per month around a zero line, with what was
 * left drawn through them. months: [{ month, in, out, net, recorded, partial }].
 */
export function flowChart(months, opts) {
  const width = opts.width;
  const height = opts.height || 250;
  const pad = { top: 16, right: 62, bottom: 28, left: 6 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const up = Math.max(1, ...months.map((m) => Math.max(m.in, m.net)));
  const down = Math.max(1, ...months.map((m) => Math.max(m.out, -m.net)));
  const y = axis(-down, up, 6);
  const py = (v) => pad.top + (1 - (v - y.lo) / (y.hi - y.lo)) * innerH;
  const band = innerW / months.length;
  const bw = Math.min(24, Math.max(5, band * 0.5));
  const cx = (i) => pad.left + band * i + band / 2;
  const zero = py(0);

  const svg = h('svg', { class: 'chart chart-flow', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });
  for (const v of y.ticks) {
    svg.appendChild(h('line', { class: v === 0 ? 'grid is-zero' : 'grid', x1: pad.left, x2: width - pad.right, y1: py(v), y2: py(v) }));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right + 8, y: py(v) + 4 }, compact(Math.abs(v))));
  }

  // Rounded at the far end, square against the zero line, with a hair of ground between the two bars.
  function bar(kind, i, value, partial) {
    if (value <= 0) return;
    const x0 = cx(i) - bw / 2;
    const base = kind === 'plus' ? zero - 1 : zero + 1;
    const tip = kind === 'plus' ? Math.min(py(value), base - 1) : Math.max(py(-value), base + 1);
    const r = Math.min(4, bw / 2, Math.abs(tip - base));
    const s = kind === 'plus' ? 1 : -1;
    const d = ['M', x0, base, 'V', tip + s * r, 'Q', x0, tip, x0 + r, tip, 'H', x0 + bw - r, 'Q', x0 + bw, tip, x0 + bw, tip + s * r, 'V', base, 'Z'].join(' ');
    svg.appendChild(h('path', { class: 'bar is-' + kind + (partial ? ' is-partial' : ''), d: d }));
  }

  const every = Math.ceil(months.length / Math.max(1, Math.floor(innerW / 44)));
  months.forEach(function (m, i) {
    bar('plus', i, m.in, m.partial);
    bar('minus', i, m.out, m.partial);
    if ((months.length - 1 - i) % every === 0) {
      const jan = m.month.slice(5) === '01';
      svg.appendChild(h('text', { class: 'axis', x: cx(i), y: height - 8, 'text-anchor': 'middle' }, monthName(m.month, jan && months.length > 6)));
    }
  });

  // What was left, as a line. It breaks across months with nothing recorded rather than bridging them.
  let run = [];
  const flush = function () {
    if (run.length > 1) svg.appendChild(h('polyline', { class: 'line is-result', points: run.join(' ') }));
    run = [];
  };
  months.forEach(function (m, i) {
    if (!m.recorded) return flush();
    run.push(cx(i).toFixed(1) + ',' + py(m.net).toFixed(1));
  });
  flush();
  let lastRecorded = -1;
  months.forEach(function (m, i) {
    if (!m.recorded) return;
    lastRecorded = i;
    svg.appendChild(h('circle', { class: 'dot is-result', cx: cx(i), cy: py(m.net), r: 4 }));
  });
  if (lastRecorded >= 0) {
    const m = months[lastRecorded];
    const above = m.net >= 0;
    const yText = above ? Math.min(py(m.net), py(m.in)) - 8 : Math.max(py(m.net), py(-m.out)) + 16;
    const x = Math.min(width - pad.right - 4, Math.max(pad.left + 30, cx(lastRecorded)));
    svg.appendChild(h('text', { class: 'mark', x: x, y: Math.max(11, Math.min(height - pad.bottom - 2, yText)), 'text-anchor': 'middle' }, compact(m.net).replace(/^\$/, '+$')));
  }

  months.forEach(function (m, i) {
    const hit = h('rect', { class: 'hit', x: cx(i) - band / 2, y: pad.top, width: band, height: innerH, tabindex: 0, role: 'button', 'aria-label': monthName(m.month, true) });
    const title = monthName(m.month, true) + (m.partial ? ' (' + (m.partialWhy || 'so far') + ')' : '');
    tipOn(
      hit,
      title,
      m.recorded
        ? [keyRow('plus', dollars(m.in), 'in'), keyRow('minus', dollars(m.out), 'out'), keyRow('result', dollars(m.net, { sign: true }), m.net >= 0 ? 'kept' : 'short'), m.note || null].filter(Boolean)
        : ['Nothing recorded. Click to add it.']
    );
    if (opts.onPick) {
      hit.addEventListener('click', () => opts.onPick(m));
      hit.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          opts.onPick(m);
        }
      });
    }
    svg.appendChild(hit);
  });
  return svg;
}

/* ------------------------------------------------------------- Small ones */

/** A trend with no axes: the shape in quiet ink, the latest value marked in the accent. */
export function spark(values, opts) {
  const width = (opts && opts.width) || 84;
  const height = (opts && opts.height) || 26;
  const svg = h('svg', { class: 'spark', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, 'aria-hidden': 'true' });
  if (values.length < 2) return svg;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i) => 3 + (i / (values.length - 1)) * (width - 8);
  const y = (v) => (hi === lo ? height / 2 : 4 + (1 - (v - lo) / (hi - lo)) * (height - 8));
  svg.appendChild(h('polyline', { class: 'spark-line', points: values.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') }));
  svg.appendChild(h('circle', { class: 'spark-dot', cx: x(values.length - 1), cy: y(values[values.length - 1]), r: 2.5 }));
  return svg;
}

/**
 * Four quarters of earnings per share as four columns around zero, each with
 * its figure, so a year carried by one quarter is visible at a glance.
 */
export function quarterBars(quarters) {
  const width = 236;
  const height = 92;
  const pad = { top: 16, bottom: 18 };
  const innerH = height - pad.top - pad.bottom;
  const hi = Math.max(0, ...quarters.map((q) => q.eps));
  const lo = Math.min(0, ...quarters.map((q) => q.eps));
  const span = hi - lo || 1;
  const py = (v) => pad.top + ((hi - v) / span) * innerH;
  const band = width / quarters.length;
  const bw = 22;
  const svg = h('svg', { class: 'chart chart-eps', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': 'Earnings per share by quarter: ' + quarters.map((q) => q.eps.toFixed(2)).join(', ') });
  svg.appendChild(h('line', { class: 'grid is-zero', x1: 0, x2: width, y1: py(0), y2: py(0) }));
  quarters.forEach(function (q, i) {
    const cx = band * i + band / 2;
    const x0 = cx - bw / 2;
    const pos = q.eps >= 0;
    const base = py(0) + (pos ? -1 : 1);
    const tip = pos ? Math.min(py(q.eps), base - 2) : Math.max(py(q.eps), base + 2);
    const r = Math.min(4, Math.abs(tip - base));
    const s = pos ? 1 : -1;
    const d = ['M', x0, base, 'V', tip + s * r, 'Q', x0, tip, x0 + r, tip, 'H', x0 + bw - r, 'Q', x0 + bw, tip, x0 + bw, tip + s * r, 'V', base, 'Z'].join(' ');
    svg.appendChild(h('path', { class: 'bar ' + (pos ? 'is-plus' : 'is-minus'), d: d }));
    svg.appendChild(h('text', { class: 'value', x: cx, y: pos ? tip - 5 : tip + 12, 'text-anchor': 'middle' }, (q.eps < 0 ? '−' : '') + Math.abs(q.eps).toFixed(2)));
    const [yy, mm] = q.end.split('-').map(Number);
    svg.appendChild(h('text', { class: 'axis', x: cx, y: pos ? py(0) + 13 : py(0) - 6, 'text-anchor': 'middle' }, 'Q' + Math.ceil(mm / 3) + ' ’' + String(yy).slice(2)));
  });
  return svg;
}

/* --------------------------------------------------------- Spending, drawn */

/**
 * What went out each month, one bar per month, with the average of the whole
 * months drawn across them. months: [{ month, total, partial, top: [[name, cents]] }].
 * The picked month is drawn solid and the rest quieter, so the chart doubles
 * as the month picker for the breakdown under it.
 */
export function spendChart(months, opts) {
  const width = opts.width;
  const height = opts.height || 230;
  const pad = { top: 22, right: 62, bottom: 28, left: 6 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const whole = months.filter((m) => !m.partial);
  const average = whole.length ? Math.round(whole.reduce((s, m) => s + m.total, 0) / whole.length) : null;
  const y = axis(0, Math.max(1, average || 0, ...months.map((m) => m.total)), 4);
  const py = (v) => pad.top + (1 - (v - y.lo) / (y.hi - y.lo)) * innerH;
  const band = innerW / months.length;
  const bw = Math.min(34, Math.max(6, band * 0.62));
  const cx = (i) => pad.left + band * i + band / 2;
  const base = py(0);

  const avgY = average !== null && whole.length > 1 ? py(average) : null;
  // The picked bar's figure sits just above it, or clear of the average line if that runs through it.
  const markY = (tip) => Math.max(12, avgY !== null && tip - 18 < avgY && tip - 4 > avgY ? avgY - 7 : tip - 7);

  const svg = h('svg', { class: 'chart chart-spend', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': opts.label });
  for (const v of y.ticks) {
    svg.appendChild(h('line', { class: v === 0 ? 'grid is-zero' : 'grid', x1: pad.left, x2: width - pad.right, y1: py(v), y2: py(v) }));
    svg.appendChild(h('text', { class: 'axis', x: width - pad.right + 8, y: py(v) + 4 }, compact(v)));
  }

  const every = Math.ceil(months.length / Math.max(1, Math.floor(innerW / 44)));
  months.forEach(function (m, i) {
    const picked = m.month === opts.picked;
    if (m.total > 0) {
      const x0 = cx(i) - bw / 2;
      const tip = Math.min(py(m.total), base - 1);
      const r = Math.min(4, bw / 2, base - tip);
      const d = ['M', x0, base, 'V', tip + r, 'Q', x0, tip, x0 + r, tip, 'H', x0 + bw - r, 'Q', x0 + bw, tip, x0 + bw, tip + r, 'V', base, 'Z'].join(' ');
      svg.appendChild(h('path', { class: 'bar is-minus' + (m.partial ? ' is-partial' : '') + (picked ? ' is-picked' : ''), d: d }));
      if (picked) svg.appendChild(h('text', { class: 'mark', x: Math.min(width - pad.right - 4, Math.max(pad.left + 22, cx(i))), y: markY(tip), 'text-anchor': 'middle' }, compact(m.total)));
    }
    if (picked || (months.length - 1 - i) % every === 0) {
      const jan = m.month.slice(5) === '01';
      svg.appendChild(h('text', { class: 'axis' + (picked ? ' is-picked' : ''), x: cx(i), y: height - 8, 'text-anchor': 'middle' }, monthName(m.month, jan && months.length > 6)));
    }
  });

  if (avgY !== null) {
    const ya = avgY;
    svg.appendChild(h('line', { class: 'avg', x1: pad.left, x2: width - pad.right, y1: ya, y2: ya }));
    svg.appendChild(h('text', { class: 'avg-label', x: pad.left + 2, y: ya - 5 }, 'avg ' + compact(average)));
  }

  months.forEach(function (m, i) {
    const label = monthName(m.month, true);
    const hit = h('rect', { class: 'hit', x: cx(i) - band / 2, y: pad.top, width: band, height: innerH, tabindex: 0, role: 'button', 'aria-label': label + ', ' + dollars(m.total) + (m.partial ? ', partial' : '') });
    const lines = [h('span', { class: 'tip-row' }, h('i', { class: 'tip-key is-minus' }), h('b', null, dollars(m.total)), ' spent')];
    for (const [name, cents] of (m.top || []).slice(0, 3)) lines.push(name + ' ' + dollars(cents));
    if (m.partial) lines.push('Not every charge for this month is in yet.');
    tipOn(hit, label, lines);
    if (opts.onPick) {
      hit.addEventListener('click', () => opts.onPick(m.month));
      hit.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          opts.onPick(m.month);
        }
      });
    }
    svg.appendChild(hit);
  });
  return { svg: svg, average: average };
}
