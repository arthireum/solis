import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createMockMarket } from '../scripts/demo/mock-market.mjs';
import { loadServer } from './helpers.mjs';

const START = Date.UTC(2026, 11, 29, 20);
// The simulated market stands still at START. The server must read the same clock, or "launched in the last 24 hours" stops
// being true a day after this date.
const began = performance.now(); Date.now = () => START + Math.round(performance.now() - began);
async function setup(opts = {}) {
  const server = await loadServer(), mock = createMockMarket({ epoch: START, now: () => START, ...opts });
  globalThis.fetch = mock.fetch;
  const call = async (path, init, env = {}) => { const r = await server.default.fetch(new Request('http://local' + path, init), env); return { status: r.status, headers: r.headers, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() }; };
  return { ...server, mock, call };
}

test('trending comes from GeckoTerminal and is topped up with DEX Screener details', async () => {
  const { call } = await setup(), r = await call('/api/discover?mode=trending&window=1h');
  assert.equal(r.status, 200);
  assert.match(r.body.source, /GeckoTerminal trending 1h/);
  assert.ok(r.body.data.length >= 20);
  const x = r.body.data[0];
  for (const k of ['pool', 'mint', 'symbol', 'price', 'liq', 'cap', 'vol', 'created']) assert.ok(x[k] !== undefined, k);
  assert.ok(r.body.data.some(d => d.links.length), 'socials arrive from the second provider');
});

test('a GeckoTerminal rate limit falls through to the next provider and says so', async () => {
  const { call } = await setup({ outages: { 'api.geckoterminal.com': 429 } }), r = await call('/api/discover?mode=trending');
  assert.equal(r.status, 200);
  assert.match(r.body.source, /Jupiter/);
  assert.match(r.body.skipped.join(), /rate limit/);
});

test('when every feed is down the route reports an error instead of inventing data', async () => {
  const { call } = await setup({ outages: { 'api.geckoterminal.com': 429, 'api.jup.ag': 500, 'api.dexscreener.com': 500 } }), r = await call('/api/discover');
  assert.equal(r.status, 502);
  assert.ok(r.body.error);
});

test('an older answer keeps its original time when a provider goes down', async () => {
  const { call, mock } = await setup(), real = Date.now; let now = START;
  Date.now = () => now;
  try {
    const pool = [...mock.coins.values()][0].pool, first = await call('/api/chart?pool=' + pool);
    now += 60000; mock.outages['api.geckoterminal.com'] = 500;
    const later = await call('/api/chart?pool=' + pool);
    assert.equal(later.status, 200);
    assert.equal(later.body.at, first.body.at);
  } finally { Date.now = real; }
});

test('trenches sorts launches into new, final stretch and migrated', async () => {
  const { call } = await setup(), { body } = await call('/api/trenches'), { fresh, stretch, migrated } = body.data;
  assert.ok(fresh.length && stretch.length && migrated.length);
  assert.ok(fresh.every(x => x.stage === 'pool' || !x.curve || x.curve.progress < .5));
  assert.ok(stretch.every(x => x.stage === 'curve' && x.curve.progress >= .5));
  assert.ok(migrated.every(x => x.stage === 'pool' && x.liq > 0));
});

test('launch-curve coins have a usable depth even though no liquidity is reported', async () => {
  const { call, Market } = await setup(), { body } = await call('/api/trenches'), x = body.data.stretch[0];
  assert.equal(x.liq, null);
  const d = Market.depth(x);
  assert.equal(d.model, 'curve-estimate');
  // Estimate from price must match the reserves read from the chain.
  const chain = (await call('/api/curves?pools=' + x.pool)).body.data[x.pool];
  assert.equal(chain.src, 'chain');
  assert.ok(Math.abs(chain.vTok / x.curve.vTok - 1) < .01);
  assert.ok(Math.abs(chain.progress - x.curve.progress) < .01);
});

test('the curve formula is refused for non-standard supplies and quote tokens', async () => {
  const { Market } = await setup(), base = { dex: 'pumpfun', quote: 'SOL', priceNative: 1e-7, supply: 1e9 };
  assert.ok(Market.pumpCurve(base));
  assert.equal(Market.pumpCurve({ ...base, supply: 2e9 }), null);
  assert.equal(Market.pumpCurve({ ...base, quote: 'USDC' }), null);
  assert.equal(Market.pumpCurve({ ...base, dex: 'launchlab' }), null);
});

test('many quotes travel in one request', async () => {
  const { call, mock } = await setup(); let calls = 0; const inner = globalThis.fetch;
  globalThis.fetch = (...a) => { calls++; return inner(...a); };
  const ids = [...mock.coins.values()].slice(0, 20).map(c => c.pool + ':' + c.mint).join(',');
  const { body } = await call('/api/quotes?ids=' + ids);
  assert.equal(body.data.length, 20);
  assert.equal(calls, 1);
});

test('a finished pool reports where the coin moved', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0];
  const { body } = await call('/api/quotes?ids=' + c.oldPool + ':' + c.mint);
  assert.equal(body.moved[c.oldPool].pool, c.pool);
});

test('single quote route still answers in the old shape', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0], { body } = await call('/api/quote?pool=' + c.pool);
  assert.equal(body.data.mint, c.mint);
  assert.ok(body.at && body.source);
});

test('search finds by ticker, by $ticker and by full address, and never falls back on a mismatched address', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0];
  assert.equal((await call('/api/search?q=' + c.symbol)).body.data[0].mint, c.mint);
  assert.equal((await call('/api/search?q=%24' + c.symbol)).body.data[0].mint, c.mint);
  assert.equal((await call('/api/search?q=' + c.mint)).body.data[0].pool, c.pool);
  assert.equal((await call('/api/search?q=' + 'A'.repeat(44))).body.data.length, 0);
});

test('candles are ordered, valid and page backwards', async () => {
  const { call, mock } = await setup(), pool = [...mock.coins.values()][0].pool, a = (await call('/api/chart?pool=' + pool + '&frame=5m')).body.data;
  assert.ok(a.length > 200);
  assert.ok(a.every((c, i) => c[2] >= Math.max(c[1], c[4]) && c[3] <= Math.min(c[1], c[4]) && (!i || c[0] > a[i - 1][0])));
  const older = (await call('/api/chart?pool=' + pool + '&frame=5m&before=' + a[0][0])).body.data;
  assert.ok(older.at(-1)[0] < a[0][0]);
  assert.equal((await call('/api/chart?pool=' + pool + '&frame=7m')).status, 502);
});

test('evidence stays unknown without a source and flags disagreement', async () => {
  const { Market } = await setup(), blank = Market.evidence({ price: 1, liq: 1e5, stage: 'pool' }, {});
  assert.deepEqual(blank.map(c => c.state), ['unknown', 'unknown', 'unknown', 'unknown', 'unknown', 'ok']);
  const split = Market.evidence({}, { rpc: { mint: 'enabled' }, jup: { mint: 'disabled' } })[0];
  assert.equal(split.state, 'warn'); assert.match(split.value, /disagree/);
  assert.equal(Market.evidence({}, { jup: { mint: 'enabled' } })[0].state, 'bad');
  assert.equal(Market.evidence({ stage: 'curve' }, {})[2].state, 'na');
});

test('facts survive one provider being down', async () => {
  const { call, mock } = await setup({ outages: { 'api.rugcheck.xyz': 429 } }), c = [...mock.coins.values()][0], { body } = await call('/api/facts?mint=' + c.mint);
  assert.equal(body.data.rug, null); assert.match(body.errors.rug, /rate limit/);
  assert.equal(body.data.jup.mint, 'disabled'); assert.ok(body.data.gecko.holders > 0);
});

test('holder list separates program accounts from people', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0], { body } = await call('/api/holders?mint=' + c.mint + '&pool=' + c.pool);
  assert.equal(body.data.list.length, 20);
  assert.equal(body.data.list[0].kind, 'program');
  assert.ok(body.data.top10Wallets < body.data.top10);
});

test('wallet detection matches real key pairs and a known program address', async () => {
  const { isWallet } = await setup(), A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const enc = b => { let v = BigInt('0x' + Buffer.from(b).toString('hex')), s = ''; while (v) { s = A[Number(v % 58n)] + s; v /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; };
  for (let i = 0; i < 12; i++) { const raw = generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(-32); assert.equal(isWallet(enc(raw)), true); }
  assert.equal(isWallet('5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'), false); // Raydium's pool authority
});

test('wallet view prices tokens and activity reads swaps', async () => {
  const { call, mock } = await setup(), who = [...mock.coins.values()][3].mint, w = (await call('/api/wallet?address=' + who)).body.data;
  assert.ok(w.sol >= 0 && w.tokens.length && w.tokens[0].usd > 0);
  const a = (await call('/api/wallet/activity?address=' + who)).body.data;
  assert.ok(a.list.some(x => x.side === 'buy' && x.amount > 0 && x.sol > 0));
});

test('AI calls need a named owner', async () => {
  const { call } = await setup(), post = (headers = {}, env = {}) => call('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ provider: 'claude', prompt: 'hi' }) }, env);
  assert.equal((await post()).status, 401);
  assert.equal((await post({ 'oai-authenticated-user-id': 'visitor' }, { ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'm' })).status, 403);
  assert.equal((await post({ 'oai-authenticated-user-id': 'visitor' }, { AI_OWNER_IDS: 'me', ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'm' })).status, 403);
  assert.equal((await post({ 'oai-authenticated-user-id': 'me' }, { AI_OWNER_IDS: 'me, you' })).status, 503);
  assert.equal((await post({ 'oai-authenticated-user-id': 'local-dev' })).status, 403, 'a forged local id is not enough');
});

test('a CoinGecko key changes the host and is never echoed back', async () => {
  const { call } = await setup(), seen = [], inner = globalThis.fetch;
  globalThis.fetch = (u, i) => { seen.push([String(u), i?.headers || {}]); return inner(u, i); };
  const r = await call('/api/discover', {}, { COINGECKO_API_KEY: 'secret-key' });
  assert.ok(seen.some(([u, h]) => u.startsWith('https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools') && h['x-cg-demo-api-key'] === 'secret-key'));
  assert.ok(!JSON.stringify(r.body).includes('secret-key'));
});

test('page is served with a strict content policy and revalidates', async () => {
  const { call } = await setup(), r = await call('/');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await call('/', { headers: { 'if-none-match': '"1"' } })).status, 304);
  assert.equal((await call('/nope')).status, 404);
  assert.equal((await call('/api/quote?pool=short')).status, 400);
});

test('Manual execution asks for a new price and refuses a cached fallback during outages', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0];
  const path = '/api/quotes?ids=' + c.pool + ':' + c.mint;
  assert.equal((await call(path)).status, 200);
  mock.outages['api.dexscreener.com'] = 500;
  mock.outages['api.geckoterminal.com'] = 500;
  assert.equal((await call(path + '&refresh=1')).status, 502);
  assert.equal((await call(path)).status, 200);
});

test('when one public Solana endpoint refuses, the next one answers and is asked first from then on', async () => {
  const { call, mock } = await setup(), c = [...mock.coins.values()][0], asked = []; const answer = globalThis.fetch;
  globalThis.fetch = async (url, init) => { const u = String(url); if (init?.method !== 'POST') return answer(url, init); asked.push(new URL(u).host); return u.includes('mainnet-beta') ? new Response('{}', { status: 403 }) : answer('https://api.mainnet-beta.solana.com', init); };
  const path = m => '/api/holders?mint=' + m.mint + '&pool=' + m.pool; assert.equal((await call(path(c))).body.data.list.length, 20); assert.ok(asked.includes('api.mainnet-beta.solana.com') && asked.includes('solana-rpc.publicnode.com'));
  asked.length = 0; assert.ok((await call(path([...mock.coins.values()][1]))).body.data.list.length); assert.deepEqual([...new Set(asked)], ['solana-rpc.publicnode.com']);
  asked.length = 0; await call(path([...mock.coins.values()][2]), {}, { SOLANA_RPC_URL: 'https://my-own.example/key' }); assert.deepEqual([...new Set(asked)], ['my-own.example'], 'your own endpoint is never swapped for a public one');
});

test('a site without a server says so instead of asking visitors to sign in for AI', async () => {
  const { call } = await setup(), r = await call('/api/ai/status', {}, { MEMELAB_STANDALONE: '1' }); assert.equal(r.body.grok, false); assert.match(r.body.why, /without a server/);
  assert.equal((await call('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"provider":"grok","prompt":"x"}' }, { MEMELAB_STANDALONE: '1', XAI_API_KEY: 'k', XAI_MODEL: 'm' })).status, 503);
});
