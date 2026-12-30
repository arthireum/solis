// Builds the standalone site: a folder of plain files that any web host can serve. It needs no server of its own.
//   npm run site                                          writes dist/site
//   npm run site -- --url https://example.com/memelab/    also puts that address into link previews
//   npm run pages                                         writes docs, which GitHub Pages serves from the main branch
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { site } from './assemble.mjs';
const at = process.argv.indexOf('--url'), pages = process.argv.includes('--pages'), folder = pages ? 'docs' : 'dist/site', out = fileURLToPath(new URL('../' + folder, import.meta.url));
const { version, files } = site(at > 0 ? process.argv[at + 1] : '');
rmSync(pages ? join(out, 'assets') : out, { recursive: true, force: true }); // in docs, anything GitHub adds stays, such as the CNAME file of a custom domain
for (const [path, body] of Object.entries(files)) { const to = join(out, path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, body); }
console.log('Built the standalone site ' + version + ' in ' + folder + ': ' + Object.keys(files).length + ' files, ' + Math.round(Object.values(files).reduce((n, b) => n + b.length, 0) / 1024) + ' KB');
