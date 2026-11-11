/*
 * parse.js — read a workout the way it gets typed into a notes app.
 *
 * Handles the two shapes those notes take:
 *
 *   Weighted pull-ups              an exercise, then one bullet per set
 *   * 5 reps at +45 lb
 *   * 5 at +35
 *
 *   Core, 2 rounds                 a section, then one bullet per exercise
 *   * Hanging leg lifts × 10
 *   * Standing oblique bends × 10/side, 45 lb
 *
 * plus "Label: a, b, c" lines (Prehab, Cooldown) and a title/date header.
 * It is a best effort by design: the result lands in the editor to be checked,
 * and anything it cannot place is kept as a note rather than dropped.
 */

import { KG_PER_LB } from './compute.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SIDE = '(\\/\\s*side|per side|each side|a side|\\/\\s*leg|per leg|each leg)';
const SECS = '(sec(?:ond)?s?\\b|s\\b)';
const X = '[×x✕*]';

function cap(s) {
  s = String(s || '').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/* ------------------------------------------------------------------ Dates */

export function parseDate(line, fallbackYear) {
  const t = String(line || '').trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(t);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : fallbackYear;
    return y + '-' + pad(m[1]) + '-' + pad(m[2]);
  }
  // "Monday, Nov 9, 2026" / "Nov 9" / "9 November 2026"
  const cleaned = t.replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*[,.]?\s+/, '');
  m = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(cleaned);
  let month = m ? MONTHS.indexOf(m[1].slice(0, 3)) : -1;
  if (m && month >= 0) return (m[3] || fallbackYear) + '-' + pad(month + 1) + '-' + pad(m[2]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?(?:,?\s+(\d{4}))?$/.exec(cleaned);
  month = m ? MONTHS.indexOf(m[2].slice(0, 3)) : -1;
  if (m && month >= 0) return (m[3] || fallbackYear) + '-' + pad(month + 1) + '-' + pad(m[1]);
  return null;
}

/* ----------------------------------------------------------------- Labels */

export function guessType(text) {
  const t = String(text || '').toLowerCase();
  if (/\bupper\b/.test(t)) return 'upper';
  if (/\blower\b|\blegs?\b/.test(t)) return 'lower';
  if (/\bfull[- ]?body\b/.test(t)) return 'full';
  if (/\bswim/.test(t)) return 'swim';
  if (/\b(run|jog|tempo|intervals?)\b/.test(t)) return 'run';
  if (/\b(bike|ride|cycl\w*|spin)\b/.test(t)) return 'bike';
  if (/\bmobility\b|\byoga\b|\bstretch/.test(t)) return 'mobility';
  return '';
}

/* ------------------------------------------------------------------- Sets */

function weightKg(value, unit, defaultUnit) {
  const u = (unit || defaultUnit || 'lb').toLowerCase().startsWith('k') ? 'kg' : 'lb';
  return u === 'kg' ? Number(value) : Number(value) * KG_PER_LB;
}

function repeat(set, n) {
  return Array.from({ length: Math.max(1, n) }, () => Object.assign({}, set));
}

/** A bullet under an exercise name: one set, or "3 sets of 10, 8 and 8". */
function parseSetLine(line, unit) {
  let t = line.replace(/^set\s*\d+\s*[:.)-]\s*/i, '').trim();
  let paren = '';
  t = t.replace(/\s*\(([^)]*)\)\s*/g, function (_, inner) {
    paren = paren ? paren + ', ' + inner : inner;
    return ' ';
  }).trim();

  let m = new RegExp('^(\\d+)\\s*sets?\\s*(?:of|' + X + ')\\s*(.+)$', 'i').exec(t);
  if (m) {
    const nums = (m[2].match(/\d+/g) || []).map(Number);
    const sets = nums.length === 1 ? repeat({ reps: nums[0] }, Number(m[1])) : nums.map((r) => ({ reps: r }));
    return { sets: sets, exerciseNote: paren };
  }
  m = new RegExp('^(\\d+)\\s*(?:reps?)?\\s*(?:at|@|' + X + ')\\s*(\\+)?\\s*(\\d+(?:\\.\\d+)?)\\s*(lbs?|kg)?\\b\\s*(.*)$', 'i').exec(t);
  if (m) {
    const set = { reps: Number(m[1]), weight_kg: weightKg(m[3], m[4], unit) };
    const note = [m[5], paren].filter(Boolean).join(', ');
    if (note) set.note = note;
    return { sets: [set], bw: Boolean(m[2]) };
  }
  m = new RegExp('^(\\d+)\\s*-?\\s*' + SECS + '\\s*(.*)$', 'i').exec(t);
  if (m) {
    const set = { secs: Number(m[1]) };
    const note = [m[3], paren].filter(Boolean).join(', ');
    if (note) set.note = note;
    return { sets: [set] };
  }
  m = /^(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:reps?)?\b\s*(.*)$/i.exec(t);
  if (m) {
    const set = { reps: Number(m[1]) };
    if (m[2]) set.reps_to = Number(m[2]);
    const note = [m[3].replace(/^[,;]\s*/, ''), paren].filter(Boolean).join(', ');
    if (note) set.note = note;
    return { sets: [set] };
  }
  return { sets: [], exerciseNote: line };
}

/** The part after a name: "4 × 6/side, front foot elevated" or "× 10/side, 45 lb". */
function parseSetsExpr(rest, rounds, unit) {
  const out = { sets: [], per_side: false, notes: [] };
  const segs = rest.split(/\s*,\s*/).filter(Boolean);
  if (!segs.length) return out;
  const first = segs.shift();
  const side = (s) => {
    if (s) out.per_side = true;
  };
  const tail = (s) => {
    const t = String(s || '').replace(/^[,;]\s*/, '').trim();
    if (t) out.notes.push(t);
  };
  const reps = (a, b) => (b ? { reps: Number(a), reps_to: Number(b) } : { reps: Number(a) });
  let m;

  if ((m = new RegExp('^(\\d+)\\s*of\\s*(\\d+)\\s*(?:planned\\s*)?sets?\\s*' + X + '\\s*(\\d+)\\s*' + SIDE + '?\\s*(.*)$', 'i').exec(first))) {
    out.sets = repeat({ reps: Number(m[3]) }, Number(m[1]));
    side(m[4]);
    out.notes.push(m[1] + ' of ' + m[2] + ' planned sets');
    tail(m[5]);
  } else if ((m = new RegExp('^(\\d+)\\s*' + X + '\\s*(\\d+)(?:\\s*[-–]\\s*(\\d+))?\\s*' + SECS + '?\\s*' + SIDE + '?\\s*(.*)$', 'i').exec(first))) {
    out.sets = repeat(m[4] ? { secs: Number(m[2]) } : reps(m[2], m[3]), Number(m[1]));
    side(m[5]);
    tail(m[6]);
  } else if ((m = new RegExp('^' + X + '\\s*(\\d+)(?:\\s*[-–]\\s*(\\d+))?\\s*' + SECS + '?\\s*' + SIDE + '?\\s*(.*)$', 'i').exec(first))) {
    out.sets = repeat(m[3] ? { secs: Number(m[1]) } : reps(m[1], m[2]), rounds);
    side(m[4]);
    tail(m[5]);
  } else if ((m = new RegExp('^(\\d+)\\s*-?\\s*' + SECS + '\\s*(?:hold)?\\s*' + SIDE + '?\\s*(.*)$', 'i').exec(first))) {
    out.sets = repeat({ secs: Number(m[1]) }, rounds);
    side(m[3]);
    tail(m[4]);
  } else if ((m = new RegExp('^(\\d+)(?:\\s*[-–]\\s*(\\d+))?\\s*(?:reps?)?\\s*' + SIDE + '?\\s*(.*)$', 'i').exec(first))) {
    out.sets = repeat(reps(m[1], m[2]), rounds);
    side(m[3]);
    tail(m[4]);
  } else {
    out.notes.push(first);
  }

  for (const seg of segs) {
    const w = /^(\+)?\s*(\d+(?:\.\d+)?)\s*(lbs?|kg)$/i.exec(seg);
    if (w && out.sets.length) {
      for (const s of out.sets) s.weight_kg = weightKg(w[2], w[3], unit);
      if (w[1]) out.bw = true;
    } else {
      out.notes.push(seg);
    }
  }
  return out;
}

function splitName(text) {
  let name = text;
  let rest = '';
  const colon = text.indexOf(':');
  if (colon > 0) {
    name = text.slice(0, colon);
    rest = text.slice(colon + 1).trim();
  } else {
    const m = new RegExp('^(.*?[a-z)])\\s+((?:\\d+\\s*' + X + '|[×✕]|x(?=\\s*\\d))\\s*\\d.*)$', 'i').exec(text);
    if (m) {
      name = m[1];
      rest = m[2];
    }
  }
  let aside = '';
  name = name.replace(/\s*\(([^)]*)\)\s*$/, function (_, inner) {
    aside = inner;
    return '';
  });
  return { name: cap(name), rest: rest, aside: aside };
}

/** A bullet under a section heading: one exercise, occasionally two. */
function parseItem(text, section, rounds, unit) {
  const { name, rest, aside } = splitName(text);
  const segs = rest.split(/\s*,\s*/).filter(Boolean);
  const paired = new RegExp('^[a-z].*?\\s+\\d+\\s*' + X + '\\s*\\d', 'i');

  // "Calf finisher: straight-knee raises 2 × 10-12, bent-knee soleus 2 × 12-15"
  if (segs.length > 1 && segs.every((s) => paired.test(s))) {
    return segs.map(function (seg) {
      const inner = splitName(seg);
      const expr = parseSetsExpr(inner.rest, rounds, unit);
      return finish({ name: inner.name, section: section, sets: expr.sets, per_side: expr.per_side, bw: expr.bw }, [name].concat(expr.notes));
    });
  }
  const expr = rest ? parseSetsExpr(rest, rounds, unit) : { sets: [], notes: [] };
  return [finish({ name: name, section: section, sets: expr.sets, per_side: expr.per_side, bw: expr.bw }, [aside].concat(expr.notes))];
}

function finish(ex, notes) {
  const note = notes.filter(Boolean).join(', ');
  const out = { name: ex.name, sets: ex.sets || [] };
  if (ex.section) out.section = ex.section;
  if (note) out.note = cap(note);
  if (ex.per_side) out.per_side = true;
  if (ex.bw) out.bw = true;
  return out;
}

/* ------------------------------------------------------------------- Main */

/**
 * @param {string} text
 * @param {{year?: number|string, weightUnit?: 'lb'|'kg'}} opts
 */
export function parseNotes(text, opts) {
  const unit = (opts && opts.weightUnit) || 'lb';
  const year = String((opts && opts.year) || new Date().getFullYear());
  const out = { title: '', date: '', type: '', tags: [], exercises: [], notes: '' };
  const loose = [];

  const lines = String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(function (raw) {
      const m = /^(\s*)(?:[*•·◦‣▪\-–—]|\d+[.)])\s+(.*)$/.exec(raw);
      if (m) return { bullet: true, text: m[2].trim() };
      // No bullet character, but indented under something: treat as one.
      if (/^(\t| {2,})\S/.test(raw)) return { bullet: true, text: raw.trim() };
      return { bullet: false, text: raw.trim() };
    })
    .filter((l) => l.text);

  // Header: a title line and a date line before the first bullet.
  let i = 0;
  const head = [];
  while (i < lines.length && !lines[i].bullet && head.length < 3) {
    const next = lines[i + 1];
    if (next && next.bullet) break; // this line introduces the first block
    head.push(lines[i].text);
    i++;
  }
  const dateAt = head.findIndex((t) => parseDate(t, year));
  if (dateAt >= 0) {
    out.date = parseDate(head[dateAt], year);
    const titleLine = head.slice(0, dateAt)[0] || '';
    const comma = titleLine.indexOf(',');
    out.title = (comma > 0 ? titleLine.slice(0, comma) : titleLine).trim();
    out.tags = comma > 0 ? titleLine.slice(comma + 1).split(/\s*[\/,]\s*/).map((t) => t.trim()).filter(Boolean) : [];
    out.type = guessType(out.title) || guessType(titleLine);
    for (const extra of head.slice(dateAt + 1)) loose.push(extra);
    for (const extra of head.slice(1, dateAt)) loose.push(extra);
  } else {
    i = 0; // no header after all: read everything as the body
  }

  while (i < lines.length) {
    const line = lines[i];
    if (line.bullet) {
      // Bullets with no heading above them: each is an exercise.
      out.exercises.push(...parseItem(line.text, '', 1, unit));
      i++;
      continue;
    }
    const items = [];
    let j = i + 1;
    while (j < lines.length && lines[j].bullet) items.push(lines[j++].text);

    if (!items.length) {
      const label = /^([^:]{2,40}):\s*(.+)$/.exec(line.text);
      if (label && !/\d\s*[×x]\s*\d/.test(label[2])) {
        // "Cooldown: child's pose, downward dog and other stretches"
        for (const name of label[2].split(/\s*,\s*|\s+and\s+/).filter(Boolean)) {
          out.exercises.push({ name: cap(name.replace(/\.$/, '')), section: cap(label[1]), sets: [] });
        }
      } else if (label || new RegExp('\\d\\s*' + X + '\\s*\\d').test(line.text)) {
        out.exercises.push(...parseItem(line.text, '', 1, unit));
      } else {
        loose.push(line.text);
      }
      i = j;
      continue;
    }

    const setLines = items.every((t) => /^(set\s*\d+\b|\d)/i.test(t));
    if (setLines) {
      const comma = line.text.indexOf(',');
      const base = splitName(comma > 0 ? line.text.slice(0, comma) : line.text.replace(/:$/, ''));
      const ex = { name: base.name, sets: [], bw: false };
      const notes = [base.aside, comma > 0 ? line.text.slice(comma + 1).trim() : ''];
      for (const item of items) {
        const parsed = parseSetLine(item, unit);
        ex.sets.push(...parsed.sets);
        if (parsed.bw) ex.bw = true;
        if (parsed.exerciseNote) notes.push(parsed.exerciseNote);
      }
      out.exercises.push(finish(ex, notes));
    } else {
      const section = cap(line.text.replace(/:$/, ''));
      const rounds = /(\d+)\s*rounds?\b/i.exec(section);
      for (const item of items) out.exercises.push(...parseItem(item, section, rounds ? Number(rounds[1]) : 1, unit));
    }
    i = j;
  }

  out.notes = loose.join('\n');
  return out;
}
