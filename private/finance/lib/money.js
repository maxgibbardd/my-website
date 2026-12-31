/*
 * money.js: reading and writing amounts. Money is whole cents inside the app
 * and only becomes text here.
 */

/**
 * "$1,234.56", "1234", "1.2k", "-50" -> cents. Empty text is null (nothing
 * entered); anything unreadable is NaN, which callers treat as a mistake.
 */
export function parseMoney(text) {
  const s = String(text == null ? '' : text).replace(/[$,\s]/g, '').toLowerCase();
  if (!s) return null;
  const m = /^(-)?(\d+(?:\.\d*)?|\.\d+)([km])?$/.exec(s);
  if (!m) return NaN;
  const scale = m[3] === 'k' ? 1e3 : m[3] === 'm' ? 1e6 : 1;
  const cents = Math.round(parseFloat(m[2]) * scale * 100);
  return m[1] ? -cents : cents;
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$12,480": whole dollars, the way a balance is read. `cents: true` keeps the pennies. */
export function dollars(cents, opts) {
  if (cents === null || cents === undefined) return '—';
  const abs = Math.abs(cents) / 100;
  const body = opts && opts.cents ? exact.format(abs) : whole.format(Math.round(abs));
  const negative = cents < 0 && body !== '0';
  return (negative ? '−' : opts && opts.sign && cents > 0 ? '+' : '') + '$' + body;
}

/** What goes in an input box when editing: plain digits, pennies only if there are any. */
export function editable(cents) {
  if (cents === null || cents === undefined) return '';
  const v = cents / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function scaled(value, digitsFor) {
  const abs = Math.abs(value);
  for (const [limit, suffix] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (abs >= limit) {
      const n = abs / limit;
      return n.toFixed(digitsFor(n)).replace(/\.0+$/, '') + suffix;
    }
  }
  return whole.format(Math.round(abs));
}

/** "$12.9K", "$4.2M": for axis ticks and labels on a chart, where the full figure does not fit. */
export function compact(cents) {
  if (cents === null || cents === undefined) return '—';
  const v = cents / 100;
  return (v < 0 ? '−' : '') + '$' + scaled(v, (n) => (n >= 100 ? 0 : 1));
}

const fine = (n) => (n >= 10 ? 1 : 2);

/** A plain-dollar figure of any size: $1.52T, $160.3B, $1.98B. Used for company values. */
export function big(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return (amount < 0 ? '−' : '') + '$' + scaled(amount, fine);
}

/** A count of any size: 754M, 12.1B. */
export function count(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return scaled(n, fine);
}

export function price(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return (amount < 0 ? '−' : '') + '$' + exact.format(Math.abs(amount));
}

export function percent(fraction, digits) {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return '—';
  const text = Math.abs(fraction * 100).toFixed(digits === undefined ? 1 : digits);
  const zero = Number(text) === 0;
  return (zero ? '' : fraction < 0 ? '−' : '+') + text + '%';
}

/** How long since a moment, the way a person would say it. */
export function ago(iso, now) {
  const mins = Math.round(((now || Date.now()) - Date.parse(iso)) / 60000);
  if (!(mins >= 1)) return 'just now';
  if (mins < 60) return mins + ' min ago';
  if (mins < 36 * 60) return Math.round(mins / 60) + ' h ago';
  return Math.round(mins / 1440) + ' days ago';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-12" -> "Nov 12", with the year when it is not the one named. */
export function day(iso, thisYear) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return MONTHS[m - 1] + ' ' + d + (thisYear !== undefined && y === thisYear ? '' : ', ' + y);
}

/** "2026-11" -> "Nov" or "Nov 2026". */
export function month(ym, withYear) {
  const [y, m] = ym.split('-').map(Number);
  return MONTHS[m - 1] + (withYear ? ' ' + y : '');
}
