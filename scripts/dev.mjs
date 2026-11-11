#!/usr/bin/env node
/*
 * dev.mjs — run the whole site locally, private side included, with no accounts.
 *
 *   npm run dev            http://localhost:8000
 *   PORT=3000 npm run dev
 *
 * It does what Vercel does for this project and nothing more: serves the static
 * files, runs middleware.js in front of /private, and hands /api/* to
 * api/index.js. Data goes to .data/store.json unless .env.local names a real
 * database.
 *
 * With no .env.local the password is "dev". That default exists only here; the
 * deployed API refuses to start without real settings.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quiet = process.env.MG_QUIET === '1';

/* ------------------------------------------------------------ Environment */

const envFile = path.join(root, '.env.local');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const { hashPassword } = await import('../api/_lib/auth.js');
const notes = [];

if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL && !process.env.MG_DATA_FILE) {
  process.env.MG_DATA_FILE = path.join(root, '.data', 'store.json');
  notes.push('data      .data/store.json (local file)');
}
if (!process.env.SESSION_SECRET) {
  const file = path.join(root, '.data', 'dev-secret');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('base64url'));
  process.env.SESSION_SECRET = fs.readFileSync(file, 'utf8').trim();
}
if (!process.env.PRIVATE_PASSWORD_HASH) {
  process.env.PRIVATE_PASSWORD_HASH = hashPassword('dev');
  notes.push('password  dev (local default, set PRIVATE_PASSWORD_HASH in .env.local to change)');
}

const { default: api } = await import('../api/index.js');
const middleware = await import('../middleware.js');

/* ----------------------------------------------------------------- Static */

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8'
};

// Mirrors .vercelignore and the api/_lib redirect: these never reach a browser.
const HIDDEN = /^\/(api|scripts|test|node_modules|\.|package(-lock)?\.json|vercel\.json|middleware\.js|README\.md)/;

const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const privateHeaders = (vercel.headers.find((h) => h.source.startsWith('/private')) || { headers: [] }).headers;

function serveStatic(req, res, pathname) {
  if (HIDDEN.test(pathname) || pathname.includes('/.')) return notFound(res);
  let file = path.join(root, decodeURIComponent(pathname));
  if (file !== root && !file.startsWith(root + path.sep)) return notFound(res);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound(res);
  res.statusCode = 200;
  res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
  if (pathname.startsWith('/private')) {
    for (const h of privateHeaders) res.setHeader(h.key, h.value);
  }
  fs.createReadStream(file).pipe(res);
}

function notFound(res) {
  res.statusCode = 404;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end('404');
}

function matchesMiddleware(pathname) {
  return pathname === '/private' || pathname.startsWith('/private/');
}

/* ----------------------------------------------------------------- Server */

const server = http.createServer(async function (req, res) {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      if (url.pathname.startsWith('/api/_lib')) {
        res.statusCode = 307;
        res.setHeader('location', '/');
        return res.end();
      }
      return await api(req, res);
    }
    if (matchesMiddleware(url.pathname)) {
      const out = await middleware.default(new Request(url, { headers: req.headers }));
      if (!out.headers.get('x-middleware-next')) {
        res.statusCode = out.status;
        out.headers.forEach((v, k) => res.setHeader(k, v));
        return res.end();
      }
    }
    serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.statusCode = 500;
    res.end('500');
  }
});

const port = Number(process.env.PORT) || 8000;
server.listen(port, function () {
  if (quiet) return;
  console.log('\n  http://localhost:' + port + '            public site');
  console.log('  http://localhost:' + port + '/private/   private side\n');
  for (const n of notes) console.log('  ' + n);
  if (notes.length) console.log('');
});
