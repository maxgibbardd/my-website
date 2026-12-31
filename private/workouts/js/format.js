/*
 * format.js: SI in, what a person reads out. And back again for typed input.
 */

import { KG_PER_LB, M_PER_MI, M_PER_YD, M_PER_FT } from '../lib/compute.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function trim(n, places) {
  const s = n.toFixed(places);
  return places ? s.replace(/\.?0+$/, '') : s;
}

function group(n) {
  return Math.round(n).toLocaleString('en-US');
}

/* Weight ------------------------------------------------------------------- */

export function weightUnit(settings) {
  return settings.units.weight === 'kg' ? 'kg' : 'lb';
}

export function fromKg(kg, settings) {
  return settings.units.weight === 'kg' ? kg : kg / KG_PER_LB;
}

export function toKg(value, settings) {
  return settings.units.weight === 'kg' ? value : value * KG_PER_LB;
}

/** 20.41 kg -> "45" in pounds. Rounded to the half unit a plate can actually make. */
export function weightNumber(kg, settings) {
  return trim(Math.round(fromKg(kg, settings) * 4) / 4, 2);
}

export function volume(kg, settings) {
  return group(fromKg(kg, settings)) + ' ' + weightUnit(settings);
}

/* Distance ----------------------------------------------------------------- */

export function distanceUnit(family, settings) {
  if (family === 'swim') return settings.units.swim === 'm' ? 'm' : 'yd';
  return settings.units.distance === 'km' ? 'km' : 'mi';
}

function metresPer(unit) {
  return unit === 'mi' ? M_PER_MI : unit === 'km' ? 1000 : unit === 'yd' ? M_PER_YD : 1;
}

export function distanceNumber(m, family, settings) {
  const unit = distanceUnit(family, settings);
  const v = m / metresPer(unit);
  if (unit === 'yd' || unit === 'm') return group(v);
  return v >= 100 ? trim(v, 0) : v >= 10 ? trim(v, 1) : v.toFixed(2);
}

export function distance(m, family, settings) {
  return distanceNumber(m, family, settings) + ' ' + distanceUnit(family, settings);
}

export function distanceToMetres(value, family, settings) {
  return value * metresPer(distanceUnit(family, settings));
}

export function distanceFromMetres(m, family, settings) {
  const unit = distanceUnit(family, settings);
  const v = m / metresPer(unit);
  return unit === 'yd' || unit === 'm' ? trim(v, 0) : trim(v, 2);
}

export function elevation(m, settings) {
  return settings.units.distance === 'km' ? group(m) + ' m' : group(m / M_PER_FT) + ' ft';
}

export function elevationUnit(settings) {
  return settings.units.distance === 'km' ? 'm' : 'ft';
}

export function elevationToMetres(v, settings) {
  return settings.units.distance === 'km' ? v : v * M_PER_FT;
}

export function elevationFromMetres(m, settings) {
  return trim(settings.units.distance === 'km' ? m : m / M_PER_FT, 0);
}

/* Time --------------------------------------------------------------------- */

/** 3725 -> "1:02:05", 325 -> "5:25". For anything raced against a clock. */
export function clock(seconds) {
  const s = Math.round(seconds);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return hh ? hh + ':' + String(mm).padStart(2, '0') + ':' + ss : mm + ':' + ss;
}

/** 3725 -> "1h 02m", 1500 -> "25 min". For how long a session took. */
export function duration(seconds) {
  const m = Math.round(seconds / 60);
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
}

export function hours(seconds) {
  const hrs = seconds / 3600;
  return hrs >= 10 ? trim(hrs, 0) + 'h' : trim(hrs, 1) + 'h';
}

/** Typed duration -> seconds. "58", "58m", "1:13", "1:13:16", "1h 13m", "1.5h". */
export function parseDuration(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  let m = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(t);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  m = /^(\d+):(\d{1,2})$/.exec(t);
  // "1:13" is an hour and thirteen minutes; "32:10" is thirty-two minutes ten.
  // Nobody logs a session of under ten minutes to the second, or over ten hours without one.
  if (m) return Number(m[1]) >= 10 ? Number(m[1]) * 60 + Number(m[2]) : Number(m[1]) * 3600 + Number(m[2]) * 60;
  m = /^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:s|utes?)?)?)?$/.exec(t);
  if (m && (m[1] || m[2])) return Math.round(Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60);
  m = /^(\d+(?:\.\d+)?)$/.exec(t);
  if (m) return Math.round(Number(m[1]) * 60);
  return undefined; // typed something, could not read it
}

/** Seconds -> text that parseDuration reads back to the same number. */
export function durationInput(seconds) {
  if (seconds == null) return '';
  const s = Math.round(seconds);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const two = (n) => String(n).padStart(2, '0');
  if (!ss) return hh ? hh + ':' + two(mm) : String(mm);
  if (hh || mm < 10) return hh + ':' + two(mm) + ':' + two(ss);
  return mm + ':' + two(ss);
}

/* Pace --------------------------------------------------------------------- */

/**
 * How fast, in the terms each sport uses: minutes per mile on foot, speed on a
 * bike, time per hundred in the pool.
 */
export function pace(family, metres, seconds, settings) {
  if (!metres || !seconds) return null;
  const unit = distanceUnit(family, settings);
  if (family === 'bike') {
    const speed = metres / metresPer(unit) / (seconds / 3600);
    return { value: trim(speed, 1), unit: unit === 'km' ? 'km/h' : 'mph', sort: -speed };
  }
  if (family === 'swim') {
    const per = (seconds / (metres / metresPer(unit))) * 100;
    return { value: clock(per), unit: '/100' + unit, sort: per };
  }
  const per = seconds / (metres / metresPer(unit));
  return { value: clock(per), unit: '/' + unit, sort: per };
}

export function paceText(family, metres, seconds, settings) {
  const p = pace(family, metres, seconds, settings);
  return p ? p.value + ' ' + p.unit : '';
}

/* Dates -------------------------------------------------------------------- */

function parts(iso) {
  const p = iso.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}

export function dayShort(iso) {
  const d = parts(iso);
  return { weekday: WEEKDAYS[d.getDay()], day: d.getDate(), month: MONTHS[d.getMonth()] };
}

export function dateLong(iso) {
  return parts(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

export function dateMedium(iso) {
  const d = parts(iso);
  return MONTHS[d.getMonth()] + ' ' + d.getDate();
}

export function weekRange(startIso) {
  const a = parts(startIso);
  const b = new Date(a);
  b.setDate(b.getDate() + 6);
  const left = MONTHS[a.getMonth()] + ' ' + a.getDate();
  const right = (a.getMonth() === b.getMonth() ? '' : MONTHS[b.getMonth()] + ' ') + b.getDate();
  return left + ' – ' + right + (a.getFullYear() !== new Date().getFullYear() ? ', ' + a.getFullYear() : '');
}

export function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' d ago';
}

/* Sets --------------------------------------------------------------------- */

/** One set as a person would write it: "5 @ +45", "30", "20 s", "10–12". */
export function setText(exercise, set, settings) {
  const bits = [];
  if (set.reps != null) bits.push(set.reps + (set.reps_to ? '–' + set.reps_to : ''));
  if (set.secs != null) bits.push((bits.length ? '+ ' : '') + (set.secs >= 120 ? clock(set.secs) : set.secs + ' s'));
  let out = bits.join(' ');
  if (set.weight_kg != null) {
    const w = (exercise.bw ? '+' : '') + weightNumber(set.weight_kg, settings);
    out = out ? out + ' @ ' + w : w;
  }
  return out || '—';
}

/**
 * A whole exercise on one line. Identical sets collapse: "4 × 6", not "6, 6, 6, 6".
 */
export function setsSummary(exercise, settings) {
  const sets = exercise.sets || [];
  if (!sets.length) return '';
  const texts = sets.map((s) => setText(exercise, s, settings));
  const same = texts.every((t) => t === texts[0]) && sets.every((s) => !s.note);
  const hasWeight = sets.some((s) => s.weight_kg != null);
  const unit = hasWeight ? ' ' + weightUnit(settings) : '';
  const side = exercise.per_side ? ' /side' : '';
  if (same && sets.length > 1) {
    const one = sets[0];
    if (one.weight_kg == null) return sets.length + ' × ' + texts[0] + side;
    return sets.length + ' × ' + texts[0] + unit + side;
  }
  return texts.join(',  ') + unit + side;
}
