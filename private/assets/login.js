import { api } from './session.js';

const form = document.getElementById('login');
const input = document.getElementById('password');
const button = document.getElementById('submit');
const msg = document.getElementById('msg');
const setup = document.getElementById('setup');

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
    location.replace(destination());
  } catch (err) {
    if (err.status === 503) return showSetup(err.body.missing);
    msg.textContent = err.message;
    input.select();
  } finally {
    button.disabled = false;
  }
});
