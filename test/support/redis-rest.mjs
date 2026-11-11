/*
 * A stand-in for Upstash's REST endpoint, backed by a real redis-server.
 *
 * It accepts the same requests (POST / with one command, POST /pipeline with
 * several, a bearer token) and forwards them to Redis over its wire protocol,
 * so the RedisRest driver is tested against real command semantics rather than
 * an imitation of them.
 */

import http from 'node:http';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

function encode(args) {
  let out = '*' + args.length + '\r\n';
  for (const a of args) {
    const s = String(a);
    out += '$' + Buffer.byteLength(s) + '\r\n' + s + '\r\n';
  }
  return out;
}

/** Minimal RESP2 reader: enough for strings, integers, nil, errors and arrays. */
function reader(onReply) {
  let buf = Buffer.alloc(0);
  function parse(at) {
    const end = buf.indexOf('\r\n', at);
    if (end < 0) return null;
    const line = buf.toString('utf8', at + 1, end);
    const next = end + 2;
    switch (String.fromCharCode(buf[at])) {
      case '+':
        return { v: line, next: next };
      case '-':
        return { v: { error: line }, next: next };
      case ':':
        return { v: Number(line), next: next };
      case '$': {
        const n = Number(line);
        if (n < 0) return { v: null, next: next };
        if (buf.length < next + n + 2) return null;
        return { v: buf.toString('utf8', next, next + n), next: next + n + 2 };
      }
      case '*': {
        const n = Number(line);
        if (n < 0) return { v: null, next: next };
        const items = [];
        let pos = next;
        for (let i = 0; i < n; i++) {
          const r = parse(pos);
          if (!r) return null;
          items.push(r.v);
          pos = r.next;
        }
        return { v: items, next: pos };
      }
      default:
        throw new Error('unexpected reply byte');
    }
  }
  return function (chunk) {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (!buf.length) return;
      const r = parse(0);
      if (!r) return;
      buf = buf.subarray(r.next);
      onReply(r.v);
    }
  };
}

export function redisAvailable() {
  return spawnSync('redis-server', ['--version']).status === 0;
}

export async function startRedisRest(token) {
  const redisPort = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn('redis-server', ['--port', String(redisPort), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });

  let sock = null;
  for (let i = 0; i < 50 && !sock; i++) {
    sock = await new Promise(function (resolve) {
      const s = net.connect(redisPort, '127.0.0.1');
      s.once('connect', () => resolve(s));
      s.once('error', () => setTimeout(() => resolve(null), 100));
    });
  }
  if (!sock) throw new Error('redis-server did not start');

  const waiting = [];
  sock.on('data', reader((reply) => waiting.shift()(reply)));
  const run = (args) =>
    new Promise(function (resolve) {
      waiting.push(resolve);
      sock.write(encode(args));
    });
  const shape = (reply) => (reply && reply.error ? { error: reply.error } : { result: reply });

  const server = http.createServer(function (req, res) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async function () {
      if (req.headers.authorization !== 'Bearer ' + token) {
        res.statusCode = 401;
        return res.end('{"error":"Unauthorized"}');
      }
      const input = JSON.parse(body);
      res.setHeader('content-type', 'application/json');
      if (req.url === '/pipeline') {
        const out = [];
        for (const command of input) out.push(shape(await run(command)));
        return res.end(JSON.stringify(out));
      }
      res.end(JSON.stringify(shape(await run(input))));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  return {
    url: 'http://127.0.0.1:' + server.address().port,
    token: token,
    async stop() {
      sock.destroy();
      proc.kill();
      await new Promise((r) => server.close(r));
    }
  };
}
