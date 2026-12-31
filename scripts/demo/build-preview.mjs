// Standalone, offline practice build with no server or network dependency.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sources, practiceSource } from '../assemble.mjs';
const at = p => fileURLToPath(new URL(p, import.meta.url));
const safe = s => s.replace(/<\/script/gi, '<\\/script');
const s = sources();
const css = s.css.replaceAll('{{portraits}}', 'data:image/webp;base64,' + s.portraits).replaceAll('{{font}}', 'data:font/woff2;base64,' + s.font);
const js = s.js.replaceAll('{{version}}', 'offline file').replaceAll('{{practice}}', '');
const page = s.shell.replace('<html ', '<html data-demo ')
  .replace(/<link rel="(icon|apple-touch-icon|manifest)"[^>]*>\n/g, '')
  .replace('<!--head-->', () => '<style>' + css + '</style>').replace('<!--icons-->', () => s.icons)
  .replace('</body>', () => [s.chart, practiceSource(), js].map(script => '<script>' + safe(script) + '</script>').join('\n') + '</body>');
mkdirSync(at('../../dist'), {recursive: true});
writeFileSync(at('../../dist/preview.html'), page);
console.log('Built standalone practice terminal');
