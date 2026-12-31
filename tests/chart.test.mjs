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
const every = (m, c, from, to) => m.trades(c, from, to, 1e6), minutes = n => n * 60000, middle = l => [...l].sort((a, b) => a - b)[l.length >> 1];
test('simulated prices move only because somebody traded, by the amount that trade implies', async () => {
  const s = market(), pools = (await coins(s)).slice(0, 8); assert.equal(pools.length, 8);
  for (const pool of pools) {
    const c = s.m.byPool(pool), list = every(s.m, c, now0 - minutes(5), now0); assert.ok(list.length > 100, c.symbol + ' has only ' + list.length + ' trades in 5 minutes');
    for (let i = 1; i < list.length; i++) assert.equal(list[i].side, list[i].price >= list[i - 1].price ? 'buy' : 'sell', 'a buy lifts the price and a sale lowers it');
    // x*y=k: dollars per step of the root price never change, however large the trade. That number is the depth of the pool.
    const depth = list.slice(1).map((x, i) => x.usd / Math.abs(Math.sqrt(x.price) - Math.sqrt(list[i].price))), usual = middle(depth); assert.ok(depth.filter(d => Math.abs(d / usual - 1) > 2e-3).length <= depth.length * .02, c.symbol + ' does not trade like a pool');
  }
});
test('busy coins never go flat, and large orders bend the candles', async () => {
  const s = market(); let big = 0;
  for (const c of s.m.established().slice(0, 12)) {
    const bars = s.m.candles(c, 60000, 120).sort((a, b) => a[0] - b[0]).slice(0, -1); assert.ok(bars.length >= 60); // the newest minute has only just opened
    const flat = bars.filter(b => b[2] / b[3] < 1.0005).length, turns = bars.slice(1).filter((b, i) => (b[4] >= b[1]) !== (bars[i][4] >= bars[i][1])).length;
    assert.ok(flat < bars.length * .03, c.symbol + ' has ' + flat + ' flat minutes'); assert.ok(turns > bars.length * .25, c.symbol + ' runs one way for too long'); assert.ok(bars.every(b => b[5] > 0), 'every minute has volume');
    big += every(s.m, c, now0 - minutes(30), now0).filter(t => t.usd > s.m.pair(c).liquidity.usd / 2 * .015).length;
  }
  assert.ok(big >= 20, 'only ' + big + ' large orders in half an hour across twelve coins');
});
test('there is always a crowd somewhere: hot coins trade several times a second, and take turns', () => {
  const s = market(), leaders = new Set();
  for (let i = 0; i < 12; i++) {
    const t = now0 + i * minutes(23); s.to(t); const pace = s.m.established().map(c => [every(s.m, c, t - minutes(1), t).length, c.symbol]).sort((a, b) => b[0] - a[0]); leaders.add(pace[0][1]);
    assert.ok(pace[2][0] > 240, 'only ' + pace.slice(0, 3).join(' ') + ' trades a minute on the busiest coins'); assert.ok(middle(pace.map(x => x[0])) > 80, 'the usual coin should trade more than once a second'); assert.ok(pace.at(-1)[0] >= 30, 'nobody trades ' + pace.at(-1)[1]);
  }
  assert.ok(leaders.size >= 5, 'the same few coins are always the busiest: ' + [...leaders]);
});
test('reported volume and trade counts match the trades on the tape', () => {
  const s = market(), off = [];
  for (const c of [...s.m.established(), ...s.m.graduates()]) { const list = every(s.m, c, now0 - minutes(5), now0), pair = s.m.pair(c), x = pair.volume.m5 / list.reduce((a, t) => a + t.usd, 0), n = (pair.txns.m5.buys + pair.txns.m5.sells) / list.length; off.push(Math.abs(Math.log(x))); assert.ok(n > .7 && n < 1.4, c.symbol + ' reports ' + n.toFixed(2) + ' times its trades'); assert.ok(x > .4 && x < 2.5, c.symbol + ' reports ' + x.toFixed(2) + ' times its volume'); }
  assert.ok(middle(off) < .25, 'volume is usually off by ' + middle(off).toFixed(2));
});
test('candles, quotes and trades tell the same story, and volume rolls forward smoothly', () => {
  const s = market();
  for (const c of [...s.m.established().slice(0, 3), s.m.graduates()[0], s.m.newest()].filter(Boolean)) {
    const pool = !c.curve; s.to(now0); let was = s.m.pair(c);
    for (let i = 1; i <= 12; i++) { s.to(now0 + i * 3000); const q = s.m.pair(c), last = every(s.m, c, now0 - minutes(1), now0 + i * 3000).at(-1), bar = s.m.candles(c, 60000, 2).sort((a, b) => b[0] - a[0])[0]; near(Number(q.priceUsd) / last.price, 1, pool ? 1e-9 : 1e-4); near(bar[4] / last.price, 1, pool ? 1e-9 : 1e-4); if (pool) assert.ok(Math.abs(q.volume.h24 / was.volume.h24 - 1) < .002, 'a day of volume cannot jump in three seconds'); was = q; }
  }
});
test('24h volume is what was really traded, and it never jumps', () => {
  const { m, to } = market(), young = [...m.coins.values()].filter(c => !c.curve && now0 - c.created > 3 * 3600e3 && now0 - c.created < 23 * 3600e3).slice(0, 4), volume = c => m.pair(c).volume.h24, paid = (c, a, b) => m.trades(c, a, b, 1e9).reduce((s, t) => s + t.usd, 0);
  assert.ok(young.length > 2, 'coins less than a day old: ' + young.length);
  for (const c of young) near(volume(c) / paid(c, c.created, now0), 1, .12);
  for (const c of young) { to(now0); let last = volume(c); for (let k = 1; k <= 60; k++) { const t = now0 + k * 10000; to(t); const v = volume(c), step = Math.abs(v - last); assert.ok(step < 4 * paid(c, t - 90000, t) + .004 * v, `${c.symbol}: 24h volume went from ${last.toFixed(0)} to ${v.toFixed(0)} in ten seconds`); last = v; } }
});

test('a command adds the volume of its own trades, and none before they happen', () => {
  const start = now0 + 20400; // somewhere inside a minute, because minutes are added up one by one
  for (const x of [5, 20000, .2]) for (const i of [0, 3, 9]) {
    const { m, to } = market(); to(start); const c = [...m.coins.values()].filter(y => !y.curve)[i], volume = () => m.pair(c).volume, before = volume(), o = m.send(c.pool, { type: 'run', x, ms: 10000, then: 'hold' });
    for (const ms of [0, 300, 599]) { to(start + ms); const v = volume(); for (const w of ['m5', 'h1', 'h24']) near(v[w] / before[w], 1, .01); }
    to(o.at + 20000); const s = m.story(c.pool, start); near((volume().h1 - before.h1) / (s.bought + s.sold), 1, .35);
  }
});

test('a launch that sells out its curve becomes a normal pool, and keeps its address', () => {
  const s = market(), grads = s.m.graduates(); assert.ok(grads.length >= 2, 'nobody graduates');
  for (const c of grads) { const p = s.m.pair(c); assert.equal(p.dexId, 'pumpswap'); assert.ok(p.liquidity.usd > 5000); assert.equal(s.m.byPool(c.pool), c); s.to(c.grad - 5000); assert.equal(s.m.pair(c).dexId, 'pumpfun'); assert.equal(s.m.pair(c).liquidity, undefined); assert.ok(s.m.progress(c, c.grad - 5000) > .8); s.to(now0); }
});

/* ---------- the control panel ---------- */
const kinds = s => [s.m.established()[0], s.m.established()[21], [...s.m.coins.values()].find(c => c.curve && c.fate === 1 && c.stage === 'curve')];
test('a pump or a dump goes where it was sent, through real buyers and sellers', () => {
  for (const [x, ms] of [[2, 10000], [10, 45000], [.5, 10000], [.1, 45000]]) for (const at of [0, 1, 2]) {
    const s = market(); s.m.newest(); const c = kinds(s)[at], p0 = s.m.priceAt(c, now0), plan = s.m.plan(c.pool, x), o = s.m.send(c.pool, { type: 'run', x, ms, then: 'hold' }); if (!o) { assert.ok(c.curve && x < 1); continue; }
    s.to(o.at + ms); near(s.m.priceAt(c, o.at + ms) / plan.target, 1, .05); if (!plan.short) near(plan.target / p0, x, x * .01); const list = every(s.m, c, now0, o.at + ms), buys = list.filter(t => t.side === 'buy').length / list.length;
    assert.ok(x > 1 ? buys > .6 : buys < .4, c.symbol + ' ' + x + 'x: ' + (buys * 100).toFixed(0) + '% buys'); near(s.m.story(c.pool, now0).trades, list.length, 0);
    const paid = list.reduce((a, t) => a + (t.side === 'buy' ? t.usd : -t.usd), 0); near(paid / ((x > 1 ? 1 : -1) * plan.usd), 1, .1);
  }
});
test('a price that was pumped or dumped is not knocked off its target right after it gets there', () => {
  // Find moments when a large trader is about to jump the price, and get there just before.
  const s = market(), hot = [...s.m.coins.values()].filter(c => !c.curve).slice(0, 12), jumps = [];
  for (const c of hot) for (let k = 1, last = s.m.priceAt(c, now0); k < 1500; k++) { const t = now0 + k * 1000; s.to(t); const p = s.m.priceAt(c, t); if (Math.abs(p / last - 1) > .07 && k > 30) jumps.push([c.pool, t]); last = p; }
  assert.ok(jumps.length > 5, 'found ' + jumps.length + ' large trades to test with');
  for (const [pool, t] of jumps.slice(0, 40)) for (const x of [3, .4]) {
    const { m, to } = market(); to(t - 12000); const c = m.byPool(pool), o = m.send(pool, { type: 'run', x, ms: 10000, then: 'hold' });
    for (const after of [0, 1, 2, 3]) { const at = o.at + o.ms + after * 1000; to(at); const off = m.priceAt(c, at) / o.to - 1; assert.ok(Math.abs(off) < (after ? .1 : .01), `${c.symbol} ${x}x: ${after} s after it landed the price was ${(off * 100).toFixed(1)}% off`); }
  }
});

test('commands never change what is already on the chart, and going back to normal undoes them', () => {
  for (const at of [0, 1, 2]) {
    const s = market(), quiet = market(); s.m.newest(); quiet.m.newest(); const c = kinds(s)[at], shot = () => JSON.stringify([s.m.candles(c, 15000, 120), s.m.candles(c, 3600000, 24), every(s.m, c, now0 - minutes(1), now0)]), before = shot();
    s.m.send(c.pool, { type: 'run', x: 4, ms: 45000, then: 'back' }); s.m.send(c.pool, { type: 'order', side: 'buy', usd: 5000 }); s.m.send(c.pool, { type: 'crowd', x: 1 }); c.bars = c.path = c.ring = null; assert.equal(shot(), before, c.symbol);
    s.to(now0 + minutes(1)); assert.ok(s.m.status(c.pool).runs.length); assert.ok(every(s.m, c, now0, now0 + minutes(1)).some(t => t.side === 'buy' && Math.abs(t.usd / 5000 - 1) < .03));
    s.m.send(c.pool, { type: 'reset' }); s.to(now0 + minutes(20)); near(s.m.priceAt(c, now0 + minutes(20)) / quiet.m.priceAt(quiet.m.byPool(c.pool), now0 + minutes(20)), 1, .01); assert.equal(s.m.status(c.pool).runs.length, 0);
  }
});
test('stopping a pump leaves the price where it got to, and every tab and every reload sees the same chart', () => {
  const s = market(), c = s.m.established()[12]; s.m.send(c.pool, { type: 'run', x: 10, ms: 60000, then: 'hold' }); s.to(now0 + 25000); const mid = s.m.priceAt(c, now0 + 25000); s.m.send(c.pool, { type: 'stop' }); s.to(now0 + 27000); near(s.m.priceAt(c, now0 + 27000) / mid, 1, .15); assert.equal(s.m.status(c.pool).runs.length, 0); assert.equal(s.m.send(c.pool, { type: 'stop' }), null);
  const other = market(); other.m.load(JSON.parse(JSON.stringify(s.m.save()))); other.to(now0 + minutes(2)); s.to(now0 + minutes(2)); const d = other.m.byPool(c.pool); assert.deepEqual(other.m.candles(d, 15000, 60), s.m.candles(c, 15000, 60));
  assert.doesNotThrow(() => other.m.load({ [c.mint]: [{ at: 'x' }, null, { type: 'run', at: now0, a: 1 }], nonsense: 5 })); assert.equal(other.m.byPool(c.pool).orders, null, 'broken saved commands are ignored');
});
test('the crowd can be turned up and down, and quiet is quiet even right after a wild crowd or a pump', () => {
  const s = market(), c = s.m.established()[14]; let t = now0; const go = ms => s.to(t += ms), pace = () => every(s.m, c, t - minutes(1), t).length, usual = pace();
  s.m.send(c.pool, { type: 'crowd', x: 1.2 }); go(75000); const wild = pace(); assert.ok(wild > usual * 2 && wild > 600, 'wild is only ' + wild + ' a minute, usual is ' + usual);
  s.m.send(c.pool, { type: 'run', x: 3, ms: 10000, then: 'hold' }); go(11000); s.m.send(c.pool, { type: 'crowd', x: -.9 }); go(75000); assert.ok(pace() < wild / 8, 'quiet is ' + pace() + ' a minute, wild was ' + wild);
});
test('Trending mixes coins that have been around with coins that just launched', async () => {
  const s = market(); let old = 0, fresh = 0;
  for (let i = 0; i < 6; i++) {
    const t = now0 + i * minutes(37); s.to(t); const list = (await (await s.m.fetch('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=1h&page=1')).json()).data.slice(0, 12).map(d => s.m.byPool(d.attributes.address));
    const n = list.filter(c => t - c.created > minutes(360)).length; old += n; fresh += list.filter(c => t - c.created < minutes(60)).length; assert.ok(n >= 2, 'only ' + n + ' of the first twelve are older than six hours');
  }
  assert.ok(old >= 24 && fresh >= 10, old + ' older coins and ' + fresh + ' new ones in six lists');
});
test('a launch pumped past the end of its curve graduates, and nobody can sell more than there is', () => {
  const s = market(); s.m.newest(); const c = kinds(s)[2]; assert.ok(s.m.plan(c.pool, 60).graduates); s.m.send(c.pool, { type: 'run', x: 60, ms: 20000, then: 'hold' }); s.to(now0 + 25000); assert.equal(s.m.pair(c).dexId, 'pumpswap'); assert.ok(s.m.graduates().includes(c));
  const d = s.m.established()[21], plan = s.m.plan(d.pool, 1e-9); assert.ok(plan.short && plan.usd < plan.side); s.m.send(d.pool, { type: 'order', side: 'sell', usd: 1e9 }); s.to(now0 + 28000); assert.ok(s.m.priceAt(d, now0 + 28000) > 0); assert.ok(s.m.pair(d).liquidity.usd > 0);
});

/* ---------- trades and quotes, merged ---------- */
const feed = (demo = false) => run(`const window = {}, DEMO = ${demo}, samples = new Map(), tapes = new Map(), now = {}; const num = x => typeof x === 'number' && Number.isFinite(x), clamp = (x, a, b) => Math.min(b, Math.max(a, x));\n` + read('ui/js/35-feed.js'), 'Feed');
test('late trades are filed by time, and none is counted twice', () => {
  const F = feed(), t = 1e12, trade = (id, at, price, usd = 50) => ({ id, at, side: 'buy', usd, price });
  assert.deepEqual(F.trades('A', [trade('c', t + 3000, 3)]), { added: 1, late: false });
  assert.deepEqual(F.trades('A', [trade('b', t + 2000, 2), trade('c', t + 3000, 3), trade('a', t + 1000, 1)]), { added: 2, late: true });
  assert.deepEqual(F.since('A', 0).map(x => x.p), [1, 2, 3]); assert.equal(F.since('A', t + 2000).length, 2); assert.equal(F.since('A', 0).reduce((a, x) => a + x.v, 0), 150);
});
test('a page opened straight on a coin waits for the simulator, then follows every trade', async () => {
  const { Feed, window, load } = run(`const window = {}, DEMO = true, samples = new Map(), tapes = new Map(), now = { pool: 'A', view: 'trade' }, document = { hidden: false }; let load; const practiceReady = new Promise(done => { load = done; }), num = x => typeof x === 'number', stitch = (a, b = []) => a.concat(b), ingest = () => {}, Crowd = { rise: l => { window.risen = (window.risen || 0) + l.length; } }, chartLive = () => { window.drawn = (window.drawn || 0) + 1; }, redraw = () => {}, priced = () => [], phone = { matches: false }, leader = false, innerHeight = 900, innerWidth = 1440, $ = () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 100 }) });\n` + read('ui/js/35-feed.js'), '({ Feed, window, load })');
  Feed.sync(); assert.equal(Feed.running, false); // the coin is on screen, the simulator is still on its way
  window.SolisPractice = { trades: (pool, since) => since > 1e12 && window.sent ? [] : (window.sent = 1, [{ k: 1, at: Date.now(), side: 'buy', usd: 5, price: 2, tokens: 1, wallet: 'w' }]), quote: () => null }; load(true); await new Promise(r => setTimeout(r, 5));
  try { assert.equal(Feed.running, true, 'the chart would stand still after a reload'); assert.equal(Feed.since('A', 0).at(-1).p, 2); assert.ok(window.drawn >= 1); } finally { Feed.stop(); }
  assert.equal(Feed.running, false);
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
