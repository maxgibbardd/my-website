/*
 * A small imitation of Plaid, for the handful of endpoints the site uses, in
 * the shapes its API reference gives (read January 2027):
 *
 *   /link/token/create            a link token and the hosted page's address
 *   /link/token/get               how the owner's visit to that page went
 *   /item/public_token/exchange   once per token; then INVALID_PUBLIC_TOKEN
 *   /accounts/get                 balances
 *   /transactions/sync            pages of changes after a cursor
 *   /item/remove
 *
 * A test plays the owner with `connect(bank)` or `leave()`, and the bank with
 * `post(bank, change)`.
 */

import http from 'node:http';

export async function startFakePlaid() {
  const state = { calls: [], links: new Map(), publics: new Map(), items: new Map(), serial: 0, page: 500, down: false, keys: 'id:shh' };
  let base = '';

  const fail = (code, message) => ({ status: 400, body: { error_type: 'X', error_code: code, error_message: code, display_message: message || null, request_id: 'r' } });
  const ok = (body) => ({ status: 200, body: Object.assign({ request_id: 'r' }, body) });

  const routes = {
    '/link/token/create'(b) {
      const token = 'link-sandbox-' + ++state.serial;
      state.links.set(token, { token: token, ask: b, sessions: [] });
      return ok({ link_token: token, expiration: '2027-01-01T04:00:00Z', hosted_link_url: base + '/hl/' + token });
    },
    '/link/token/get'(b) {
      const link = state.links.get(b.link_token);
      return link ? ok({ link_token: link.token, link_sessions: link.sessions }) : fail('INVALID_LINK_TOKEN');
    },
    '/item/public_token/exchange'(b) {
      const bank = state.publics.get(b.public_token);
      if (!bank) return fail('INVALID_PUBLIC_TOKEN');
      state.publics.delete(b.public_token);
      const n = ++state.serial;
      const item = { item_id: 'item-' + n, access_token: 'access-sandbox-' + n, bank: bank, error: null, mutate: 0, log: [], ready: 'HISTORICAL_UPDATE_COMPLETE' };
      for (const t of bank.transactions || []) item.log.push({ added: t });
      state.items.set(item.access_token, item);
      return ok({ access_token: item.access_token, item_id: item.item_id });
    },
    '/accounts/get'(b, item) {
      return ok({ accounts: item.bank.accounts, item: { item_id: item.item_id } });
    },
    '/transactions/sync'(b, item) {
      const at = b.cursor ? Number(b.cursor.slice(2)) : 0;
      if (item.mutate && at > 0) {
        item.mutate -= 1;
        return fail('TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION');
      }
      const slice = item.log.slice(at, at + state.page);
      const next = at + slice.length;
      const pick = (k) => slice.filter((e) => e[k]).map((e) => e[k]);
      return ok({ added: pick('added'), modified: pick('modified'), removed: pick('removed'), next_cursor: next ? 'c-' + next : '', has_more: next < item.log.length, transactions_update_status: item.ready });
    },
    '/item/remove'(b, item) {
      state.items.delete(item.access_token);
      return ok({});
    }
  };

  const server = http.createServer(async function (req, res) {
    let text = '';
    for await (const chunk of req) text += chunk;
    if (state.down) return req.socket.destroy();
    const body = text ? JSON.parse(text) : {};
    state.calls.push({ path: req.url, body: body });
    let out;
    if (req.headers['plaid-client-id'] + ':' + req.headers['plaid-secret'] !== state.keys) out = fail('INVALID_API_KEYS');
    else if (!routes[req.url]) out = fail('NOT_FOUND');
    else if (body.access_token && req.url !== '/link/token/create') {
      const item = state.items.get(body.access_token);
      out = !item ? fail('ITEM_NOT_FOUND') : item.error && req.url !== '/item/remove' ? fail(item.error) : routes[req.url](body, item);
    } else out = routes[req.url](body);
    res.statusCode = out.status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(out.body));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = 'http://127.0.0.1:' + server.address().port;

  const lastLink = () => [...state.links.values()].pop();
  return {
    origin: base,
    state: state,
    /** The owner signs in to a bank on the hosted page. */
    connect(bank) {
      const token = 'public-sandbox-' + ++state.serial;
      state.publics.set(token, bank);
      const accounts = bank.accounts.map((a) => ({ id: a.account_id, name: a.name, mask: a.mask, type: a.type, subtype: a.subtype }));
      lastLink().sessions.push({ link_session_id: 's', started_at: 'x', finished_at: 'y', exit: null, results: { item_add_results: [{ public_token: token, institution: { name: bank.name, institution_id: bank.id }, accounts: accounts }] } });
      return token;
    },
    /** The owner signs in again to a bank already linked. */
    signedInAgain() {
      lastLink().sessions.push({ link_session_id: 's', started_at: 'x', finished_at: 'y', exit: null, results: { item_add_results: [] } });
    },
    /** The owner opens the page and leaves without finishing. */
    leave() {
      lastLink().sessions.push({ link_session_id: 's', started_at: 'x', finished_at: 'y', exit: { error: null, metadata: { status: 'institution_not_found' } }, results: null });
    },
    item: (name) => [...state.items.values()].filter((i) => i.bank.name === name).pop(),
    paths: () => state.calls.map((x) => x.path),
    reset() {
      Object.assign(state, { calls: [], links: new Map(), publics: new Map(), items: new Map(), page: 500, down: false, keys: 'id:shh' });
    },
    stop: () => new Promise((done) => server.close(done))
  };
}

/** An account as Plaid sends one. */
export function account(id, name, mask, type, subtype, current) {
  return { account_id: id, name: name, official_name: null, mask: mask, type: type, subtype: subtype, balances: { current: current, available: null, limit: null, iso_currency_code: 'USD', unofficial_currency_code: null } };
}

/** A transaction as Plaid sends one: money leaving is positive. */
export function ptx(id, accountId, date, amount, name, group, extra) {
  return Object.assign({ transaction_id: id, account_id: accountId, date: date, authorized_date: date, amount: amount, name: name, merchant_name: null, pending: false, iso_currency_code: 'USD', personal_finance_category: group ? { primary: group.split('_').slice(0, 2).join('_'), detailed: group, confidence_level: 'HIGH' } : null }, extra || {});
}
