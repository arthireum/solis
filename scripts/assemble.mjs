// Builds worker/index.js, and the standalone site, from the sources in worker/. Plain Node, no packages.
//
//   worker/market.js        shared data layer (server and browser)
//   worker/api.js           server routes
//   worker/ui/index.html    page shell
//   worker/ui/styles/*.css  joined in file-name order
//   worker/ui/js/*.js       joined in file-name order, inside one function scope
//   worker/ui/assets/*      font, chart library, icons
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const text = p => readFileSync(join(root, 'worker', p), 'utf8');
const b64 = p => readFileSync(join(root, 'worker', p)).toString('base64');
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 10);
const joined = (dir, ext) => readdirSync(join(root, 'worker', dir)).filter(f => f.endsWith(ext)).sort().map(f => `/* ${f} */\n` + text(dir + '/' + f)).join('\n');

// Build the offline practice feed as a separate script. It only loads on request.
export function practiceSource() {
  const read = name => readFileSync(join(root, 'scripts/demo', name), 'utf8');
  const api = text('api.js').replace('export default {', 'return {');
  return "(() => {\n'use strict';\n" + text('market.js') + '\n' +
    read('mock-market.mjs').replace(/^export /gm, '') + '\n' +
    // The callers keep their names to themselves, because both files have helpers called the same.
    'const { CALLERS, createCallouts } = (() => {\n' + read('callouts.mjs').replace(/^export /gm, '') + '\nreturn { CALLERS, createCallouts };\n})();\n' +
    read('practice.js').replace('//__local_api__', () => api) + '\n})();';
}

// A standalone site has no server to ask. Its script carries the server's read-only routes and runs them on the page.
const localApi = () => 'const LocalApi = (() => {\nconst ASSETS = {};\n' + text('api.js').replace('export default {', 'return {') + '\n})();\n';

// Everything the page is made of, before it is split into cacheable files.
export function sources(standalone = false) {
  return {
    shell: text('ui/index.html'), css: joined('ui/styles', '.css'), portraits: b64('ui/assets/avatars.webp'), icons: text('ui/assets/icons.svg').trim(),
    js: "(() => {\n'use strict';\n" + text('market.js') + '\n' + (standalone ? localApi() : '') + joined('ui/js', '.js').replaceAll('{{cues}}', b64('ui/assets/cues.wav')).replaceAll('{{number}}', JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version) + '\n})();\n',
    chart: text('ui/assets/lightweight-charts.js'), font: b64('ui/assets/archivo.woff2')
  };
}

// The same files for two kinds of home. The worker serves them from the root of its address. The standalone site uses
// relative addresses, so it works at any address and inside a folder.
function pack(standalone) {
  const s = sources(standalone), assets = {}, base = standalone ? '' : '/';
  const put = (name, ext, type, body) => { const path = `${base}assets/${name}.${hash(body.base64 || body.text)}.${ext}`; assets[path] = { type, ...body }; return path; };
  const font = put('archivo', 'woff2', 'font/woff2', { base64: s.font });
  const portraits = put('avatars', 'webp', 'image/webp', { base64: s.portraits });
  const css = put('app', 'css', 'text/css; charset=utf-8', { text: s.css.replaceAll('{{portraits}}', standalone ? portraits.split('/').pop() : portraits).replaceAll('{{font}}', standalone ? font.split('/').pop() : font) }); // the font sits beside the stylesheet
  const chart = put('chart', 'js', 'text/javascript; charset=utf-8', { text: s.chart });
  const practice = put('practice', 'js', 'text/javascript; charset=utf-8', {text: practiceSource()});
  const version = hash(practice + portraits + s.shell + s.css + s.js + s.chart + s.icons);
  const app = put('app', 'js', 'text/javascript; charset=utf-8', { text: s.js.replaceAll('{{version}}', version).replaceAll('{{practice}}', practice) });

  const head = `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="${css}">\n<script src="${chart}" defer></script>\n<script src="${app}" defer></script>`;
  const page = s.shell.replace('<!--head-->', () => head).replace('<!--icons-->', () => s.icons);
  for (const size of ['180', '192', '512', 'mask-512']) assets[`${base}icon-${size}.png`] = { type: 'image/png', base64: b64(`ui/assets/icon-${size}.png`) };
  assets[base + 'icon.svg'] = { type: 'image/svg+xml', text: text('ui/assets/icon.svg') };
  const shellFiles = [standalone ? './' : '/', css, chart, app, practice, font, portraits, base + 'icon.svg', base + 'icon-192.png'];
  assets[base + 'sw.js'] = { type: 'text/javascript; charset=utf-8', etag: `"${version}"`, text: text('ui/assets/sw.js').replace('{{version}}', version).replace("'{{files}}'", JSON.stringify(shellFiles)) };
  return { version, assets, page };
}

export function assemble() {
  const { version, assets, page } = pack(false);
  assets['/'] = { type: 'text/html; charset=utf-8', etag: `"${hash(page)}"`, text: page };
  assets['/manifest.webmanifest'] = { type: 'application/manifest+json', text: text('ui/assets/manifest.json') };

  const out = '// Generated by scripts/assemble.mjs. Edit the files in worker/ instead.\nconst ASSETS = ' + JSON.stringify(assets) + ';\n' + text('market.js') + '\n' + text('api.js');
  writeFileSync(join(root, 'worker', 'index.js'), out);
  return { version, bytes: out.length };
}

// Plain files for any web host: { version, files: { path: Buffer } }. address is the site's own web address, if known.
// Link previews need it, because the sites that draw them do not accept a relative picture address.
export function site(address = '') {
  if (address && !/^https:\/\/[^\s"<>]+$/.test(address)) throw Error('The address must start with https://'); const home = address && !address.endsWith('/') ? address + '/' : address;
  const { version, assets, page } = pack(true), files = {}, api = text('api.js');
  for (const [path, a] of Object.entries(assets)) files[path] = Buffer.from(a.base64 || a.text, a.base64 ? 'base64' : 'utf8');

  // The worker sends the content policy as a header. A plain host cannot, so it travels in the page.
  const rpcs = api.match(/const PUBLIC_RPCS = \[(.*?)\]/)[1].replaceAll("'", '').split(', ');
  const policy = JSON.parse(api.match(/const CSP = (\[[\s\S]*?\])\.join/)[1]).map(rule => rule.startsWith('connect-src') ? rule + ' ' + rpcs.join(' ') : rule).join('; ');
  const title = 'Solis: paper trade Solana memecoins', about = 'Practice with $10,000 in paper cash. Your buys lift the candle and your sells drop it. No wallet, no real money.';
  const preview = [`<meta property="og:type" content="website">`, `<meta property="og:site_name" content="Solis">`, `<meta property="og:title" content="${title}">`, `<meta property="og:description" content="${about}">`, `<meta property="og:image" content="${home}preview.jpg">`, `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`, `<meta name="twitter:card" content="summary_large_image">`,
    ...(home ? [`<meta property="og:url" content="${home}">`, `<link rel="canonical" href="${home}">`] : [])].join('\n');
  files['index.html'] = Buffer.from(page.replace('<meta charset="utf-8">', () => `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="no-referrer">`)
    .replace(/(<meta name="description"[^>]*>)/, (_, tag) => tag + '\n' + preview).replace(/(href|src)="\/(?=[\w])/g, '$1="'));

  const manifest = JSON.parse(text('ui/assets/manifest.json')); delete manifest.id; manifest.start_url = manifest.scope = './';
  for (const i of manifest.icons) i.src = i.src.slice(1); for (const l of manifest.shortcuts) l.url = '.' + l.url;
  files['manifest.webmanifest'] = Buffer.from(JSON.stringify(manifest, null, 2));
  files['preview.jpg'] = readFileSync(join(root, 'worker', 'ui/assets/preview.jpg'));
  files['404.html'] = Buffer.from(text('ui/assets/404.html').replace('href="./"', () => `href="${home || './'}"`)); // shown at any depth, so it needs the full address
  files['licenses.txt'] = Buffer.from(text('ui/assets/LICENSES.md'));
  files['robots.txt'] = Buffer.from('User-agent: *\nAllow: /\n');
  files['.nojekyll'] = Buffer.from(''); // GitHub Pages: serve the files as they are
  files['_headers'] = Buffer.from('# Read by Netlify and Cloudflare. Other hosts ignore it.\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/sw.js\n  Cache-Control: no-cache\n');
  return { version, files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = assemble();
  console.log(`Assembled worker/index.js (${Math.round(r.bytes / 1024)} KB, version ${r.version})`);
}
