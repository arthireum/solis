// Local preview on this computer only. Rebuilds when a source file changes, so edit and refresh.
//   npm run dev     live market data
//   npm run demo    simulated market, works offline
import http from 'node:http';
import { execFile } from 'node:child_process';
import { statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from './assemble.mjs';

const demo = process.argv.includes('--demo'), port = Number((process.argv.includes('--port') && process.argv[process.argv.indexOf('--port') + 1]) || process.env.PORT || 8787), src = fileURLToPath(new URL('../worker/', import.meta.url));
const env = { ...process.env, MEMELAB_LOCAL: '1' };
const newest = dir => readdirSync(dir, { withFileTypes: true }).reduce((t, f) => f.name === 'index.js' ? t : Math.max(t, f.isDirectory() ? newest(join(dir, f.name)) : statSync(join(dir, f.name)).mtimeMs), 0);
let worker = null, built = 0;
async function current() {
  const t = newest(src);
  if (!worker || t > built) { built = t; assemble(); worker = (await import('../worker/index.js?v=' + t)).default; if (demo) { const a = await import('./demo/overlay.mjs'); worker = a.withOverlay(worker); } }
  return worker;
}

http.createServer(async (req, res) => {
  try {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 65536) { res.writeHead(413); return res.end('Body too large'); } chunks.push(c); }
    const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    headers.set('oai-authenticated-user-id', 'local-dev'); // safe only because this server listens on loopback
    const init = { method: req.method, headers }; if (req.method !== 'GET' && req.method !== 'HEAD') init.body = Buffer.concat(chunks);
    const r = await (await current()).fetch(new Request('http://127.0.0.1:' + port + req.url, init), env);
    res.writeHead(r.status, Object.fromEntries(r.headers.entries())); res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { console.error(e); res.writeHead(500, { 'content-type': 'text/plain' }); res.end('Local server error: ' + e.message); }
}).listen(port, '127.0.0.1', () => {
  const address = 'http://127.0.0.1:' + port + '/';
  console.log('MemeLab ' + (demo ? 'demo ' : '') + 'is running at ' + address);
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], error => {
      if (error) console.log('Open ' + address + ' in your browser.');
    });
  }
});
