/*
 * session.js — how every private page talks to the server.
 *
 * One fetch wrapper. If the server says the session is gone, the page leaves
 * for the login screen and comes back to where it was afterwards.
 */

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body || {};
  }
}

export function toLogin() {
  const here = location.pathname + location.search + location.hash;
  location.replace('/private/login.html?next=' + encodeURIComponent(here));
}

export async function api(path, options) {
  const opts = Object.assign({ method: 'GET' }, options || {});
  const init = { method: opts.method, credentials: 'same-origin', headers: {} };
  if (opts.body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res;
  try {
    res = await fetch('/api/' + path.replace(/^\//, ''), init);
  } catch (e) {
    throw new ApiError(0, 'No connection. Nothing was lost; try again when you are back online.');
  }
  let body = null;
  try {
    body = await res.json();
  } catch (e) {
    body = null;
  }
  if (res.status === 401 || (res.status === 503 && body && body.error === 'not_configured')) {
    if (!opts.stay) toLogin();
    throw new ApiError(res.status, (body && body.message) || 'Sign in first.', body);
  }
  if (!res.ok) throw new ApiError(res.status, (body && body.message) || 'The server answered ' + res.status + '.', body);
  return body;
}

export async function signOut() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith('mg.')) localStorage.removeItem(key);
    }
  } catch (e) {
    /* storage unavailable: nothing cached, nothing to clear */
  }
  await api('auth/logout', { method: 'POST', body: {}, stay: true }).catch(() => {});
  location.replace('/private/login.html');
}
