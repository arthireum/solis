import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = p => readFileSync(fileURLToPath(new URL('../worker/' + p, import.meta.url)), 'utf8');
const load = src => import('data:text/javascript;base64,' + Buffer.from(src).toString('base64') + '#' + Math.random());

// The server routes with a stand-in page, so these tests do not depend on the UI build.
export const loadServer = () => load("const ASSETS={'/':{type:'text/html',text:'<p>page</p>',etag:'\"1\"'}};\n" + read('market.js') + '\n' + read('api.js') + '\nexport { Market, isWallet, b58bytes, readSwap, readCurve };');
export const loadMarket = async () => (await load(read('market.js') + '\nexport { Market };')).Market;
export const loadLedger = async () => load(read('market.js') + '\n' + read('ui/js/10-ledger.js') + '\nexport { Market, Ledger };');
