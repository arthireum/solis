import { mkdirSync, copyFileSync } from 'node:fs';
import { assemble } from './assemble.mjs';
const root = new URL('../', import.meta.url);
const { version } = assemble();
for (const [src, dst] of [['worker/index.js','server/index.js'], ['.openai/hosting.json','.openai/hosting.json']]) {
  const dest = new URL('dist/' + dst, root);
  mkdirSync(new URL('.', dest), {recursive: true});
  copyFileSync(new URL(src, root), dest);
}
console.log('Built MemeLab ' + version);
