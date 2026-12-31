import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadLedger } from './helpers.mjs';
import { createMockMarket } from '../scripts/demo/mock-market.mjs';

const dir = fileURLToPath(new URL('../worker/', import.meta.url)), read = p => readFileSync(dir + p, 'utf8');
const run = (src, give) => new Function(src + '\nreturn ' + give + ';')();
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' is not close to ' + b);

/* ---------- which device ---------- */
const Device = run(read('ui/js/05-device.js'), 'Device');
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  pixel: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  tab: 'Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};
test('phones, tablets and computers are told apart, including the awkward ones', () => {
  const kind = o => Device.read(o).kind;
  assert.equal(kind({ ua: UA.iphone, points: 5, coarse: true, width: 390, height: 844 }), 'phone');
  assert.equal(kind({ ua: UA.iphone, points: 5, coarse: true, width: 844, height: 390 }), 'phone', 'still a phone on its side');
  assert.equal(kind({ ua: UA.pixel, mobile: true, points: 5, coarse: true, width: 412, height: 915 }), 'phone');
  assert.equal(kind({ ua: UA.tab, mobile: false, points: 10, coarse: true, width: 1280, height: 800 }), 'tablet');
  assert.equal(kind({ ua: UA.mac, points: 0, width: 1440, height: 900 }), 'desktop');
  assert.deepEqual([Device.read({ ua: UA.mac, points: 5, coarse: true, width: 1024, height: 1366 })].map(d => [d.kind, d.os, d.name])[0], ['tablet', 'ipados', 'iPad'], 'an iPad says it is a Mac');
  assert.equal(kind({ ua: UA.windows, points: 0, width: 1920, height: 1080 }), 'desktop');
  assert.equal(kind({ ua: UA.windows, points: 10, coarse: false, width: 1536, height: 864 }), 'desktop', 'a laptop with a touch screen is still a laptop');
  assert.equal(kind({ ua: UA.windows, points: 0, width: 420, height: 800 }), 'desktop', 'a narrow window does not turn a computer into a phone');
  assert.equal(kind({}), 'desktop');
});
test('every phone style sheet uses the same definition of a phone', () => {
  const asked = readdirSync(dir + 'ui/js').map(f => read('ui/js/' + f)).join('\n').match(/const phone = matchMedia\('([^']+)'\)/)[1];
  for (const f of ['5-phone', '7-layout', '8-coin-phone']) assert.ok(read('ui/styles/' + f + '.css').includes('@media ' + asked + ' {'), f);
});

/* ---------- the chart is always ours ---------- */
test('no outside chart is embedded, so your own trades can always be drawn', () => {
  const ui = read('ui/index.html') + readdirSync(dir + 'ui/js').map(f => read('ui/js/' + f)).join('\n');
  assert.doesNotMatch(ui, /<iframe|dexscreener\.com\/solana\/[^'"`]*embed/i); assert.match(read('api.js'), /frame-src 'none'/);
});

/* ---------- the simulated market ---------- */
const now0 = Date.UTC(2026, 11, 29, 15), market = () => { let t = now0; const m = createMockMarket({ now: () => t, epoch: now0, pictures: false }); return { m, to: ms => { t = ms; }, ask: async u => (await m.fetch(u)).json() }; };
const coins = async ({ ask }) => (await ask('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=1h')).data.map(p => p.attributes.address);
test('simulated prices move only because somebody traded, by the amount that trade implies', async () => {
  const s = market(), pools = (await coins(s)).slice(0, 8); assert.equal(pools.length, 8);
  for (const pool of pools) {
    const c = s.m.byPool(pool), list = s.m.since(c, now0 - 5 * 60000); assert.ok(list.length > 40, c.symbol + ' has only ' + list.length + ' trades in 5 minutes');
    for (let i = 1; i < list.length; i++) assert.equal(list[i].side, list[i].price >= list[i - 1].price ? 'buy' : 'sell', 'a buy lifts the price and a sale lowers it');
    // x*y=k: a trade worth a share s of one side of the pool moves the price by (1 + s) squared.
    for (let i = 1; i < list.length; i++) { const side = list[i - 1].price * 1e9 * c.share / 2; near(2 * Math.log(1 + (list[i].side === 'buy' ? 1 : -1) * list[i].usd / side), Math.log(list[i].price / list[i - 1].price), 2e-3); }
  }
});
test('busy coins never go flat, and large orders bend the candles', async () => {
  const s = market(); let big = 0;
  for (const pool of (await coins(s)).slice(0, 10)) {
    const c = s.m.byPool(pool), bars = s.m.candles(c, 60000, 120).sort((a, b) => a[0] - b[0]).slice(0, -1); assert.ok(bars.length >= 60); // the newest minute has only just opened
    const flat = bars.filter(b => b[2] / b[3] < 1.0005).length, turns = bars.slice(1).filter((b, i) => (b[4] >= b[1]) !== (bars[i][4] >= bars[i][1])).length;
    assert.ok(flat < bars.length * .03, c.symbol + ' has ' + flat + ' flat minutes'); assert.ok(turns > bars.length * .25, c.symbol + ' runs one way for too long'); assert.ok(bars.every(b => b[5] > 0), 'every minute has volume');
    big += s.m.since(c, now0 - 30 * 60000).filter(t => t.usd > t.price * 1e9 * c.share / 2 * .015).length;
  }
  assert.ok(big >= 20, 'only ' + big + ' large orders in half an hour across ten coins');
});
test('candles, quotes and trades tell the same story, and volume rolls forward smoothly', async () => {
  const s = market(), pool = (await coins(s))[0], c = s.m.byPool(pool), quote = async () => (await s.ask('https://api.dexscreener.com/latest/dex/pairs/solana/' + pool)).pairs[0]; let was = await quote();
  for (let i = 1; i <= 20; i++) { s.to(now0 + i * 3000); const q = await quote(), last = s.m.since(c, now0 - 60000).at(-1), bar = s.m.candles(c, 60000, 2).sort((a, b) => b[0] - a[0])[0]; near(Number(q.priceUsd) / last.price, 1, 1e-9); near(bar[4] / last.price, 1, 1e-9); assert.ok(Math.abs(q.volume.h24 / was.volume.h24 - 1) < .002, 'a day of volume cannot jump in three seconds'); was = q; }
});

/* ---------- trades and quotes, merged ---------- */
const feed = (demo = false) => run(`const window = {}, DEMO = ${demo}, samples = new Map(), tapes = new Map(), now = {}; const num = x => typeof x === 'number' && Number.isFinite(x), clamp = (x, a, b) => Math.min(b, Math.max(a, x));\n` + read('ui/js/35-feed.js'), 'Feed');
test('late trades are filed by time, and none is counted twice', () => {
  const F = feed(), t = 1e12, trade = (id, at, price, usd = 50) => ({ id, at, side: 'buy', usd, price });
  assert.deepEqual(F.trades('A', [trade('c', t + 3000, 3)]), { added: 1, late: false });
  assert.deepEqual(F.trades('A', [trade('b', t + 2000, 2), trade('c', t + 3000, 3), trade('a', t + 1000, 1)]), { added: 2, late: true });
  assert.deepEqual(F.since('A', 0).map(x => x.p), [1, 2, 3]); assert.equal(F.since('A', t + 2000).length, 2); assert.equal(F.since('A', 0).reduce((a, x) => a + x.v, 0), 150);
});
test('a quote sets the price, and its volume is only an estimate for the gap between two quotes', () => {
  const x = (at, price) => ({ pool: 'A', at, price, tf: { m5: { vol: 30000 } } }), live = feed(), demo = feed(true), t = 1e12;
  for (const F of [live, demo]) { F.quote(x(t, 1)); F.quote(x(t + 2000, 1.1)); F.quote(x(t + 1000, 9)); }
  assert.deepEqual(live.since('A', 0).map(s => [s.p, s.v, s.q]), [[1, 0, true], [1.1, 200, true]], 'a quote older than the last one is ignored'); assert.equal(demo.since('A', 0).reduce((a, s) => a + s.v, 0), 0, 'the simulator reports every trade itself');
});

/* ---------- your own trades ---------- */
async function desk(patch = {}) {
  const { Ledger } = await loadLedger(); let t = now0; const P = 'P'.repeat(43), q = { pool: P, mint: 'M'.repeat(43), symbol: 'DEMO', price: 1e-4, cap: 1e5, liq: 20000, stage: 'pool' }, L = Ledger.create({ quote: () => ({ ...q, at: t }), now: () => t, emit() {} }); L.S = { ...Ledger.load(null), ...patch }; return { Ledger, L, P, q, wait: ms => { t += ms; } };
}
test('the bigger the buy, the bigger the candle, and selling takes it back down', async () => {
  const moves = []; for (const usd of [100, 500, 1000, 2000, 3000, 5000]) {
    const { L, P } = await desk(); L.execute(P, 'buy', usd); const up = Math.exp(L.pushAt(P)); near(up, (1 + usd / 10000) ** 2, .035); moves.push(up); // half of $20,000 sits on the dollar side
    L.execute(P, 'sell', L.S.positions[P].quantity); assert.ok(Math.exp(L.pushAt(P)) < 1.002, 'selling it all puts the price back');
  }
  assert.deepEqual(moves, [...moves].sort((a, b) => a - b)); assert.ok(moves[2] > 1.18 && moves[3] > 1.4 && moves[4] > 1.6, 'a $1K, $2K and $3K buy are each plain to see');
});
test('new players can buy as much as they like, and old settings are carried over only if they were never changed', async () => {
  const { Ledger, L, P } = await desk(); assert.equal(L.S.slippage, 100); assert.doesNotThrow(() => L.execute(P, 'buy', 9000), 'no impact limit by default');
  const old = Ledger.initial(); assert.equal(Ledger.load(old).slippage, 100, 'an untouched old save is brought up to date');
  const mine = Ledger.initial(); mine.prefs.presets[0].slip = mine.slippage = 7; mine.maxPosition = 40; mine.prefs.buys = [20, 40, 60, 80]; const kept = Ledger.load(mine);
  assert.deepEqual([kept.slippage, kept.prefs.presets[0].slip, kept.maxPosition, kept.prefs.buys], [7, 7, 40, [20, 40, 60, 80]], 'limits and amounts somebody chose stay'); assert.deepEqual(Ledger.load(structuredClone(kept)), kept, 'and loading it again changes nothing more');
});
test('orders start with the settings of a real app, kept apart for buys and sells', async () => {
  const { Ledger, L } = await desk(), [first] = L.S.prefs.presets; assert.deepEqual(first.buy, { slip: 20, prio: .001, tip: .01 }); assert.deepEqual(first.sell, { slip: 40, prio: .001, tip: .01 }); assert.equal(L.S.fee, 1);
  const v4 = Ledger.initial(); Object.assign(v4, { slippage: 100, fee: .3 }); v4.prefs.v = 4; v4.prefs.preset = 2; v4.prefs.unit = 'price'; v4.prefs.presets = [{ slip: 100, net: .0005 }, { slip: 50, net: .002 }, { slip: 15, net: .01 }]; const next = Ledger.load(structuredClone(v4));
  assert.deepEqual(next.prefs.presets, Ledger.speeds()); assert.deepEqual([next.fee, next.prefs.preset, next.prefs.unit], [1, 0, 'price'], 'only what was never changed moves');
  v4.fee = .5; v4.prefs.presets[1] = { slip: 33, net: .004 }; const mine = Ledger.load(structuredClone(v4)); assert.equal(mine.fee, .5); assert.deepEqual(mine.prefs.presets[1].sell, { slip: 33, prio: .004, tip: 0 }, 'settings somebody chose are carried over to both sides'); assert.deepEqual(Ledger.load(structuredClone(mine)), mine);
  const quiet = Ledger.initial(); quiet.prefs.v = 4; quiet.prefs.chart.lines = false; const c = Ledger.load(quiet).prefs.chart; assert.deepEqual([c.lines, c.entry, c.exit, c.zone], [true, false, false, false], 'lines somebody switched off stay off');
  mine.prefs.presets[0].buy = { slip: 'x', prio: -4, tip: 1e9 }; assert.deepEqual(Ledger.load(structuredClone(mine)).prefs.presets[0].buy, { slip: 100, prio: 0, tip: 1 }, 'and damaged ones are cleaned');
});
