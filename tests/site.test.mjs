// The standalone site: plain files that must work at any address, with no server behind them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { assemble, site } from '../scripts/assemble.mjs';
const { files } = site(), text = path => files[path].toString('utf8'), page = text('index.html');
const app = Object.keys(files).find(f => /^assets\/app\..*\.js$/.test(f)), css = Object.keys(files).find(f => f.endsWith('.css'));

test('every file the standalone site refers to is there, at a relative address', () => {
  const links = [...page.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(l => !/^https?:/.test(l)); assert.ok(links.length >= 7);
  for (const l of links) { assert.ok(!l.startsWith('/'), l + ' would break inside a folder'); assert.ok(files[l]?.length, l); }
  assert.ok(files['assets/' + text(css).match(/url\(([\w.]+\.woff2)\)/)[1]], 'the font sits beside the stylesheet');
  const saved = JSON.parse(text('sw.js').match(/FILES = (\[.*?\])/)[1]); for (const f of saved) assert.ok(f === './' || files[f], f);
  assert.ok(files[text(app).match(/tag\.src = '([^']+)'/)[1]], 'the demo market loads on request');
  const m = JSON.parse(text('manifest.webmanifest')); assert.equal(m.start_url, './'); assert.equal(m.scope, './'); for (const i of m.icons) assert.ok(files[i.src], i.src);
  assert.match(text('licenses.txt'), /Apache License[\s\S]*SIL Open Font License/i, 'the chart, font and icon notices travel with the site');
  for (const f of ['index.html', 'sw.js', app, css]) assert.ok(!/\{\{\w+\}\}/.test(text(f)), 'no placeholders left in ' + f);
});

test('the standalone site brings its own content policy and never runs inline scripts', () => {
  const policy = page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'/); assert.match(policy, /script-src 'self';/); assert.match(policy, /frame-src 'none'/);
  for (const host of ['api.dexscreener.com', 'api.geckoterminal.com', 'api.mainnet-beta.solana.com', 'solana-rpc.publicnode.com']) assert.match(policy, new RegExp('connect-src[^;]*' + host.replaceAll('.', '\\.')));
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<link'), 'the policy comes before anything loads'); assert.ok(!/<script(?![^>]*\ssrc=)/i.test(page) && !/<script/i.test(text('404.html')));
});

test('only the standalone script carries the server routes', async () => {
  assemble(); const worker = (await import('../worker/index.js?' + Date.now())).default, home = await (await worker.fetch(new Request('https://x.test/'), {})).text();
  const served = await (await worker.fetch(new Request('https://x.test' + home.match(/src="(\/assets\/app\.[^"]+)"/)[1]), {})).text();
  assert.ok(text(app).includes('const LocalApi = ')); assert.ok(!served.includes('const LocalApi = ')); assert.ok(!home.includes('og:image'));
});

test('link previews get a full address once the site has one', () => {
  assert.match(page, /og:image" content="preview\.jpg"/); assert.ok(files['preview.jpg'].length > 20000);
  const there = site('https://example.com/memelab').files['index.html'].toString(); assert.match(there, /og:image" content="https:\/\/example\.com\/memelab\/preview\.jpg"/); assert.match(there, /rel="canonical" href="https:\/\/example\.com\/memelab\/"/);
  assert.match(site('https://example.com/memelab').files['404.html'].toString(), /href="https:\/\/example\.com\/memelab\/"/);
  for (const bad of ['example.com', 'http://example.com', 'https://a.b/"><script>']) assert.throws(() => site(bad));
});

const docs = new URL('../docs/', import.meta.url);
test('the published copy in docs matches the source', { skip: !existsSync(docs) && 'there is no docs folder in this copy' }, () => {
  const address = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).scripts.pages.match(/--url (\S+)/)[1], built = site(address).files;
  for (const [path, body] of Object.entries(built)) assert.ok(existsSync(new URL(path, docs)) && readFileSync(new URL(path, docs)).equals(body), path + ' is out of date. Run npm run pages');
  for (const f of readdirSync(new URL('assets/', docs))) assert.ok(built['assets/' + f], f + ' is left over from an older build. Run npm run pages');
});
