import { api } from './session.js';
import { roots, route } from './roots.js';

const form = document.getElementById('login');
const input = document.getElementById('password');
const button = document.getElementById('submit');
const msg = document.getElementById('msg');
const setup = document.getElementById('setup');

const lock = document.getElementById('lock');
const canvas = document.getElementById('roots');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The main roots come down from the surface to the password box.
const under = roots(canvas, function () {
  const at = canvas.getBoundingClientRect();
  const box = lock.getBoundingClientRect();
  const top = box.top - at.top;
  const mid = box.left - at.left + box.width / 2;
  if (!box.width) return [[{ x: at.width / 2, y: -4 }, { x: at.width / 2, y: at.height * 0.5 }]];
  const label = 46; // clear of the words above the box
  const paths = [-0.36, 0, 0.36].map(function (k, i) {
    const from = { x: mid + (i - 1) * 12, y: -4 };
    return k ? route(from, { x: mid + k * box.width, y: top - label }) : [from, { x: mid, y: top - label }];
  });
  // And two that pass it by on either side, on their way further down.
  for (const side of [-1, 1]) {
    const reach = Math.min(at.width / 2 - 14, box.width * 0.5 + Math.min(260, at.width * 0.17));
    const x = mid + side * reach;
    const drop = at.height * 0.04;
    const bend = reach - 24;
    const past = [{ x: mid + side * 24, y: -4 }, { x: mid + side * 24, y: drop }, { x: x, y: drop + bend }, { x: x, y: Math.max(drop + bend + 40, at.height * 0.86) }];
    past.idle = true;
    paths.push(past);
  }
  return paths;
});

// Only ever return to a page on the private side of this site.
function destination() {
  const next = new URLSearchParams(location.search).get('next') || '';
  return /^\/private(\/|$)/.test(next) && !next.includes('//') && !next.includes('\\') ? next : '/private/';
}

function showSetup(missing) {
  form.hidden = true;
  setup.hidden = false;
  const list = setup.querySelector('ul');
  list.textContent = '';
  for (const name of missing || []) {
    const li = document.createElement('li');
    li.textContent = name;
    list.appendChild(li);
  }
}

api('auth/session', { stay: true })
  .then(function (out) {
    if (out.authenticated) location.replace(destination());
    else input.focus();
  })
  .catch(function (err) {
    if (err.status === 503) showSetup(err.body.missing);
  });

form.addEventListener('submit', async function (event) {
  event.preventDefault();
  msg.textContent = '';
  button.disabled = true;
  try {
    await api('auth/login', { method: 'POST', body: { password: input.value }, stay: true });
    document.body.dataset.open = '1';
    under.surge('good');
    setTimeout(() => location.replace(destination()), calm ? 0 : 420);
  } catch (err) {
    if (err.status === 503) return showSetup(err.body.missing);
    under.surge('bad');
    msg.textContent = err.message;
    input.select();
  } finally {
    button.disabled = false;
  }
});
