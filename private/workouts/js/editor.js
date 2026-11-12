/*
 * editor.js — logging a workout, or changing one.
 *
 * Built for a phone in a gym: big targets, numeric keypads, "+ set" copies the
 * set above, and whatever has been typed is saved as a draft on every keystroke
 * so a dropped connection or a closed tab loses nothing.
 */

import { h, mount, icon, toast } from '/private/assets/dom.js';
import { state, createWorkout, patchWorkout, deleteWorkout } from './store.js';
import * as f from './format.js';
import { allTypes, typeOf, familyOf, familiesMatch } from '../lib/types.js';
import { exerciseKey, exerciseVolumeKg, addDays } from '../lib/compute.js';
import { parseNotes } from '../lib/parse.js';

const DRAFT_PREFIX = 'mg.workouts.draft.v1:';

let dialog = null;
let draft = null;
let original = null; // payload of the workout as it was when opened, for diffing
let mode = 'new';
let dirty = false;
let saveTimer = null;

/* ----------------------------------------------------------------- Drafts */

function blankDraft(date) {
  return { id: null, date: date || state.today, type: '', title: '', tags: '', duration: '', effort: '', distance: '', elev: '', avg_hr: '', calories: '', volume: '', notes: '', exercises: [] };
}

function setDraft(s, settings, bw) {
  return {
    reps: s.reps != null ? String(s.reps) + (s.reps_to ? '-' + s.reps_to : '') : '',
    weight: s.weight_kg != null ? f.weightNumber(s.weight_kg, settings) : '',
    secs: s.secs != null ? String(s.secs) : '',
    note: s.note || ''
  };
}

function exerciseDraft(e, settings) {
  return { name: e.name || '', section: e.section || '', note: e.note || '', per_side: Boolean(e.per_side), bw: Boolean(e.bw), sets: (e.sets || []).map((s) => setDraft(s, settings)) };
}

function draftFrom(w, settings) {
  const family = familyOf(w.type, settings);
  const m = w.metrics || {};
  return {
    id: w.id,
    date: w.date,
    type: w.type,
    title: w.title || '',
    tags: (w.tags || []).join(', '),
    duration: f.durationInput(w.duration_s),
    effort: w.effort != null ? String(w.effort) : '',
    distance: m.distance_m != null ? f.distanceFromMetres(m.distance_m, family, settings) : '',
    elev: m.elev_m != null ? f.elevationFromMetres(m.elev_m, settings) : '',
    avg_hr: m.avg_hr != null ? String(Math.round(m.avg_hr)) : '',
    calories: m.calories != null ? String(Math.round(m.calories)) : '',
    volume: m.volume_kg != null ? f.weightNumber(m.volume_kg, settings) : '',
    notes: w.notes || '',
    exercises: (w.exercises || []).map((e) => exerciseDraft(e, settings))
  };
}

function number(text) {
  const t = String(text == null ? '' : text).replace(/,/g, '').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** The draft as the server stores it: SI units, real numbers, empty rows dropped. */
function payloadFrom(d, settings) {
  const family = familyOf(d.type, settings);
  const dist = number(d.distance);
  const elev = number(d.elev);
  const vol = number(d.volume);
  const secs = f.parseDuration(d.duration);
  return {
    date: d.date,
    type: d.type,
    title: d.title.trim(),
    tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
    duration_s: secs === undefined ? null : secs,
    effort: number(d.effort),
    notes: d.notes.trim(),
    metrics: {
      distance_m: dist === null ? null : Math.round(f.distanceToMetres(dist, family, settings) * 10) / 10,
      elev_m: elev === null ? null : Math.round(f.elevationToMetres(elev, settings) * 10) / 10,
      avg_hr: number(d.avg_hr),
      calories: number(d.calories),
      volume_kg: vol === null ? null : f.toKg(vol, settings)
    },
    exercises: d.exercises
      .filter((e) => e.name.trim())
      .map(function (e) {
        const out = { name: e.name.trim(), sets: [] };
        if (e.section.trim()) out.section = e.section.trim();
        if (e.note.trim()) out.note = e.note.trim();
        if (e.per_side) out.per_side = true;
        if (e.bw) out.bw = true;
        for (const s of e.sets) {
          const set = {};
          const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(String(s.reps).trim());
          const reps = range ? Number(range[1]) : number(s.reps);
          const weight = number(s.weight);
          const time = number(s.secs);
          if (reps !== null) set.reps = reps;
          if (range) set.reps_to = Number(range[2]);
          if (weight !== null) set.weight_kg = f.toKg(weight, settings);
          if (time !== null) set.secs = time;
          if (s.note.trim()) set.note = s.note.trim();
          if (Object.keys(set).length) out.sets.push(set);
        }
        return out;
      })
  };
}

/** Only what changed. Untouched fields are left out so a sync's values are not locked in by accident. */
function diff(before, after) {
  const patch = {};
  for (const key of Object.keys(after)) {
    if (key === 'metrics') continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) patch[key] = after[key];
  }
  const metrics = {};
  for (const key of Object.keys(after.metrics)) {
    if (before.metrics[key] !== after.metrics[key]) metrics[key] = after.metrics[key];
  }
  if (Object.keys(metrics).length) patch.metrics = metrics;
  return patch;
}

function draftKey() {
  return DRAFT_PREFIX + (draft && draft.id ? draft.id : 'new');
}

function stash() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(function () {
    try {
      localStorage.setItem(draftKey(), JSON.stringify(draft));
    } catch (e) {
      /* no storage: the form still works, it just cannot survive a reload */
    }
  }, 300);
}

function unstash(key) {
  clearTimeout(saveTimer);
  try {
    localStorage.removeItem(key || draftKey());
  } catch (e) {
    /* nothing to clear */
  }
}

function stashed(id) {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_PREFIX + (id || 'new')) || 'null');
    return raw && Array.isArray(raw.exercises) ? raw : null;
  } catch (e) {
    return null;
  }
}

function touch() {
  dirty = true;
  stash();
}

/* ---------------------------------------------------------------- History */

function lastTime(name, beforeDate, skipId) {
  const key = exerciseKey(name);
  if (!key) return null;
  for (const w of state.workouts) {
    if (w.id === skipId || w.date > beforeDate) continue;
    const e = (w.exercises || []).find((x) => exerciseKey(x.name) === key && (x.sets || []).length);
    if (e) return { workout: w, exercise: e };
  }
  return null;
}

function knownNames() {
  const seen = new Map();
  for (const w of state.workouts) {
    for (const e of w.exercises || []) {
      const key = exerciseKey(e.name);
      if (key && !seen.has(key)) seen.set(key, e.name);
    }
  }
  return [...seen.values()];
}

function knownSections() {
  const seen = new Set(['Warm-up', 'Main work', 'Core', 'Prehab', 'Cooldown']);
  for (const w of state.workouts) for (const e of w.exercises || []) if (e.section) seen.add(e.section);
  return [...seen];
}

/* ------------------------------------------------------------------- View */

function field(label, control, hint) {
  return h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, label), control, hint ? h('span', { class: 'fld-hint' }, hint) : null);
}

function textInput(key, attrs) {
  return h('input', Object.assign({ type: 'text', value: draft[key], oninput: (e) => { draft[key] = e.target.value; touch(); } }, attrs || {}));
}

function drawNumbers(box) {
  const settings = state.settings;
  const family = familyOf(draft.type, settings);
  const cardio = family === 'run' || family === 'bike' || family === 'swim' || family === 'other';
  const durHint = h('span', { class: 'fld-hint' });
  const showDur = function () {
    const s = f.parseDuration(draft.duration);
    durHint.textContent = s === undefined ? 'Try 58, 1:13 or 32:10' : s ? '= ' + (s % 60 ? f.clock(s) : f.duration(s)) : 'minutes, or h:mm';
    durHint.classList.toggle('is-bad', s === undefined);
  };
  const dur = h('input', { type: 'text', inputmode: 'text', autocomplete: 'off', placeholder: cardio ? '32:10' : '60', value: draft.duration, oninput: (e) => { draft.duration = e.target.value; showDur(); touch(); } });
  showDur();

  const computed = payloadFrom(draft, settings).exercises.reduce((sum, e) => sum + exerciseVolumeKg(e, settings.bodyweight_kg), 0);

  mount(
    box,
    h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Time'), dur, durHint),
    cardio ? field('Distance', textInput('distance', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0' }), f.distanceUnit(family, settings)) : null,
    cardio ? field('Climb', textInput('elev', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0' }), f.elevationUnit(settings)) : null,
    !cardio
      ? field(
          'Total volume',
          textInput('volume', { inputmode: 'decimal', autocomplete: 'off', placeholder: computed ? f.volume(computed, settings).replace(/ \w+$/, '') : '0' }),
          f.weightUnit(settings) + (computed ? ', leave blank to add up the sets' : ', if you are not listing exercises')
        )
      : null,
    field('Avg heart rate', textInput('avg_hr', { inputmode: 'numeric', autocomplete: 'off', placeholder: '—' }), 'bpm'),
    field('Effort', textInput('effort', { inputmode: 'numeric', autocomplete: 'off', placeholder: '—' }), '1 easy to 10 all out')
  );
}

function setRow(ex, si, redraw) {
  const s = ex.sets[si];
  const settings = state.settings;
  const bind = (key) => (e) => {
    s[key] = e.target.value;
    touch();
  };
  const onEnter = function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (si === ex.sets.length - 1) addSet(ex);
    redraw({ ex: ex, set: Math.min(si + 1, ex.sets.length - 1) });
  };
  const noteShown = Boolean(s.note) || s._note;
  return h(
    'li',
    { class: 'set-row' },
    h('span', { class: 'set-n' }, si + 1),
    h('input', { class: 'in-reps', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '—', 'aria-label': 'Set ' + (si + 1) + ' reps', value: s.reps, oninput: bind('reps'), onkeydown: onEnter }),
    h('span', { class: 'set-x', 'aria-hidden': 'true' }, '@'),
    h('input', { class: 'in-weight', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '—', 'aria-label': 'Set ' + (si + 1) + ' weight in ' + f.weightUnit(settings), value: s.weight, oninput: bind('weight'), onkeydown: onEnter }),
    h('input', { class: 'in-secs', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '—', 'aria-label': 'Set ' + (si + 1) + ' seconds', value: s.secs, oninput: bind('secs'), onkeydown: onEnter }),
    h(
      'button',
      { class: 'mini' + (noteShown ? ' is-on' : ''), type: 'button', title: 'Note on this set', 'aria-label': 'Note on set ' + (si + 1), onclick: () => { s._note = !noteShown; redraw({ ex: ex, set: si, note: true }); } },
      icon('edit', 15)
    ),
    h('button', { class: 'mini', type: 'button', 'aria-label': 'Remove set ' + (si + 1), onclick: () => { ex.sets.splice(si, 1); touch(); redraw(); } }, icon('close', 15)),
    noteShown ? h('input', { class: 'in-note', type: 'text', autocomplete: 'off', placeholder: 'Note on this set', 'aria-label': 'Set ' + (si + 1) + ' note', value: s.note, oninput: bind('note') }) : null
  );
}

function addSet(ex) {
  const prev = ex.sets[ex.sets.length - 1];
  ex.sets.push(prev ? { reps: prev.reps, weight: prev.weight, secs: prev.secs, note: '' } : { reps: '', weight: '', secs: '', note: '' });
  touch();
}

function drawExercises(box, focus) {
  const settings = state.settings;
  const redraw = (fx) => drawExercises(box, fx);

  const cards = draft.exercises.map(function (ex, ei) {
    const hint = h('div', { class: 'last-time-box' });
    const drawHint = function () {
      const prior = ex.name ? lastTime(ex.name, draft.date, draft.id) : null;
      const filled = ex.sets.some((s) => s.reps || s.weight || s.secs);
      mount(
        hint,
        prior
          ? h(
              'p',
              { class: 'last-time' },
              h('span', null, 'Last time, ' + f.dateMedium(prior.workout.date) + ': '),
              h('b', null, f.setsSummary(prior.exercise, settings)),
              !filled
                ? h(
                    'button',
                    {
                      class: 'textbtn',
                      type: 'button',
                      onclick: function () {
                        ex.sets = prior.exercise.sets.map((s) => setDraft(s, settings));
                        ex.per_side = Boolean(prior.exercise.per_side);
                        ex.bw = Boolean(prior.exercise.bw);
                        touch();
                        redraw({ ex: ex, set: 0 });
                      }
                    },
                    'Start from it'
                  )
                : null
            )
          : null
      );
    };
    drawHint();

    const toggle = (key, label, title) =>
      h('button', { class: 'pill' + (ex[key] ? ' is-on' : ''), type: 'button', 'aria-pressed': ex[key] ? 'true' : 'false', title: title, onclick: () => { ex[key] = !ex[key]; touch(); redraw(); } }, label);

    return h(
      'li',
      { class: 'ex-card', dataset: { index: ei } },
      h(
        'div',
        { class: 'ex-card-head' },
        h('input', {
          class: 'in-name',
          type: 'text',
          list: 'known-exercises',
          autocomplete: 'off',
          placeholder: 'Exercise',
          'aria-label': 'Exercise ' + (ei + 1) + ' name',
          value: ex.name,
          // The hint follows the typing. Showing it on blur instead would shift the
          // layout under the very tap that caused the blur, and the tap would miss.
          oninput: (e) => { ex.name = e.target.value; touch(); drawHint(); }
        }),
        h('button', { class: 'mini', type: 'button', 'aria-label': 'Move up', disabled: ei === 0, onclick: () => { draft.exercises.splice(ei - 1, 0, draft.exercises.splice(ei, 1)[0]); touch(); redraw(); } }, icon('up', 15)),
        h('button', { class: 'mini', type: 'button', 'aria-label': 'Move down', disabled: ei === draft.exercises.length - 1, onclick: () => { draft.exercises.splice(ei + 1, 0, draft.exercises.splice(ei, 1)[0]); touch(); redraw(); } }, icon('down', 15)),
        h('button', { class: 'mini', type: 'button', 'aria-label': 'Remove exercise', onclick: () => { draft.exercises.splice(ei, 1); touch(); redraw(); } }, icon('trash', 15))
      ),
      hint,
      h(
        'div',
        { class: 'ex-card-opts' },
        h('input', { class: 'in-section', type: 'text', list: 'known-sections', autocomplete: 'off', placeholder: 'Section (optional)', 'aria-label': 'Section', value: ex.section, oninput: (e) => { ex.section = e.target.value; touch(); } }),
        toggle('per_side', 'Per side', 'Reps are for each side'),
        toggle('bw', '+ Bodyweight', 'Weight is added to bodyweight, like a weighted pull-up')
      ),
      ex.sets.length
        ? h(
            'ol',
            { class: 'set-rows' },
            h('li', { class: 'set-row set-cols', 'aria-hidden': 'true' }, h('span'), h('span', null, 'reps'), h('span'), h('span', null, (ex.bw ? '+ ' : '') + f.weightUnit(settings)), h('span', null, 'or sec'), h('span'), h('span')),
            ex.sets.map((_, si) => setRow(ex, si, redraw))
          )
        : null,
      h(
        'div',
        { class: 'ex-card-foot' },
        h('button', { class: 'textbtn', type: 'button', onclick: () => { addSet(ex); redraw({ ex: ex, set: ex.sets.length - 1 }); } }, icon('plus', 15), ex.sets.length ? 'Set' : 'Add sets'),
        h('input', { class: 'in-exnote', type: 'text', autocomplete: 'off', placeholder: 'Note', 'aria-label': 'Note on this exercise', value: ex.note, oninput: (e) => { ex.note = e.target.value; touch(); } })
      )
    );
  });

  mount(
    box,
    h('ol', { class: 'ex-cards' }, cards),
    h(
      'button',
      {
        class: 'add-ex',
        type: 'button',
        onclick: function () {
          const prev = draft.exercises[draft.exercises.length - 1];
          const ex = { name: '', section: prev ? prev.section : '', note: '', per_side: false, bw: false, sets: [] };
          draft.exercises.push(ex);
          touch();
          redraw({ ex: ex, keep: 'name' });
        }
      },
      icon('plus', 18),
      draft.exercises.length ? 'Add exercise' : 'Add exercises (optional)'
    )
  );

  if (focus && focus.ex) {
    const card = box.querySelector('.ex-card[data-index="' + draft.exercises.indexOf(focus.ex) + '"]');
    if (!card) return;
    let target = null;
    if (focus.keep === 'name') target = card.querySelector('.in-name');
    else if (focus.note) target = card.querySelectorAll('.set-row:not(.set-cols)')[focus.set] && card.querySelectorAll('.set-row:not(.set-cols)')[focus.set].querySelector('.in-note');
    else if (focus.set != null) target = card.querySelectorAll('.set-row:not(.set-cols)')[focus.set] && card.querySelectorAll('.set-row:not(.set-cols)')[focus.set].querySelector('.in-reps');
    if (target) {
      target.focus();
      if (target.select && focus.keep !== 'name') target.select();
    }
  }
}

function draw(notice) {
  const settings = state.settings;
  const types = allTypes(settings).filter((t) => !t.placeholder || t.id === draft.type);
  const numbers = h('div', { class: 'ed-numbers' });
  const exBox = h('div', { class: 'ed-exercises' });
  const msg = h('p', { class: 'ed-msg', role: 'alert' });
  const saveBtn = h('button', { class: 'primary', type: 'submit' }, mode === 'edit' ? 'Save changes' : 'Save workout');

  const typeChips = h(
    'div',
    { class: 'chips', role: 'radiogroup', 'aria-label': 'Label' },
    types.map((t) =>
      h(
        'button',
        {
          class: 'chip chip-btn' + (draft.type === t.id ? ' is-on' : ''),
          type: 'button',
          role: 'radio',
          'aria-checked': draft.type === t.id ? 'true' : 'false',
          dataset: { type: t.id, family: t.family },
          onclick: function () {
            draft.type = t.id;
            touch();
            for (const b of typeChips.children) {
              const on = b.dataset.type === t.id;
              b.classList.toggle('is-on', on);
              b.setAttribute('aria-checked', on ? 'true' : 'false');
            }
            titleInput.placeholder = t.name;
            drawNumbers(numbers);
            drawStub();
          }
        },
        h('i', { 'aria-hidden': 'true' }),
        t.short
      )
    )
  );

  const titleInput = textInput('title', { placeholder: draft.type ? typeOf(draft.type, settings).name : 'Upper Body Heavy', autocomplete: 'off' });
  const dateInput = h('input', { type: 'date', value: draft.date, max: addDays(state.today, 1), required: true, oninput: (e) => { draft.date = e.target.value; touch(); drawStub(); } });
  const quick = (label, d) => h('button', { class: 'pill' + (draft.date === d ? ' is-on' : ''), type: 'button', onclick: () => { draft.date = d; dateInput.value = d; touch(); draw(); } }, label);

  // A watch may already have logged this session. Offer to add to it rather than double up.
  const stubBox = h('div');
  function drawStub() {
    mount(stubBox);
    if (mode !== 'new' || !draft.type) return;
    const fam = familyOf(draft.type, settings);
    const stub = state.workouts.find((w) => w.date === draft.date && (w.sources || []).length && !(w.exercises || []).length && familiesMatch(familyOf(w.type, settings), fam));
    if (!stub) return;
    const src = stub.sources[0].provider === 'strava' ? 'Strava' : 'Garmin';
    stubBox.appendChild(
      h(
        'div',
        { class: 'banner' },
        h('p', null, src + ' already recorded “' + (stub.title || 'a workout') + '” on this day' + (stub.duration_s ? ' (' + f.duration(stub.duration_s) + ')' : '') + '.'),
        h(
          'button',
          {
            class: 'textbtn',
            type: 'button',
            onclick: function () {
              const typed = draft;
              unstash();
              mode = 'edit';
              original = payloadFrom(draftFrom(stub, settings), settings);
              draft = Object.assign(draftFrom(stub, settings), { type: typed.type, title: typed.title || '', tags: typed.tags, notes: typed.notes, exercises: typed.exercises });
              if (typed.duration) draft.duration = typed.duration;
              touch();
              draw('Adding to the session ' + src + ' recorded. Its time and heart rate are kept.');
            }
          },
          'Add my details to it'
        )
      )
    );
  }

  const pasteArea = h('textarea', { rows: 6, placeholder: 'Paste a workout as you wrote it in your notes: a title, a date, exercises with their sets.', 'aria-label': 'Workout notes to read' });
  const paste = h(
    'details',
    { class: 'paste' },
    h('summary', null, 'Paste from notes'),
    pasteArea,
    h(
      'div',
      { class: 'paste-foot' },
      h(
        'button',
        {
          class: 'secondary',
          type: 'button',
          onclick: function () {
            const read = parseNotes(pasteArea.value, { year: state.today.slice(0, 4), weightUnit: settings.units.weight });
            if (!read.exercises.length && !read.title && !read.notes) return toast('Nothing in there I could read as a workout.', 'error');
            if (read.title) draft.title = read.title;
            if (read.date) draft.date = read.date;
            if (read.type) draft.type = read.type;
            if (read.tags.length) draft.tags = read.tags.join(', ');
            if (read.notes) draft.notes = [draft.notes, read.notes].filter(Boolean).join('\n');
            draft.exercises = draft.exercises.filter((e) => e.name.trim()).concat(read.exercises.map((e) => exerciseDraft(e, { units: settings.units })));
            touch();
            draw('Read ' + read.exercises.length + ' exercise' + (read.exercises.length === 1 ? '' : 's') + '. Check them over before saving.');
          }
        },
        'Read it in'
      ),
      h('span', { class: 'fld-hint' }, 'Nothing is saved until you press Save.')
    )
  );

  const form = h(
    'form',
    {
      class: 'ed',
      novalidate: true,
      onsubmit: async function (e) {
        e.preventDefault();
        msg.textContent = '';
        if (!draft.date) return (msg.textContent = 'Pick a date.');
        if (!draft.type) return (msg.textContent = 'Pick a label: what kind of session was it?');
        if (f.parseDuration(draft.duration) === undefined) return (msg.textContent = 'I could not read that time. Try 58, 1:13 or 32:10.');
        const payload = payloadFrom(draft, settings);
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
        const key = draftKey();
        try {
          let saved;
          if (mode === 'edit') {
            const patch = diff(original, payload);
            saved = Object.keys(patch).length ? await patchWorkout(draft.id, patch) : null;
          } else {
            saved = await createWorkout(payload);
          }
          unstash(key);
          dirty = false;
          dialog.close();
          toast(saved ? (mode === 'edit' ? 'Saved.' : 'Logged.') : 'No changes.');
          if (saved && onSaved) onSaved(saved);
        } catch (err) {
          msg.textContent = err.message + (err.status === 0 ? '' : ' Your entry is still here.');
          saveBtn.disabled = false;
          saveBtn.textContent = mode === 'edit' ? 'Save changes' : 'Save workout';
        }
      },
      onkeydown: function (e) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit();
        // Enter in a one-line field should not submit a half-finished workout.
        else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.defaultPrevented) e.preventDefault();
      }
    },
    h(
      'header',
      { class: 'ed-head' },
      h('h2', null, mode === 'edit' ? 'Edit workout' : 'Log workout'),
      h('button', { class: 'mini', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close', 20))
    ),
    h(
      'div',
      { class: 'ed-body' },
      notice
        ? h(
            'div',
            { class: 'banner' },
            h('p', null, notice.text || notice),
            notice.discard ? h('button', { class: 'textbtn', type: 'button', onclick: notice.discard }, 'Discard it') : null
          )
        : null,
      stubBox,
      h('div', { class: 'ed-when' }, field('Date', dateInput), h('div', { class: 'quick' }, quick('Today', state.today), quick('Yesterday', addDays(state.today, -1)))),
      h('div', { class: 'fld' }, h('span', { class: 'fld-label' }, 'Label'), typeChips),
      h('div', { class: 'ed-two' }, field('Title', titleInput), field('Tags', textInput('tags', { placeholder: 'ATG, Calisthenics', autocomplete: 'off' }), 'comma separated')),
      numbers,
      mode === 'new' || !draft.exercises.length ? paste : null,
      h('h3', { class: 'ed-h' }, 'Exercises'),
      exBox,
      field('Notes', h('textarea', { rows: 3, placeholder: 'How it went, what to change next time.', oninput: (e) => { draft.notes = e.target.value; touch(); } }, draft.notes)),
      h('datalist', { id: 'known-exercises' }, knownNames().map((n) => h('option', { value: n }))),
      h('datalist', { id: 'known-sections' }, knownSections().map((n) => h('option', { value: n })))
    ),
    h(
      'footer',
      { class: 'ed-foot' },
      msg,
      h('button', { class: 'secondary', type: 'button', onclick: () => dialog.close() }, 'Close'),
      saveBtn
    )
  );

  mount(dialog, form);
  drawNumbers(numbers);
  drawExercises(exBox);
  drawStub();
}

/* ------------------------------------------------------------------- Open */

let onSaved = null;

function ensureDialog() {
  if (dialog) return;
  dialog = document.getElementById('editor');
  dialog.addEventListener('close', function () {
    if (dirty) toast('Draft kept. It will be here when you come back.');
    document.documentElement.classList.remove('has-dialog');
  });
}

function show(notice) {
  ensureDialog();
  draw(notice);
  document.documentElement.classList.add('has-dialog');
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.ed-body').scrollTop = 0;
}

function discardInto(make) {
  return function () {
    unstash();
    dirty = false;
    make();
  };
}

/** A fresh entry. `seed` pre-fills it: { date } from the calendar, or a whole workout to repeat. */
export function openNew(seed, saved) {
  onSaved = saved || null;
  mode = 'new';
  original = null;
  const kept = !seed ? stashed(null) : null;
  if (kept) {
    draft = kept;
    dirty = true;
    return show({ text: 'Picked up the entry you had started.', discard: discardInto(() => openNew({ date: state.today }, saved)) });
  }
  draft = blankDraft(seed && seed.date);
  dirty = false;
  if (seed && seed.repeat) {
    const w = seed.repeat;
    draft.type = w.type;
    draft.title = w.title || '';
    draft.tags = (w.tags || []).join(', ');
    draft.exercises = (w.exercises || []).map((e) => exerciseDraft(e, state.settings));
    dirty = true;
    stash();
    return show('Started from ' + (w.title || 'that workout') + ' on ' + f.dateMedium(w.date) + '. Change the numbers to what you did today.');
  }
  show();
}

export function openEdit(workout, saved) {
  onSaved = saved || null;
  mode = 'edit';
  original = payloadFrom(draftFrom(workout, state.settings), state.settings);
  const kept = stashed(workout.id);
  if (kept) {
    draft = kept;
    dirty = true;
    return show({ text: 'Showing changes you had not saved.', discard: discardInto(() => openEdit(workout, saved)) });
  }
  draft = draftFrom(workout, state.settings);
  dirty = false;
  show();
}

export { deleteWorkout };
