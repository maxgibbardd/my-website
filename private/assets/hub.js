import { api, signOut } from './session.js';

document.getElementById('signout').addEventListener('click', signOut);

// The page is already behind the door; this fills in the one live number.
api('workouts')
  .then(function (out) {
    const n = out.workouts.length;
    const last = out.workouts[0];
    const el = document.getElementById('log-status');
    if (!last) {
      el.textContent = 'Empty';
      return;
    }
    const d = new Date(last.date + 'T00:00:00');
    el.textContent = n + (n === 1 ? ' session' : ' sessions') + ' · last ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  })
  .catch(function () {});
