/*
 * fake-simplefin.mjs: a stand-in for SimpleFIN Bridge, answering the way the real one
 * answered its demo account in November 2026 (protocol version 2):
 *
 *   POST /simplefin/claim/<token>   the access URL as plain text, once; then 403
 *   GET  /simplefin/accounts        { errlist, accounts, connections }
 *       a wrong login               403 with an errlist entry "gen.auth"
 *       more than 90 days asked     capped, with an errlist entry "gen.api"
 *
 * Tests put accounts in `state.accounts` and watch what the site asks for.
 */

import http from 'node:http';

export async function startFakeSimpleFin() {
  const state = {
    accounts: [],
    connections: [{ conn_id: 'CON-1', name: 'First Bank - Me', org_id: 'ORG-1', org_name: 'First Bank', org_url: 'https://firstbank.example', sfin_url: 'https://bridge.example/simplefin' }],
    errlist: [],
    tokens: new Map(), // claim token -> used?
    logins: new Set(),
    calls: [],
    status: 200, // set to 402 or 500 to make /accounts fail
    careless: false, // send pending and undated transactions whether or not they were asked for
    down: false,
    serial: 0
  };
  let base = '';

  const server = http.createServer(function (req, res) {
    const url = new URL(req.url, 'http://x');
    const json = (status, body) => {
      res.statusCode = status;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (state.down) return req.socket.destroy();

    const claim = /^\/simplefin\/claim\/(.+)$/.exec(url.pathname);
    if (claim && req.method === 'POST') {
      state.calls.push({ what: 'claim', token: claim[1] });
      if (state.tokens.get(claim[1]) !== false) {
        res.statusCode = 403;
        return res.end('Forbidden (was it already claimed?)');
      }
      state.tokens.set(claim[1], true);
      const user = 'u' + ++state.serial;
      const pass = 'secret-pass-' + state.serial;
      state.logins.add(user + ':' + pass);
      res.setHeader('content-type', 'text/plain');
      return res.end(base.replace('//', '//' + user + ':' + pass + '@') + '/simplefin');
    }

    if (url.pathname === '/simplefin/accounts' && req.method === 'GET') {
      const auth = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString('utf8');
      state.calls.push({ what: 'accounts', query: Object.fromEntries(url.searchParams), at: Date.now() });
      if (!state.logins.has(auth)) return json(403, { errlist: [{ code: 'gen.auth', msg: 'Forbidden' }], accounts: [], connections: [] });
      if (state.status !== 200) return json(state.status, {});
      const errlist = state.errlist.slice();
      let start = Number(url.searchParams.get('start-date')) || 0;
      const now = state.now ? state.now() / 1000 : Date.now() / 1000;
      if (start && now - start > 90 * 86400) {
        start = now - 90 * 86400;
        errlist.push({ code: 'gen.api', msg: 'Requested date range exceeds limit of 90 days and was capped.' });
      }
      const pending = url.searchParams.get('pending') === '1';
      const bare = url.searchParams.get('balances-only') === '1';
      return json(200, {
        errlist: errlist,
        accounts: state.accounts.map((a) =>
          Object.assign({ currency: 'USD', 'available-balance': a.balance, holdings: [], conn_id: 'CON-1' }, a, {
            transactions: bare ? [] : (a.transactions || []).filter((t) => state.careless || (t.pending ? pending : t.posted >= start))
          })
        ),
        connections: state.connections
      });
    }
    res.statusCode = 404;
    res.end();
  });

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = 'http://127.0.0.1:' + server.address().port;
  return {
    origin: base,
    state: state,
    /** A fresh setup token, the way the Bridge hands one to its user: a base64-encoded claim URL. */
    token() {
      const id = 'TOKEN-' + ++state.serial;
      state.tokens.set(id, false);
      return Buffer.from(base + '/simplefin/claim/' + id).toString('base64');
    },
    reset() {
      state.accounts = [];
      state.errlist = [];
      state.calls = [];
      state.status = 200;
      state.down = false;
      state.careless = false;
      state.now = null;
      state.logins.clear();
      state.tokens.clear();
    },
    requests: () => state.calls.filter((x) => x.what === 'accounts'),
    stop: () => new Promise((ok) => server.close(ok))
  };
}

/** A transaction as the Bridge sends one. `when` is an ISO date-time. */
export function tx(id, when, amount, description, extra) {
  const posted = Math.floor(Date.parse(when) / 1000);
  return Object.assign({ id: String(id), posted: posted, amount: amount, description: description || 'Something', payee: description || 'Someone', memo: '', transacted_at: posted, mcc: null }, extra || {});
}
