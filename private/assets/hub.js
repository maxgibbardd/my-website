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
  .catch(function () {
    document.getElementById('log-status').textContent = '';
  });

// When the books were last touched. No amounts here: this page is one glance over a shoulder from public.
api('finance')
  .then(function (out) {
    const el = document.getElementById('fin-status');
    const dates = out.accounts.flatMap((a) => a.history.map((e) => e[0])).sort();
    if (!out.accounts.length) {
      el.textContent = 'Empty';
      return;
    }
    const n = out.accounts.filter((a) => !a.closed).length;
    const last = dates.length ? new Date(dates[dates.length - 1] + 'T00:00:00') : null;
    el.textContent = n + (n === 1 ? ' account' : ' accounts') + (last ? ' · updated ' + last.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
  })
  .catch(function () {
    document.getElementById('fin-status').textContent = '';
  });
