/*
 * feeds.js — the bank feeds seen as one. Plaid is how banks are connected;
 * SimpleFIN keeps working for a link made before Plaid was added.
 */

import * as plaid from './plaid.js';
import * as simplefin from './simplefin.js';
import { localDate, readLink, spendingFeed } from './linked.js';

/** One line on how the last syncs went, out of however many feeds there are. */
function together(list) {
  const ran = list.filter(Boolean);
  if (!ran.length) return null;
  const bad = ran.find((s) => !s.ok);
  return Object.assign(
    {
      at: ran.map((s) => s.at).sort()[0],
      ok: !bad,
      accounts: ran.reduce((n, s) => n + (s.accounts || 0), 0),
      created: ran.flatMap((s) => s.created || []),
      errors: ran.flatMap((s) => s.errors || [])
    },
    bad ? { problem: bad.problem, bank: bad.bank || null } : null
  );
}

export async function summary(c) {
  const [old, p] = await Promise.all([simplefin.summary(c), plaid.summary(c)]);
  const link = Object.assign({}, old.link, {
    connected: old.link.connected || p.items.length > 0,
    simplefin: old.link.connected,
    last_sync: together([old.link.last_sync, p.last_sync]),
    plaid: { configured: p.configured, sandbox: p.sandbox, pending: p.pending, filling: p.filling, items: p.items }
  });
  return { link: link, auto: old.auto };
}

/** Sync everything there is. One feed being refused (too soon, over quota) does not stop the other. */
export async function sync(c, opts) {
  const jobs = [];
  if (plaid.plaidConfigured(c.env) && (await plaid.hasItems(c))) jobs.push(plaid.sync);
  if ((await simplefin.summary(c)).link.connected) jobs.push(simplefin.sync);
  // With nothing linked, SimpleFIN's own answer says so.
  if (!jobs.length) return simplefin.sync(c, opts);
  const out = [];
  let refused = null;
  for (const job of jobs) {
    try {
      out.push(await job(c, opts));
    } catch (err) {
      if (!err.status) throw err;
      refused = err;
    }
  }
  if (!out.length) throw refused;
  const ran = out.filter((r) => r.ran);
  if (!ran.length) return out[0];
  const bad = ran.find((r) => !r.ok);
  return Object.assign({ ran: true, ok: !bad, accounts: ran.reduce((n, r) => n + (r.accounts || 0), 0), created: ran.flatMap((r) => r.created || []), filling: ran.some((r) => r.filling) }, bad ? { problem: bad.problem, bank: bad.bank || null } : null);
}

/** Linked accounts' spending, covered up to the last good sync. */
export async function spending(c) {
  const [{ link }, kept] = await Promise.all([summary(c), readLink(c.store)]);
  const at = link.last_sync && link.last_sync.at;
  return spendingFeed(c, at ? localDate(Date.parse(at), kept.tz || 'America/New_York') : null);
}
