/* The other people: how the market answers your orders, who calls coins out, and the replay of your own trades. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadLedger } from './helpers.mjs';
import { createMockMarket } from '../scripts/demo/mock-market.mjs';
import { createCallouts, CALLERS } from '../scripts/demo/callouts.mjs';

const read = p => readFileSync(fileURLToPath(new URL('../worker/ui/js/' + p, import.meta.url)), 'utf8'), MIN = 60000, HOUR = 60 * MIN;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' is not close to ' + b), middle = l => [...l].sort((a, b) => a - b)[l.length >> 1];
const now0 = Date.UTC(2026, 11, 29, 15), market = (from = now0) => { let t = from; const m = createMockMarket({ now: () => t, epoch: now0, pictures: false }); return { m, to: ms => { t = ms; }, now: () => t }; };
const deepOf = (m, c) => m.pair(c).liquidity.usd / 2, pools = m => m.established().filter(c => m.pair(c).liquidity);

/* ---------- the market answers ---------- */
test('a small order goes unnoticed, and the bigger it is the more it stirs up', () => {
  const s = market(), list = pools(s.m).slice(0, 14), size = share => middle(list.flatMap(c => ['buy', 'sell'].map(side => { const x = market(), y = x.m.byPool(c.pool), o = x.m.react(c.pool, { side, usd: deepOf(x.m, y) * share }); return o && o.kind !== 'calm' ? Math.abs(o.a) : 0; }).filter(Boolean)) || 0);
  for (const c of list) assert.equal(s.m.react(c.pool, { side: 'buy', usd: deepOf(s.m, c) * .002 }), null, 'nobody looks up for a tiny order');
  const [small, big, huge] = [.01, .08, .6].map(size); assert.ok(small > .003 && big > small * 2 && huge > big * 2, [small, big, huge].join(' < '));
});
test('the answer is real trades by real wallets, going the way it says', () => {
  const seen = new Set();
  for (const [i, side] of ['buy', 'sell', 'buy', 'sell', 'buy', 'sell'].entries()) for (const c of pools(market().m).slice(i * 5, i * 5 + 5)) {
    const from = now0 + i * 7 * MIN + c.seed % 997 * 60, s = market(from), o = s.m.react(c.pool, { side, usd: deepOf(s.m, s.m.byPool(c.pool)) * .1 }); assert.ok(o); assert.ok(o.at > from, 'it starts after your order'); s.to(o.at + o.ms + 20000);
    const e = s.m.echo(c.pool, o.at), y = s.m.byPool(c.pool), tape = s.m.trades(y, o.at - 1000, s.now(), 1e6).filter(t => t.why); assert.ok(e.over); assert.equal(e.kind, o.kind); if (o.kind === 'calm') { assert.equal(e.why, null); continue; }
    const way = (o.kind === 'with') === (side === 'buy') ? 'buy' : 'sell'; seen.add(e.why); assert.ok(e.trades > 0 && e.people > 0 && e.people <= e.trades, 'somebody answered'); assert.equal(tape.length, e.trades); near(tape.reduce((a, t) => a + t.usd, 0), e.usd, 1e-6);
    assert.ok(tape.every(t => t.side === way && t.why === e.why), c.symbol + ': ' + e.why + ' must be ' + way + 's'); assert.equal(e.moved > 0, way === 'buy');
    // The percentage is what those dollars do in a pool of that size, also when only the first few have come in.
    for (const at of [o.at + 3000, o.at + o.ms]) { s.to(at); const now = s.m.echo(c.pool, o.at), does = ((1 + (way === 'buy' ? 1 : -1) * now.usd / deepOf(market(from).m, c)) ** 2 - 1) * 100; assert.ok(Math.abs(now.moved - does) <= .1 + Math.abs(does) * .2, c.symbol + `: $${now.usd.toFixed(0)} said to move it ${now.moved.toFixed(2)}%, but that does ${does.toFixed(2)}%`); }
  }
  for (const why of ['copied', 'soldinto', 'panic', 'dip']) assert.ok(seen.has(why), 'nobody ever ' + why);
});
test('an answer changes nothing that already happened, is the same in every tab, and mostly wears off', () => {
  const c0 = pools(market().m)[3]; let lasting = [];
  for (let k = 0; k < 10; k++) {
    const from = now0 + k * 11 * MIN, s = market(from), quiet = market(from), c = s.m.byPool(c0.pool), shot = () => JSON.stringify([s.m.candles(c, 15000, 100), s.m.trades(c, from - MIN, from, 1e5)]), before = shot();
    const o = s.m.react(c.pool, { side: 'buy', usd: deepOf(s.m, c) * .3 }); c.bars = c.path = c.ring = null; assert.equal(shot(), before);
    const other = market(from); other.m.load(JSON.parse(JSON.stringify(s.m.save()))); for (const x of [s, other, quiet]) x.to(from + 5 * MIN); assert.deepEqual(other.m.candles(other.m.byPool(c.pool), 15000, 40), s.m.candles(c, 15000, 40));
    if (o.kind === 'calm') continue; const gap = x => Math.abs(Math.log(s.m.priceAt(c, x) / quiet.m.priceAt(quiet.m.byPool(c.pool), x))), peak = gap(o.at + o.ms); for (const x of [s, quiet]) x.to(o.at + 20 * MIN); lasting.push(gap(o.at + 19 * MIN) / peak);
  }
  assert.ok(lasting.length >= 5); assert.ok(middle(lasting) < .85, 'the move should fade, but ' + (middle(lasting) * 100).toFixed(0) + '% of it stays');
});
test('making the market jump is no way to make money, and a big order always gets an answer', () => {
  for (const [part, limit, calm] of [[.1, 1.6, [0, 0]], [.01, .8, [.08, .3]]]) {
    const s = market(), list = pools(s.m), got = { buy: [], sell: [] }, avg = l => l.reduce((a, b) => a + b, 0) / l.length;
    for (let k = 0; k < 70; k++) { s.to(now0 + Math.round(k * 6.13 * MIN)); for (const [i, c] of list.entries()) { const side = (i + k) % 2 ? 'buy' : 'sell', o = s.m.react(c.pool, { side, usd: deepOf(s.m, c) * part }); if (o) got[side].push(o); s.m.send(c.pool, { type: 'reset' }); c.orders = null; } }
    for (const [side, l] of Object.entries(got)) {
      const change = avg(l.map(o => Math.expm1(o.a))) * 100, share = kind => l.filter(o => o.kind === kind).length / l.length, what = `${side} of ${part * 100}% of the pool: `; assert.ok(l.length > 600); assert.ok(Math.abs(change) < limit, what + `moves the price by ${change.toFixed(2)}% on average, only through what others do`);
      assert.ok(share('with') > .35 && share('with') < .72 && share('against') > .2 && share('with') > share('against'), what + 'with ' + share('with').toFixed(2) + ' against ' + share('against').toFixed(2)); assert.ok(share('calm') >= calm[0] && share('calm') <= calm[1], what + 'nobody cared ' + (share('calm') * 100).toFixed(0) + '% of the time');
    }
  }
});
test('the same trick wears out, and followers make people listen', () => {
  const c = pools(market().m)[5], s = market(), first = s.m.react(c.pool, { side: 'buy', usd: deepOf(s.m, s.m.byPool(c.pool)) * .2 }); let last = first; for (let i = 0; i < 5; i++) { s.to(s.now() + 20000); last = s.m.react(c.pool, { side: 'buy', usd: deepOf(s.m, s.m.byPool(c.pool)) * .2 }); }
  assert.ok(last.w < first.w * .6, 'the sixth buy in two minutes should draw less of a crowd'); const calls = fans => middle(pools(market().m).slice(0, 12).map(x => { const y = market(); return Math.abs(y.m.react(x.pool, { call: true, fans }).a); }));
  assert.ok(calls(.8) > calls(0) * 4, 'a call without followers hardly moves anything'); assert.equal(s.m.status(c.pool).mine, false, 'answers are not taken for the admin panel\'s doing');
});

test('the note over the chart counts a trade the moment its bubble rises, and pocket change gets no bubble', () => {
  let usd = 100, said = '', draw = null; const puffs = [], box = { left: 0, right: 10, top: 0, bottom: 10 }, echo = () => ({ side: 'buy', kind: 'with', why: 'copied', people: 3, wallets: ['a', 'b'], usd, moved: 2, over: false });
  const give = { DEMO: true, window: { SolisPractice: { echo } }, region: (name, views, fn) => { draw = fn; }, prefs: () => ({ crowd: true }), engine: { S: { trades: [{ pool: 'P', side: 'buy', quantity: 1, fill: 500, crowd: { at: Date.now() - 4000 } }], calls: [], positions: {} } }, Ledger: { followers: () => 0 }, Chart: { replaying: false, puff: l => puffs.push(...l) }, now: { pool: 'P' }, phone: { matches: false },
    $: () => ({ getBoundingClientRect: () => box }), html: (s, ...v) => s.reduce((a, x, k) => a + x + [].concat(v[k] ?? '').join(''), ''), icon: () => '', paint: (el, h) => { said = h; }, redraw: () => draw(), privateColors: Array(8).fill('#fff'), seedOf: () => 1, money: v => '$' + v, pct: v => v + '%', ptone: () => '' };
  const Crowd = new Function(...Object.keys(give), read('56-crowd.js') + '\nreturn Crowd;')(...Object.values(give)); draw(); assert.match(said, /3 traders copying you.*\$100/); usd = 647;
  Crowd.rise([2, 30, 500, 7, 8].map(usd => ({ side: 'buy', usd, wallet: 'w' }))); assert.match(said, /\$647/); assert.deepEqual(puffs.map(x => /\$(\d+)/.exec(x.mark)[1]), ['500', '30', '8']); Crowd.rise([]); assert.equal(puffs.length, 3);
});

/* ---------- the callers ---------- */
test('calls are about coins that exist, in the past, and the same in every tab', () => {
  const s = market(), a = createCallouts(s.m, { now: s.now }), b = createCallouts(market().m, { now: s.now }), list = a.latest(400); assert.ok(list.length >= 40, 'only ' + list.length + ' calls in three hours'); assert.deepEqual(b.latest(400), list);
  for (const c of list) { const coin = s.m.byPool(c.pool); assert.ok(coin && c.symbol === coin.symbol && c.mint === coin.mint); assert.ok(c.at <= now0 && c.at > coin.created, 'called before it existed'); near(c.price, s.m.priceAt(coin, c.at), c.price * 1e-9); assert.ok(c.peak >= Math.max(1, c.x) - 1e-9); assert.ok(c.text.length > 3); }
  assert.ok(list.every((c, i) => !i || c.at <= list[i - 1].at), 'newest first'); assert.equal(new Set(CALLERS.map(c => c[0])).size, CALLERS.length); assert.equal(a.people.length, CALLERS.length);
  const was = list[0].at; s.to(now0 + 40 * MIN); const later = a.latest(400); assert.ok(later[0].at > was, 'new calls keep coming'); assert.deepEqual(later.filter(c => c.at <= was).slice(0, 5).map(c => c.id), list.slice(0, 5).map(c => c.id)); assert.equal(a.since(now0 + 35 * MIN).length, later.filter(c => c.at > now0 + 35 * MIN).length);
});
test('some callers are worth following and some are not', () => {
  const s = market(), a = createCallouts(s.m, { now: s.now }); let rows = null; for (let i = 0; i < 9 && !rows; i++) rows = a.top(); assert.equal(rows.length, CALLERS.length); assert.ok(rows.every(r => r.calls >= 8 && r.wins >= 0 && r.wins <= 1 && r.usual >= 1 && r.best.x >= r.usual));
  const avg = l => l.reduce((n, r) => n + r.wins, 0) / l.length, best = avg(rows.slice(0, 4)), worst = avg(rows.slice(-4)); assert.ok(best > worst + .2 && best < .9, 'the best four hit 2x in ' + (best * 100).toFixed(0) + '% of their calls, the worst four in ' + (worst * 100).toFixed(0) + '%');
});
test('your own call needs a position, once an hour, and is kept, scored and carried along', async () => {
  const { Ledger } = await loadLedger(), POOL = 'P'.repeat(43), NEXT = 'N'.repeat(43), MINT = 'M'.repeat(43); let t = now0; const x = { pool: POOL, mint: MINT, symbol: 'DEMO', name: 'Demo', price: 1, cap: 1e6, liq: 1e5, stage: 'pool', at: t }, q = { [POOL]: x, [NEXT]: null };
  const L = Ledger.create({ quote: p => q[p], now: () => t, emit: () => {} }); L.S = Ledger.initial(); assert.throws(() => L.callOut(POOL), /only call out a coin you hold/); L.execute(POOL, 'buy', 100); const c = L.callOut(POOL, 'x'.repeat(300));
  assert.equal(c.text.length, 90); assert.ok(c.price > 1, 'measured from the price on screen, your own push included'); assert.throws(() => L.callOut(POOL), /min ago/); t += 61 * MIN; q[POOL] = { ...x, price: 4, cap: 4e6, at: t }; L.mark?.(q[POOL]); L.callOut(POOL, 'again'); assert.equal(L.S.calls.length, 2);
  t += 1000; q[NEXT] = { ...x, pool: NEXT, price: 4, at: t }; L.movePool(POOL, q[NEXT]); assert.ok(L.S.calls.every(y => y.pool === NEXT)); const back = Ledger.load(JSON.parse(JSON.stringify(L.S))); assert.deepEqual(back.calls.map(y => [y.id, y.pool, y.price]), L.S.calls.map(y => [y.id, y.pool, y.price]));
  const bad = Ledger.load({ ...JSON.parse(JSON.stringify(L.S)), calls: [{ pool: 'x' }, null, 7], follows: [2, 2, -1, 'a', 5] }); assert.deepEqual(bad.calls, []); assert.deepEqual(bad.follows, [2, 5]);
});
test('good calls bring followers, duds cost some, and there are never fewer than none', async () => {
  const { Ledger } = await loadLedger(), call = (x, ago = HOUR) => ({ price: 1, top: x, at: now0 - ago }), n = l => Ledger.followers(l, now0); assert.equal(n([]), 0); assert.equal(n([call(1)]), 0);
  const ladder = [1.3, 1.6, 2.2, 3.5, 6, 12].map(x => n([call(x)])); assert.ok(ladder.every((v, i) => v > (ladder[i - 1] || 0)), ladder.join(' ')); assert.ok(n([call(1.01), call(6)]) < n([call(6)])); assert.equal(n([call(1, MIN), call(6)]), n([call(6)]), 'a call that was just made is not a dud yet');
});
test('selling right after your own call costs followers, taking profit after it doubled does not', async () => {
  const { Ledger } = await loadLedger(), POOL = 'P'.repeat(43), MINT = 'M'.repeat(43); let t = now0, x = { pool: POOL, mint: MINT, symbol: 'DEMO', name: 'Demo', price: 1, cap: 1e6, liq: 1e6, stage: 'pool', at: t };
  const start = () => { t = now0; x = { ...x, price: 1, at: t }; const L = Ledger.create({ quote: () => x, now: () => t, emit: () => {} }); L.S = Ledger.initial(); L.S.calls = [{ pool: POOL, mint: 'O'.repeat(43), at: t - HOUR, price: 1, top: 6 }]; L.execute(POOL, 'buy', 100); L.callOut(POOL, 'go'); return L; }, fans = L => Ledger.followers(L.S.calls, t);
  const sell = (L, part, after, price = 1) => { t += after; x = { ...x, price, at: t }; L.mark?.(x); for (const c of L.S.calls) if (c.pool === POOL && c.mint === MINT) c.top = Math.max(c.top, price); const had = L.S.positions[POOL].quantity, r = L.execute(POOL, 'sell', had * part); return L.dumped(r.trade, had); };
  let L = start(), n = fans(L); assert.ok(n > 300); assert.ok(sell(L, 1, MIN)); assert.equal(fans(L), Math.floor(n * .7)); assert.equal(Ledger.load(JSON.parse(JSON.stringify(L.S))).calls[0].dumped, true);
  L = start(); assert.equal(sell(L, .2, MIN), null, 'trimming a little is fine'); L = start(); assert.equal(sell(L, 1, 20 * MIN), null, 'later is fine'); L = start(); assert.equal(sell(L, 1, MIN, 2.5), null, 'they had their chance to double'); L = start(); L.S.calls.shift(); assert.equal(sell(L, 1, MIN), null, 'no call, no complaints');
});

test('while your own order still pushes the price, other people\'s calls show that price too', () => {
  const s = market(), people = createCallouts(s.m, { now: s.now }), first = people.latest(1)[0], other = people.latest(60).find(c => c.pool !== first.pool), up = 1.35, sim = { callers: people.people, calls: (n, by) => people.latest(n, by), callsOn: (pool, since) => people.on(pool, since), price: pool => s.m.priceAt(s.m.byPool(pool), s.now()) };
  const Calls = new Function('DEMO', 'window', 'act', 'inputs', 'engine', 'prefs', 'Q', 'leader', 'num', 'multiple', read('57-callouts.js') + '\nreturn Calls;')(true, { SolisPractice: sim }, {}, {}, { S: { calls: [], trades: [], follows: [], hidden: {}, positions: {} }, pushAt: pool => pool === first.pool ? Math.log(up) : 0 }, () => ({}), new Map(), true, Number.isFinite, String);
  const a = Calls.on(first.pool).find(c => c.id === first.id), b = Calls.on(other.pool).find(c => c.id === other.id); near(a.now, first.now * up, first.now * 1e-9); near(a.x, first.x * up, 1e-9); assert.ok(a.peak >= a.x - 1e-9, 'the best is never below what it is now'); assert.equal(a.price, first.price, 'the price at the call stays'); near(b.now, other.now, other.now * 1e-9);
});

/* ---------- with real coins ---------- */
test('real coins get no made-up callers and nobody reacts to paper trades', () => {
  const trap = { SolisPractice: new Proxy({}, { get: (_, k) => { throw Error('live mode asked the simulator for ' + String(k)); } }) }, act = {}, inputs = {}, S = { calls: [], trades: [], follows: [3], hidden: {}, positions: {} }, noop = () => {};
  const Crowd = new Function('DEMO', 'window', 'region', 'prefs', 'engine', 'Ledger', read('56-crowd.js') + '\nreturn Crowd;')(false, trap, noop, () => ({ crowd: true, moments: false }), { S }, { followers: () => 500 });
  const t = { pool: 'P', side: 'buy', quantity: 1e6, fill: 1 }; Crowd.hear(t); Crowd.told({ pool: 'P' }); Crowd.tick(); assert.equal(t.crowd, undefined);
  const Calls = new Function('DEMO', 'window', 'act', 'inputs', 'engine', 'prefs', 'Q', 'leader', 'num', 'multiple', read('57-callouts.js') + '\nreturn Calls;')(false, trap, act, inputs, { S, pushAt: () => 0 }, () => ({ callAlerts: true }), new Map(), true, Number.isFinite, String); assert.deepEqual(Calls.on('P'), []); assert.equal(Calls.countOn('P'), 0); assert.doesNotThrow(Calls.listen);
});

/* ---------- the replay ---------- */
// A round trip in the simulated market, and the film the page makes of it.
async function filmed({ steps = [['buy', 300, 0], ['buy', 200, 40], ['sell', .5, 90], ['sell', 1, 150]], after = 60, candles = true, coin = 4 } = {}) {
  const { Ledger, Market } = await loadLedger(), s = market(), c = pools(s.m)[coin]; let list = [];
  const L = Ledger.create({ quote: p => p === c.pool ? { ...Market.fromDex(s.m.pair(c)), at: s.now() } : null, now: s.now, emit: () => {} }); L.S = Object.assign(Ledger.initial(), { slippage: 100, maxPosition: 100 });
  for (const [side, n, at] of steps) { s.to(now0 + at * 1000); const p = L.S.positions[c.pool]; L.execute(c.pool, side, side === 'buy' ? n : p.quantity * n); } s.to(now0 + (steps.at(-1)[2] + after) * 1000); if (L.S.positions[c.pool]) { const p = L.S.positions[c.pool]; p.mark = s.m.priceAt(c, s.now()); p.markAt = s.now(); }
  const pen = new Proxy({ canvas: { width: 1080 } }, { get: (o, k) => k === 'measureText' ? x => ({ width: 9 * String(x).length }) : /Gradient$/.test(String(k)) ? () => ({ addColorStop: () => {} }) : k in o ? o[k] : (...a) => { if (a.some(v => typeof v === 'number' && !Number.isFinite(v))) list.push(String(k) + '(' + a + ')'); }, set: (o, k, v) => { o[k] = v; return true; } });
  const portfolio = read('70-portfolio.js'), card = portfolio.slice(portfolio.indexOf('function resultFor'), portfolio.indexOf('function overall')), chart = read('40-chart.js'), press = chart.slice(chart.indexOf('function pressed'), chart.indexOf('const Chart = ')), prefs = () => ({ unit: 'cap' }), quotes = new Map([[c.pool, { ...Market.fromDex(s.m.pair(c)) }]]);
  const give = { act: {}, inputs: {}, engine: L, Ledger, DEMO: true, window: { SolisPractice: { candles: (pool, sec, limit, before) => candles ? s.m.candles(c, sec * 1000, limit, before ? before * 1000 : null).reverse() : [] } }, Date: { now: s.now }, prefs, Q: quotes, Feed: { since: () => [] }, Net: { ask: async () => ({ data: [] }) }, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), num: Number.isFinite,
    ticker: x => x.symbol, supplyOf: () => 1e9, money: v => '$' + Math.round(v), usd: v => '$' + v.toFixed(2), gain: v => (v < 0 ? '-$' : '+$') + Math.abs(v).toFixed(2), pct: v => v.toFixed(1) + '%', multiple: v => v.toFixed(1) + 'x', priceText: v => '$' + v, spanText: v => v / 1000 + 's', clockText: String, display: {}, coinImage: async () => null, fitText: (_, t) => t, brandMark: () => {}, Crowd: { note: () => '' }, document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }), fonts: { load: async () => {} } } };
  const Reel = new Function(...Object.keys(give), press + card + read('72-replay.js') + '\nreturn Reel;')(...Object.values(give)); return { Reel, L, c, s, pen, broken: list, shoot: () => Reel.shoot(c.mint) };
}
test('a replay shows every buy and sell where it happened and ends with the real result', async () => {
  for (const coin of [1, 4, 9]) {
    const { Reel, L, shoot, pen, broken } = await filmed({ coin }), f = await shoot(), ms = f.step * 1000, trades = [...L.S.trades].reverse(); assert.equal(f.fills.length, 4); assert.equal(f.rough, false); assert.ok(f.list.length >= 20 && f.list.length <= 90, f.list.length + ' candles');
    for (const [i, t] of trades.entries()) { const b = f.list[Math.floor((t.time - f.start) / ms)]; for (const at of [t.time - 1, t.time]) { const price = t.quote * Math.exp(L.pushAt(t.pool, at)); assert.ok(price >= b[3] * (1 - 1e-9) && price <= b[2] * (1 + 1e-9), 'the candle does not reach the price of trade ' + i); } assert.ok(f.marks[i].s > 0 && f.marks[i].s < f.end); near(Reel.moment(f, f.marks[i].s), t.time, 1); }
    assert.ok(f.beats.every((b, i) => !i || b[0] >= f.beats[i - 1][0] && b[1] >= f.beats[i - 1][1]), 'time never runs backwards'); assert.ok(f.length > 8 && f.length < 20, 'it lasts ' + f.length + ' s');
    const spent = trades.filter(t => t.side === 'buy').reduce((a, t) => a + t.quantity * t.fill + t.fee + (t.network || 0), 0), won = trades.reduce((a, t) => a + (t.side === 'sell' ? t.pnl : 0), 0), end = Reel.purse(f, Reel.moment(f, f.length), f.length), just = Reel.purse(f, Reel.moment(f, f.end - .001), f.end - .001);
    near(end.spent, spent, .01); near(end.pnl, won, .01); near(just.pnl, won, .01); assert.equal(Reel.purse(f, f.start, .1), null, 'no result before the first buy');
    for (let s = 0; s <= f.length + .01; s += .05) Reel.draw(pen, f, s); assert.deepEqual(broken, [], 'a frame was drawn with a number that is not one');
    let held = ''; pen.fillText = (text, x, y) => { if (x === 792 && y === 1202) held = text; }; const heldAt = s => { held = ''; Reel.draw(pen, f, s); return held; }, last = f.marks.at(-1).s, whole = (f.trip.closed - f.trip.opened) / 1000 + 's'; for (const s of [last + .02, (last + f.end) / 2, f.end - .01, f.end + .1]) assert.equal(heldAt(s), whole, 'you held it until the last sale, not longer'); assert.notEqual(heldAt((f.marks[0].s + last) / 2), whole); delete pen.fillText;
    // Whatever the price has touched so far stays in the picture, and the picture never jumps.
    let hi = 0, lo = Infinity, was = null; f.range.forEach(([a, b], i) => { const m = Reel.moment(f, i / 30), n = Math.min(f.list.length - 1, Math.floor((m - f.start) / ms)); for (let j = 0; j < n; j++) { hi = Math.max(hi, f.list[j][2]); lo = Math.min(lo, f.list[j][3]); } assert.ok(!hi || a < lo && b > hi, 'a candle leaves the picture at frame ' + i); if (was) assert.ok(Math.abs(Math.log((b - a) / (was[1] - was[0]))) < .35, 'the picture jumps at frame ' + i); was = [a, b]; });
  }
});
test('trades right after each other each land at their own moment', async () => {
  for (const steps of [[['buy', 300, 0], ['buy', 300, 2], ['sell', 1, 100]], [['buy', 500, 0], ['buy', 500, 1], ['buy', 500, 2], ['sell', .5, 60], ['sell', .5, 60.4], ['sell', 1, 62]], [['buy', 300, 0], ['buy', 300, .3], ['sell', 1, 1]], [['buy', 100, 0], ['buy', 100, 40], ['sell', 1, 5 * 3600]]]) {
    const { Reel, L, shoot, pen, broken } = await filmed({ steps }), f = await shoot(), trades = [...L.S.trades].reverse(); assert.equal(f.marks.length, trades.length);
    for (const [i, t] of trades.entries()) { near(Reel.moment(f, f.marks[i].s), t.time, 1); assert.ok(!i || f.marks[i].s > f.marks[i - 1].s, 'one after the other'); }
    assert.ok(f.beats.every((b, i) => !i || b[0] >= f.beats[i - 1][0] && b[1] >= f.beats[i - 1][1]), 'time never runs backwards'); for (let s = 0; s <= f.length; s += .1) Reel.draw(pen, f, s); assert.deepEqual(broken, []);
  }
});
test('your own spike counts from the moment your order lands', async () => {
  const first = market().m, small = pools(first).map((c, i) => [i, first.pair(c).liquidity.usd]).sort((a, b) => a[1] - b[1]).slice(0, 3).map(x => x[0]);
  for (const coin of small) {
    const { Reel, L, shoot, pen } = await filmed({ coin, steps: [['buy', 2400, 0], ['sell', .5, 60], ['sell', 1, 90]] }), f = await shoot(), [buy, sale] = [...L.S.trades].reverse(), price = (t, at) => t.quote * Math.exp(L.pushAt(t.pool, at)), worth = buy.quantity * price(buy, buy.time), spent = buy.quantity * buy.fill + buy.fee + (buy.network || 0); assert.ok(buy.moved > 15, 'big enough to see: ' + buy.moved);
    let cap = ''; pen.fillText = (text, x, y) => { if (x === 192 && y === 154) cap = text; }; const at = s => Reel.purse(f, Reel.moment(f, s), s);
    for (const d of [.001, .1, .2, .5]) near(at(f.marks[0].s + d).pnl, worth - spent, spent * .004); Reel.draw(pen, f, f.marks[0].s + .3); near(+cap.replace(/\D/g, '') / (price(buy, buy.time) * 1e9), 1, .004);
    const left = buy.quantity - sale.quantity, back = sale.quantity * sale.fill - sale.fee - (sale.network || 0); near(at(f.marks[1].s - .0001).pnl, buy.quantity * price(sale, sale.time - 1) - spent, spent * .01);
    for (const d of [.001, .1, .2, .5]) near(at(f.marks[1].s + d).pnl, back + left * price(sale, sale.time) - spent, spent * .01);
    // Inside the candle of a big order the price does not run back to where it was before.
    for (const [t, way] of [[buy, 1], [sale, -1]]) { const i = Math.floor((t.time - f.start) / f.step / 1000), b = f.list[i], u = (t.time - b[0] * 1000) / f.step / 1000, end = way * Math.min(way * price(t, t.time), way * b[4]); assert.ok(f.paths[i].filter(q => q[0] > u + 1e-9).every(q => way * q[1] >= way * end - end * .001), t.side + ': the price went back'); }
  }
});
test('a position you still hold can be replayed up to now, and long trades use bigger candles', async () => {
  const open = await filmed({ steps: [['buy', 400, 0]], after: 200 }), f = await open.shoot(); assert.equal(f.open, true); near(f.list.at(-1)[4] / open.L.S.positions[open.c.pool].mark, Math.exp(open.L.pushAt(open.c.pool)), 1e-6); near(Reel(open).purse(f, 0, f.length).pnl, open.L.ride(open.c.pool, open.c.mint).pnl, .01);
  const long = await filmed({ steps: [['buy', 400, 0], ['sell', 1, 6 * 3600]] }), g = await long.shoot(); assert.ok(g.step >= 300 && g.list.length <= 90, g.list.length + ' candles of ' + g.step + ' s'); assert.ok(f.step < g.step);
  function Reel(x) { return x.Reel; }
});
test('without old candles the replay draws an outline from what is known, and says so', async () => {
  const x = await filmed({ candles: false }), f = await x.shoot(); assert.equal(f.rough, true); assert.ok(f.list.length >= 2); for (let s = 0; s <= f.length; s += .2) x.Reel.draw(x.pen, f, s); assert.deepEqual(x.broken, []);
  await assert.rejects(x.Reel.shoot('nothing'), /no trade to replay/);
});
