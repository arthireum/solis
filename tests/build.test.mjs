import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assemble } from '../scripts/assemble.mjs';

const dir = fileURLToPath(new URL('../worker/', import.meta.url)), read = p => readFileSync(dir + p, 'utf8');
const js = readdirSync(dir + 'ui/js').map(f => read('ui/js/' + f)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/ \/\/ data-i=.*$/gm, ''), shell = read('ui/index.html'), names = (re, s = js + shell) => new Set([...s.matchAll(re)].map(m => m[1]));

test('the built worker serves the page, every asset it links to, and the install files', async () => {
  assemble(); const worker = (await import('../worker/index.js?t=' + Date.now())).default, get = p => worker.fetch(new Request('http://x' + p), {});
  const page = await (await get('/')).text(); assert.ok(!/\{\{|<!--(head|icons)-->/.test(page), 'no placeholders left');
  const links = [...page.matchAll(/(?:src|href)="(\/[^"#]+)"/g)].map(m => m[1]); assert.ok(links.length >= 7);
  for (const l of [...links, '/sw.js', '/icon-512.png', '/icon-mask-512.png']) { const r = await get(l); assert.equal(r.status, 200, l); assert.ok((await r.arrayBuffer()).byteLength > 100, l); if (l.startsWith('/assets/')) assert.match(r.headers.get('cache-control'), /immutable/); }
  const sw = await (await get('/sw.js')).text(); assert.ok(!sw.includes('{{')); for (const f of JSON.parse(sw.match(/FILES = (\[.*?\])/)[1])) assert.equal((await get(f)).status, 200, f);
  assert.doesNotThrow(() => JSON.parse(read('ui/assets/manifest.json')));
});

test('the page has no inline scripts, so the content policy can stay strict', () => {
  assert.ok(!/<script(?![^>]*\ssrc=)/i.test(shell)); assert.ok(!/\son\w+="/i.test(shell + js.replace(/\bon\w+ = /g, '')), 'no inline event handlers');
});

test('every button has something behind it', () => {
  const used = names(/data-a="([\w-]+)"/g), have = new Set([...names(/\bact\.(\w+) = /g), ...names(/\bact\['([\w-]+)'\] = /g)]);
  for (const block of js.matchAll(/Object\.assign\(act, \{([\s\S]*?)\n\}\);|Object\.assign\(act, \{(.*)\}\);/g)) for (const k of (block[1] || block[2]).matchAll(/(?:^|[,{\s])'?([\w-]+)'?: (?:async )?(?:\(?\w*(?:, \w+)?\)?|\w+)(?: =>|,)/g)) have.add(k[1]);
  const dead = [...used].filter(a => !have.has(a)); assert.deepEqual(dead, []);
  const fields = names(/data-i="([\w-]+)"/g), wired = new Set([...names(/\binputs\.(\w+) = /g), ...names(/\binputs\['([\w-]+)'\] = /g)]);
  for (const block of js.matchAll(/Object\.assign\(inputs, \{([\s\S]*?)\n?\}\);/g)) for (const k of block[1].matchAll(/(?:^|[,{\s])'?([\w-]+)'?: (?:async )?\w+ =>/g)) wired.add(k[1]);
  assert.deepEqual([...fields].filter(f => !wired.has(f)), []);
});

test('every icon and element the scripts ask for exists', () => {
  const sprite = names(/id="i-([\w-]+)"/g, read('ui/assets/icons.svg')); assert.deepEqual([...names(/\bicon\('([\w-]+)'/g)].filter(i => !sprite.has(i)), []);
  assert.deepEqual([...names(/(?:icon: |#i-)'?([\w-]+)'?[,} "]/g)].filter(i => i !== 'x' && !sprite.has(i) && !/^(c|x|p|f|o|i|null|r|t|url|done|live|w)$/.test(i)), []);
  const ids = new Set([...names(/\sid="([\w-]+)"/g)]); assert.deepEqual([...names(/\$\('([\w-]+)'\)/g)].filter(i => !ids.has(i)), []);
});

test('the logo has every part that other places borrow from it', () => {
  const logo = shell.match(/<svg class="logo" id="logo"[\s\S]*?<\/svg>/)[0], part = k => logo.match(new RegExp(`<path class="${k}" d="([^"]+)"`))?.[1]; for (const k of ['letters', 'caret', 'rays', 'prompt']) assert.ok(part(k), k);
  assert.equal(part('rays').split('M').length - 1, 16, 'one path per ray, clockwise from the top'); assert.match(part('rays'), /^M-1[\d.]* ?-9/); assert.deepEqual([...names(/\bpart\('(\w+)'\)/g)].filter(k => !part(k)), []);
  const file = read('ui/assets/logo.svg'); for (const k of ['rays', 'prompt']) assert.ok(file.includes(part(k)), k + ' matches logo.svg');
});

test('the old name is gone, except where saved portfolios depend on it', () => {
  const seen = (shell + js + read('api.js') + read('market.js') + ['404.html', 'manifest.json', 'sw.js', 'LICENSES.md'].map(f => read('ui/assets/' + f)).join('')).match(/.{0,24}memelab.{0,24}/gi) || [];
  assert.deepEqual(seen.filter(s => !/memelab-v1|memelab-practice-v3|\(solis\|memelab\)-|env\.MEMELAB_CSP/.test(s)), []);
});

test('styles and scripts agree on what counts as a phone', () => {
  const asked = js.match(/const phone = matchMedia\('([^']+)'\)/)[1]; assert.ok(read('ui/styles/5-phone.css').includes('@media ' + asked + ' {'), asked);
});

test('The practice market works with networking disabled and has a separate balance', async () => {
  const { sources, practiceSource } = await import('../scripts/assemble.mjs');
  const original = globalThis.fetch, scope = {}, entries = new Map();
  assert.doesNotThrow(() => new Function(sources().js));
  const storage = {getItem: k => entries.get(k), setItem: (k,v) => entries.set(k,v)};
  const noNetwork = () => { throw Error('Unexpected outbound request'); };
  new Function('window', 'localStorage', 'fetch', practiceSource())(scope, storage, noNetwork);
  const res = await scope.SolisPractice.request('/api/discover?mode=trending&window=1h');
  assert.equal(res.status, 200);
  const feed = await res.json();
  assert.ok(feed.data.length >= 16);
  const pool = feed.data.find(x => x.created < Date.now() - 5 * 3600000).pool; // the busiest coin may be minutes old
  assert.ok(scope.SolisPractice.mini(pool).length > 1);
  const bars = await scope.SolisPractice.request('/api/chart?pool=' + pool + '&frame=5m');
  assert.ok((await bars.json()).data.length > 20);
  assert.equal(globalThis.fetch, original);
  assert.match(js, /KEY = DEMO \? 'memelab-practice-v3' : 'memelab-v1'/);
  assert.ok(!entries.has('memelab-v1'));
});
test('a pumped chart is still pumped after a reload, and in another tab', async () => {
  const { practiceSource } = await import('../scripts/assemble.mjs'), entries = new Map(), source = practiceSource();
  const storage = {getItem: k => entries.get(k), setItem: (k, v) => entries.set(k, String(v))}, noNetwork = () => { throw Error('Unexpected outbound request'); };
  const open = () => { const heard = [], scope = {addEventListener: (type, run) => type === 'storage' && heard.push(run)}; new Function('window', 'localStorage', 'fetch', source)(scope, storage, noNetwork); return {market: scope.SolisPractice, hear: key => heard.forEach(run => run({key}))}; };
  const first = open(), other = open(), feed = await (await first.market.request('/api/discover?mode=trending&window=1h')).json(), {pool} = feed.data.find(x => x.created < Date.now() - 5 * 3600000);
  assert.equal(first.market.status(pool), null); assert.ok(first.market.send(pool, {type: 'run', x: 3, ms: 45000, then: 'hold'})); assert.equal(first.market.status(pool).runs.length, 1);
  assert.equal(other.market.status(pool), null); other.hear('something-else'); assert.equal(other.market.status(pool), null); other.hear('solis-practice-runs'); assert.equal(other.market.status(pool).runs.length, 1);
  assert.equal(open().market.status(pool).runs.length, 1); assert.ok(first.market.send(pool, {type: 'reset'}));
  entries.set('solis-practice-runs', '{broken'); assert.doesNotThrow(open); assert.equal(open().market.status(pool), null);
});
