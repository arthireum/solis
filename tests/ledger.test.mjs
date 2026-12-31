import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLedger } from './helpers.mjs';

const POOL = 'P'.repeat(43), MINT = 'M'.repeat(43), NEXT = 'N'.repeat(43);
async function setup(patch = {}, quote = {}, extra = {}) {
  const { Ledger, Market } = await loadLedger(); let t = Date.UTC(2026, 11, 29, 15);
  const quotes = { [POOL]: { pool: POOL, mint: MINT, symbol: 'DEMO', name: 'Demo', price: 1, cap: 1e6, liq: 100000, stage: 'pool', at: t, ...quote } }, events = [];
  const L = Ledger.create({ quote: p => quotes[p], now: () => t, emit: (type, x) => events.push({ type, ...x }), ...extra });
  L.S = { ...Ledger.initial(), ...patch };
  const price = p => { quotes[POOL] = { ...quotes[POOL], price: p, cap: p * 1e6, at: t }; };
  return { Ledger, Market, L, quotes, events, price, wait: ms => { t += ms; }, clock: () => t };
}
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, a + ' is not close to ' + b);

test('original ledger behaviour is unchanged: fees, balances, limits, profit, stale quotes', async () => {
  const { L, price, wait } = await setup();
  L.execute(POOL, 'buy', 100);
  assert.equal(L.S.cash, 9899.7);
  assert.ok(L.S.positions[POOL].quantity < 100);
  assert.throws(() => L.execute(POOL, 'sell', 1000), /impact|Not enough/);
  price(1.2);
  L.execute(POOL, 'sell', L.S.positions[POOL].quantity);
  assert.equal(Object.keys(L.S.positions).length, 0);
  assert.ok(L.S.cash > 10000);
  assert.equal(L.S.trades.length, 2);
  assert.ok(L.S.trades[0].pnl > 0);
  wait(60000);
  assert.throws(() => L.execute(POOL, 'buy', 100), /Fresh/);
});

test('cash, cost and profit always reconcile', async () => {
  const { L, price } = await setup();
  L.execute(POOL, 'buy', 400, { network: .2 }); price(1.4); L.execute(POOL, 'buy', 300, { network: .2 }); price(1.1);
  L.execute(POOL, 'sell', L.S.positions[POOL].quantity * .35, { network: .2 }); price(2); L.execute(POOL, 'sell', L.S.positions[POOL].quantity * .5);
  const m = L.metrics(); near(m.equity, L.S.start + m.realized + m.unreal); near(m.pnl, m.realized + m.unreal);
  L.execute(POOL, 'sell', L.S.positions[POOL].quantity); near(L.S.cash, L.S.start + L.metrics().realized);
});

test('position cap, cash and impact guards', async () => {
  const { L } = await setup();
  assert.throws(() => L.execute(POOL, 'buy', 2600), /impact/);
  assert.throws(() => L.execute(POOL, 'buy', 2600, { slip: 50 }), /max position/);
  L.S.maxPosition = 100; assert.throws(() => L.execute(POOL, 'buy', 9999, { slip: 50 }), /Not enough paper cash/);
  assert.throws(() => L.execute(POOL, 'buy', NaN), /above zero/); assert.throws(() => L.execute(POOL, 'buy', -5), /above zero/);
});

test('a launch-curve coin with no reported liquidity can be traded, with the curve fee', async () => {
  const { L, Market } = await setup({}, { stage: 'curve', dex: 'pumpfun', liq: null, quote: 'SOL', supply: 1e9, price: 1e-5, cap: 1e4, priceNative: 1e-7 });
  const x = { stage: 'curve', dex: 'pumpfun', quote: 'SOL', supply: 1e9, priceNative: 1e-7 };
  assert.throws(() => L.calc(POOL, 'buy', 50), /depth/, 'no curve reading yet, so no fill');
  const { L: L2, quotes } = await setup(); quotes[POOL] = { ...quotes[POOL], stage: 'curve', dex: 'pumpfun', liq: null, price: 1e-5, cap: 1e4, curve: Market.pumpCurve(x) };
  const a = L2.calc(POOL, 'buy', 50); assert.equal(a.model, 'curve-estimate'); assert.equal(a.feePct, 1.25);
  // Same answer as pushing SOL through x*y=k with 30 virtual SOL and 1.073B virtual tokens.
  const vTok = Math.sqrt(30 * 1073e6 / 1e-7), vSol = 30 * 1073e6 / vTok, dSol = 50 / 100, out = vTok - 30 * 1073e6 / (vSol + dSol); near(a.quantity / out, 1, 1e-9);
});

test('exit ladder sells in steps, then the stop closes the rest', async () => {
  const { L, price, events } = await setup();
  L.execute(POOL, 'buy', 500, { exits: [{ type: 'sl', at: 20, sell: 100 }, { type: 'tp', at: 50, sell: 50 }, { type: 'tp', at: 100, sell: 50 }] });
  const q0 = L.S.positions[POOL].quantity;
  price(1.6); L.tick(POOL); near(L.S.positions[POOL].quantity, q0 / 2, 1e-6);
  L.tick(POOL); near(L.S.positions[POOL].quantity, q0 / 2, 1e-6);
  price(2.2); L.tick(POOL); near(L.S.positions[POOL].quantity, q0 / 4, 1e-6);
  price(.7); L.tick(POOL); assert.equal(L.S.positions[POOL], undefined);
  assert.deepEqual(events.filter(e => e.type === 'exit').map(e => e.why), ['Take profit', 'Take profit', 'Stop loss']);
});

test('trailing stop follows the high and never moves down', async () => {
  const { L, price } = await setup(); L.S.prefs.ownImpact = false; L.execute(POOL, 'buy', 200, { exits: [{ type: 'trail', at: 10, sell: 100 }] });
  price(1.5); L.tick(POOL); price(1.4); L.tick(POOL); assert.ok(L.S.positions[POOL]);
  price(1.34); L.tick(POOL); assert.equal(L.S.positions[POOL], undefined); assert.equal(L.S.trades[0].reason, 'Trailing stop');
});

test('single stop and target from an old save still fire', async () => {
  const { Ledger, L, price } = await setup();
  const old = { version: 1, cash: 9000, start: 10000, trades: [], limits: [{ id: 'a', pool: POOL, mint: MINT, symbol: 'DEMO', side: 'buy', amount: 50, limit: .5, sl: null, tp: null, time: 1, status: 'Working' }], watch: {}, fee: .3, slippage: 8, maxPosition: 25, note: 'hi', ai: { prompt: '', grok: '', claude: '' }, positions: { [POOL]: { pool: POOL, mint: MINT, symbol: 'DEMO', quantity: 100, cost: 100, entry: 1, mark: 1, markAt: 1, sl: 15, tp: 40 } } };
  L.S = Ledger.load(JSON.parse(JSON.stringify(old)));
  assert.equal(L.S.cash, 9000); assert.equal(L.S.note, 'hi'); assert.equal(L.S.prefs.presets[0].slip, 8); assert.equal(L.S.limits.length, 1);
  price(1.5); L.tick(POOL); assert.equal(L.S.positions[POOL], undefined); assert.equal(L.S.trades[0].reason, 'Take profit');
});

test('a new save still carries every field the first release reads', async () => {
  const { L } = await setup(); L.execute(POOL, 'buy', 100, { exits: [{ type: 'sl', at: 25, sell: 100 }, { type: 'tp', at: 60, sell: 50 }, { type: 'tp', at: 120, sell: 100 }] });
  const s = JSON.parse(JSON.stringify(L.S)), p = s.positions[POOL]; assert.equal(s.version, 1);
  for (const k of ['pool', 'mint', 'symbol', 'quantity', 'cost', 'entry', 'mark', 'markAt']) assert.ok(p[k] !== undefined, k);
  assert.equal(p.sl, 25); assert.equal(p.tp, 120);
  for (const k of ['id', 'time', 'pool', 'mint', 'symbol', 'side', 'quantity', 'fill', 'quote', 'fee', 'impact', 'pnl', 'reason']) assert.ok(k in s.trades[0], k);
});

test('dip, breakout, profit and stop orders each wait for the right direction', async () => {
  const { L, price } = await setup(), base = { pool: POOL, mint: MINT, symbol: 'DEMO' };
  const dip = L.place({ ...base, side: 'buy', amount: 100, limit: .8 }), up = L.place({ ...base, side: 'buy', amount: 100, limit: 1.3 }); assert.equal(dip.when, 'lte'); assert.equal(up.when, 'gte');
  L.tick(POOL); assert.equal(L.S.trades.length, 0);
  price(.79); L.tick(POOL); assert.equal(dip.status, 'Filled'); assert.ok(L.S.trades[0].fill <= .8); assert.equal(up.status, 'Working');
  price(1.31); L.tick(POOL); assert.equal(up.status, 'Filled'); assert.equal(L.S.trades[0].reason, 'Breakout');
  const stop = L.place({ ...base, side: 'sell', pct: 50, limit: 1 }), q = L.S.positions[POOL].quantity; price(.95); L.tick(POOL); assert.equal(stop.status, 'Filled'); near(L.S.positions[POOL].quantity, q / 2);
});

test('a limit order is a trigger: once the market is there it fills at the market price, however big it is', async () => {
  const { L, price } = await setup(RICH, THIN), base = { pool: POOL, mint: MINT, symbol: 'DEMO' };
  const dip = L.place({ ...base, side: 'buy', amount: 2000, limit: .8, slip: 1 }); L.tick(POOL); assert.equal(dip.status, 'Working');
  price(.8); L.tick(POOL); assert.equal(dip.status, 'Filled'); assert.equal(L.S.trades[0].reason, 'Limit'); assert.ok(L.S.trades[0].fill > .8, 'its own impact is part of the price it pays');
});

test('orders that fill by themselves pay the priority fee and bribe too', async () => {
  const { L, price } = await setup(RICH, THIN, { sendFee: side => side === 'sell' ? 1.02 : 9 }); L.execute(POOL, 'buy', 100, { exits: [{ type: 'tp', at: 50, sell: 100 }] });
  price(2); L.tick(POOL); assert.equal(L.S.trades[0].reason, 'Take profit'); assert.equal(L.S.trades[0].network, 1.02);
});

test('orders without a direction (old saves) keep their original meaning', async () => {
  const { L, price } = await setup(); L.S.limits = [{ id: 'x', pool: POOL, mint: MINT, symbol: 'DEMO', side: 'buy', amount: 100, limit: .9, status: 'Working', time: 1 }];
  L.tick(POOL); assert.equal(L.S.limits[0].status, 'Working'); price(.89); L.tick(POOL); assert.equal(L.S.limits[0].status, 'Filled');
});

test('expired orders stop, and closing a position cancels its sell orders', async () => {
  const { L, wait, clock } = await setup(), base = { pool: POOL, mint: MINT, symbol: 'DEMO' };
  const o = L.place({ ...base, side: 'buy', amount: 10, limit: .1, expires: clock() + 1000 }); wait(2000); L.tick(POOL); assert.equal(o.status, 'Expired');
  L.execute(POOL, 'buy', 100); const s = L.place({ ...base, side: 'sell', pct: 100, limit: 5 }); L.execute(POOL, 'sell', L.S.positions[POOL].quantity); assert.equal(s.status, 'Canceled');
});

test('alerts fire once, by price or market cap', async () => {
  const { L, price, events } = await setup(); L.S.alerts.push({ id: 1, pool: POOL, metric: 'cap', when: 'gte', value: 1.5e6 }, { id: 2, pool: POOL, metric: 'price', when: 'lte', value: .5 });
  L.tick(POOL); price(1.6); L.tick(POOL); L.tick(POOL); assert.equal(events.filter(e => e.type === 'alert').length, 1); price(.4); L.tick(POOL); assert.equal(events.filter(e => e.type === 'alert').length, 2);
});

test('graduating to a new pool brings the position, orders and alerts along', async () => {
  const { L, quotes, price } = await setup(); L.execute(POOL, 'buy', 100); L.place({ pool: POOL, mint: MINT, symbol: 'DEMO', side: 'sell', pct: 100, limit: 3 }); L.S.alerts.push({ id: 1, pool: POOL, metric: 'price', when: 'gte', value: 9 }); const cost = L.S.positions[POOL].cost;
  quotes[NEXT] = { ...quotes[POOL], pool: NEXT }; assert.equal(L.movePool(POOL, quotes[NEXT]), true);
  assert.equal(L.S.positions[POOL], undefined); assert.equal(L.S.positions[NEXT].cost, cost); assert.equal(L.S.limits[0].pool, NEXT); assert.equal(L.S.alerts[0].pool, NEXT);
  L.execute(NEXT, 'sell', L.S.positions[NEXT].quantity); assert.equal(Object.keys(L.S.positions).length, 0); price(1);
});

test('added paper cash is not counted as profit', async () => {
  const { L } = await setup(); L.addCash(5000); assert.equal(L.metrics().pnl, 0); near(L.today().pnl, 0); assert.throws(() => L.addCash(-1)); assert.throws(() => L.addCash(1e12));
});

test('today starts from the last value before midnight', async () => {
  const { L, price, wait } = await setup(); L.S.prefs.ownImpact = false; L.execute(POOL, 'buy', 1000); price(1.5); L.mark({ pool: POOL, price: 1.5, cap: 1.5e6, at: Date.UTC(2026, 11, 29, 15) }); L.snapshot(true);
  const before = L.metrics().equity; wait(26 * 3600e3); L.addCash(1000); near(L.today().pnl, 0, .02); near(L.metrics().equity, before + 1000);
});

test('daily loss limit blocks buys but never blocks sells', async () => {
  const { L, price } = await setup(); L.S.prefs.lossLimit = 5; L.execute(POOL, 'buy', 2000); price(.5); L.mark({ pool: POOL, price: .5, at: Date.UTC(2026, 11, 29, 15), cap: 5e5 });
  assert.throws(() => L.execute(POOL, 'buy', 10), /loss limit/); L.execute(POOL, 'sell', L.S.positions[POOL].quantity);
});

test('round trips and statistics', async () => {
  const { Ledger, L, price, wait } = await setup();
  L.execute(POOL, 'buy', 100); wait(60000); price(2); L.execute(POOL, 'sell', L.S.positions[POOL].quantity / 2); L.execute(POOL, 'sell', L.S.positions[POOL].quantity);
  L.execute(POOL, 'buy', 100); wait(60000); price(1); L.execute(POOL, 'sell', L.S.positions[POOL].quantity);
  const { closed, open } = Ledger.trips(L.S.trades), s = Ledger.stats(closed); assert.equal(closed.length, 2); assert.equal(open.length, 0); assert.equal(s.wins, 1); assert.equal(s.winRate, 50); assert.equal(s.held, 60000); near(closed.reduce((a, c) => a + c.pnl, 0), L.metrics().realized, 1e-9);
  assert.ok(s.best.roi > 90 && s.worst.roi < -45); assert.equal(Object.values(Ledger.byDay(L.S.trades))[0].sells, 3);
});

test('a price above your average entry is always a profit, and one below it always a loss', async () => {
  const { L, quotes, price } = await setup({}, { liq: 40000 }), at = () => L.paper(quotes[POOL]).price;
  for (const [side, size] of [['buy', 500], ['buy', 1500], ['sell', .5], ['buy', 300], ['sell', .3]]) {
    L.execute(POOL, side, side === 'buy' ? size : L.S.positions[POOL].quantity * size, { slip: 100, network: .5 });
    for (const p of [.7, .98, 1.02, 1.6]) { price(p); L.mark(quotes[POOL]); const pos = L.S.positions[POOL], g = L.worth(pos) - pos.cost; assert.equal(Math.sign(g), Math.sign(at() - pos.entry), side + ' ' + size + ' at ' + p); near(g / pos.cost, at() / pos.entry - 1, 1e-9); }
    price(1);
  }
});

test('average entry and average exit tell exactly what a trade made', async () => {
  const { Ledger, L, price, wait } = await setup(), sell = f => L.execute(POOL, 'sell', L.S.positions[POOL].quantity * f, { network: .1 });
  L.execute(POOL, 'buy', 200, { network: .1 }); price(1.5); L.execute(POOL, 'buy', 300, { network: .1 }); let t = Ledger.lastTrip(L.S.trades, MINT); assert.equal(t.open, true); near(t.entry, L.S.positions[POOL].entry, 1e-12); assert.equal(t.exit, null);
  price(2); wait(1000); sell(.5); t = Ledger.lastTrip(L.S.trades, MINT); near(t.exit / t.entry - 1, L.S.positions[POOL].realized / (t.spent / 2), 1e-9); near(t.entry, L.S.positions[POOL].entry, 1e-12); // selling does not move your entry
  price(1.2); wait(1000); sell(1); t = Ledger.lastTrip(L.S.trades, MINT); assert.ok(!t.open); near((t.exit / t.entry - 1) * 100, t.roi, 1e-9); near(t.back - t.spent, t.pnl, 1e-9); near(L.S.cash, 10000 + t.pnl, 1e-9); assert.equal(t.buys + ' ' + t.sells, '2 2');
  L.execute(POOL, 'buy', 100); const again = Ledger.lastTrip(L.S.trades, MINT); assert.ok(again.open && again.buys === 1, 'buying back starts a new trade'); near(again.entry, L.S.positions[POOL].entry, 1e-12); assert.equal(Ledger.lastTrip(L.S.trades, NEXT), null);
});

test('one coin summed up: in, out, still held and the result always add up', async () => {
  const { L, quotes, price, wait } = await setup({}, { liq: 60000 }), sum = () => L.ride(POOL, MINT), sell = f => L.execute(POOL, 'sell', L.S.positions[POOL].quantity * f, { slip: 100, network: .3 }); assert.equal(sum(), null);
  L.execute(POOL, 'buy', 400, { slip: 100, network: .3 }); assert.equal(sum().exit, null); assert.equal(sum().madePct, null); wait(5000); price(1.8); sell(.4); wait(5000); price(.7); L.execute(POOL, 'buy', 200, { slip: 100, network: .3 }); price(1.1); L.mark(quotes[POOL]);
  const a = sum(); assert.ok(a.open); near(a.pnl, a.sold + a.value - a.bought, 1e-9); near(a.pnl, a.up + a.made, 1e-9); near(a.pct, a.pnl / a.bought * 100, 1e-9); near(a.upPct, (L.paper(quotes[POOL]).price / a.entry - 1) * 100, 1e-9); assert.deepEqual([a.buys, a.sells], [2, 1]); assert.ok(a.exit > a.entry && a.madePct > 0 && a.left > 0 && a.left < 1); near(L.S.cash, 10000 - a.bought + a.sold, 1e-9);
  wait(5000); sell(1); const b = sum(); assert.ok(!b.open && b.to > b.from && b.value === 0); near(b.pnl, b.sold - b.bought, 1e-9); near(L.S.cash, 10000 + b.pnl, 1e-9); near((b.exit / b.entry - 1) * 100, b.pct, 1e-9); wait(5000); L.execute(POOL, 'buy', 50); assert.ok(sum().open && sum().sold === 0, 'the next buy starts from zero');
});

test('selling your initials pays back exactly what you put in, costs and impact included', async () => {
  const { L, price, wait } = await setup({}, { liq: 40000, tf: { m5: { vol: 1e6 } } }); L.execute(POOL, 'buy', 1000, { slip: 100, network: 1 }); assert.equal(L.initials(POOL, { network: 1 }), null, 'nothing to take out while you are not up');
  wait(3600e3); price(2.5); const share = L.initials(POOL, { network: 1 }); assert.ok(share > 40 && share < 50, share + '% of the bag'); L.execute(POOL, 'sell', L.S.positions[POOL].quantity * share / 100, { slip: 100, network: 1 });
  const p = L.S.positions[POOL]; near(p.sold, p.bought, .01); near(L.S.cash, 10000, .01); assert.equal(L.initials(POOL, { network: 1 }), null, 'and only once');
});

test('your own spike never reaches the equity line or your risk limits', async () => {
  const { L, wait, quotes, clock } = await setup({ fee: 0, maxPosition: 100 }, { liq: 40000 }); L.snapshot(true); L.execute(POOL, 'buy', 3000, { slip: 100 }); L.mark(quotes[POOL]); assert.ok(L.metrics().equity > 10400); wait(1000); quotes[POOL].at = clock(); L.snapshot(true); near(L.S.equity.at(-1)[1], 10000, 1);
  L.S.prefs.lossLimit = 3; wait(6 * 3600e3); quotes[POOL].at = clock(); L.mark(quotes[POOL]); assert.ok(L.metrics().settled < 9700, 'once the spike has faded the cost of the impact is real'); assert.throws(() => L.execute(POOL, 'buy', 10), /loss limit/);
});

test('folding away old fills keeps realized profit intact', async () => {
  const { L } = await setup(); L.S.trades = Array.from({ length: 4000 }, (_, i) => ({ id: String(i), time: i, pool: POOL, mint: MINT, symbol: 'X', side: 'sell', quantity: 1, fill: 1, fee: .1, pnl: 1 })); L.execute(POOL, 'buy', 10); assert.equal(L.S.trades.length, 4000); near(L.metrics().realized, 4000);
});

test('damaged data is refused on restore and dropped on load', async () => {
  const { Ledger, L } = await setup(); assert.throws(() => Ledger.check({}), /not a Solis backup/); L.execute(POOL, 'buy', 10); const bad = JSON.parse(JSON.stringify(L.S)); assert.ok(Ledger.check(bad)); bad.positions[POOL].quantity = 'lots'; assert.throws(() => Ledger.check(bad), /damaged/); assert.equal(Object.keys(Ledger.load(bad).positions).length, 0);
  assert.equal(Ledger.load({ version: 1, cash: 5, prefs: { theme: 7, presets: 'x', buys: [1, 2, 'a', 4], exits: { rules: [{ type: 'sl', at: 500, sell: 1 }] } } }).prefs.theme, 'ink');
});

test('spreadsheet export cannot run formulas from token names', async () => {
  const { Ledger } = await setup(); const out = Ledger.csv([{ time: 0, symbol: '=HYPERLINK("x")', side: 'buy', quantity: 1, fill: 1, fee: 0, pnl: -4.2 }]); assert.match(out, /"'=HYPERLINK/); assert.match(out, /"-4.2"/);
});

test('a coin whose liquidity vanished counts as zero and can be written off', async () => {
  const { L, price, clock } = await setup(); L.execute(POOL, 'buy', 500); const cost = L.S.positions[POOL].cost; assert.throws(() => L.writeOff(POOL), /still has a market/);
  L.mark({ pool: POOL, price: 1, cap: 1e6, liq: 0, stage: 'pool', at: clock() }); near(L.metrics().equity, L.S.cash); near(L.metrics().unreal, -cost);
  const t = L.writeOff(POOL); near(t.pnl, -cost); near(L.metrics().realized, -cost); assert.equal(L.S.positions[POOL], undefined); price(1);
});

test('coins inside a restored file are cleaned', async () => {
  const { Ledger } = await setup(), s = Ledger.load({ version: 1, cash: 1, watch: { a: { pool: POOL, mint: MINT, symbol: { evil: 1 }, icon: 'https://evil.example/x.png', links: [{ type: 'web', url: 'javascript:alert(1)' }, { type: 'twitter', url: 'https://x.com/ok' }] } } }), w = s.watch[POOL];
  assert.equal(w.symbol, '?'); assert.equal(w.icon, null); assert.deepEqual(w.links, [{ type: 'twitter', url: 'https://x.com/ok' }]);
  assert.equal(Ledger.load({ version: 1, cash: 1, prefs: { theme: '"><script>', frame: '9x', unit: 'nope' } }).prefs.theme, 'ink');
});

/* ---------- your own price impact ---------- */
const THIN = { liq: 40000 }, RICH = { fee: 0, maxPosition: 100 }; // $20,000 on each side of the pool, no fees in the way

test('a big buy lifts the pool by the constant-product amount, and selling straight back costs only fees', async () => {
  const { L, quotes } = await setup(RICH, THIN), a = L.execute(POOL, 'buy', 2000, { slip: 50 });
  near(a.fp, 1.1); near(a.moved, 21); near(L.paper(quotes[POOL]).price, 1.21); near(L.paper(quotes[POOL]).cap, 1.21e6, 1e-3); assert.equal(L.S.trades[0].moved, 21);
  assert.equal(quotes[POOL].price, 1, 'the real quote is never touched');
  near(L.metrics().equity, 8000 + 2000 / 1.1 * 1.21, 1e-6); // the position counts at the price on screen, like on a real terminal
  near(L.metrics().settled, 10000, 1e-6); // with your own spike left out it is neither a profit nor an instant loss
  const b = L.execute(POOL, 'sell', L.S.positions[POOL].quantity, { slip: 50 }); near(b.fp, 1.1); near(L.S.cash, 10000, 1e-6); near(L.pushAt(POOL), 0);
  const { L: P } = await setup({}, THIN); P.execute(POOL, 'buy', 2000, { slip: 50 }); P.execute(POOL, 'sell', P.S.positions[POOL].quantity, { slip: 50 }); near(P.S.cash, 10000 - 12, 1e-6); // 0.3% each way
});

test('splitting a buy into small pieces does not dodge the impact', async () => {
  const one = (await setup(RICH, THIN)).L, many = (await setup(RICH, THIN)).L; one.execute(POOL, 'buy', 2000, { slip: 50 }); for (let i = 0; i < 20; i++) many.execute(POOL, 'buy', 100);
  near(many.S.positions[POOL].quantity, one.S.positions[POOL].quantity, 1e-6); near(many.pushAt(POOL), one.pushAt(POOL), 1e-9); near(many.metrics().equity, one.metrics().equity, 1e-6); near(many.metrics().settled, 10000, 1e-6);
});

test('the same holds on the launch curve', async () => {
  const { L, Market, quotes } = await setup(RICH), x = { stage: 'curve', dex: 'pumpfun', quote: 'SOL', supply: 1e9, priceNative: 1e-7 }; quotes[POOL] = { ...quotes[POOL], stage: 'curve', dex: 'pumpfun', liq: null, price: 1e-5, priceNative: 1e-7, cap: 1e4, curve: Market.pumpCurve(x) };
  const k = 30 * 1073e6, vTok = Math.sqrt(k / 1e-7), vSol = k / vTok; L.execute(POOL, 'buy', 300, { slip: 50 }); L.execute(POOL, 'buy', 200, { slip: 50 }); // SOL at $100
  near(L.S.positions[POOL].quantity / (vTok - k / (vSol + 5)), 1, 1e-9); near(L.paper(quotes[POOL]).priceNative / ((vSol + 5) ** 2 / k), 1, 1e-9);
});

test('real trading absorbs the push, faster on a busy coin', async () => {
  const { L, wait } = await setup(RICH, { ...THIN, tf: { m5: { vol: 20000 } } }); L.execute(POOL, 'buy', 2000, { slip: 50 }); const s = L.pushAt(POOL);
  wait(5 * 60e3); near(L.pushAt(POOL), s / 2); wait(5 * 60e3); near(L.pushAt(POOL), s / 4); wait(3 * 3600e3); assert.equal(L.pushAt(POOL), 0); near(L.metrics().unreal, 2000 / 1.1 - 2000, 1e-6); // what the impact really cost
  const quiet = await setup(RICH, { ...THIN, tf: { m5: { vol: 0 }, h1: { vol: 0 }, h24: { vol: 5 } } }); quiet.L.execute(POOL, 'buy', 2000, { slip: 50 }); quiet.wait(5 * 60e3); assert.ok(quiet.L.pushAt(POOL) > s * .85);
  const hot = await setup(RICH, { ...THIN, tf: { m5: { vol: 1e9 } } }); hot.L.execute(POOL, 'buy', 2000, { slip: 50 }); hot.wait(20e3); near(hot.L.pushAt(POOL), s / 2);
});

test('your own spike never sets off your targets, breakout orders, stops or alerts', async () => {
  const { L, price, wait, events } = await setup(RICH, { ...THIN, tf: { m5: { vol: 20000 } } }), base = { pool: POOL, mint: MINT, symbol: 'DEMO' };
  L.S.alerts.push({ id: 1, pool: POOL, metric: 'price', when: 'gte', value: 1.05 }); const up = L.place({ ...base, side: 'buy', amount: 50, limit: 1.05 });
  L.execute(POOL, 'buy', 2000, { slip: 50, exits: [{ type: 'tp', at: 5, sell: 50 }, { type: 'sl', at: 5, sell: 100 }, { type: 'trail', at: 3, sell: 100 }] });
  L.tick(POOL); assert.equal(events.filter(e => e.type !== 'fill').length, 0); assert.equal(up.status, 'Working'); assert.ok(L.S.positions[POOL]);
  const dip = L.place({ ...base, side: 'buy', amount: 50, limit: 1.15, slip: 50 }); assert.equal(dip.when, 'lte', 'direction follows the price on screen'); L.tick(POOL); assert.equal(dip.status, 'Working'); L.cancel(dip.id);
  wait(3 * 3600e3); price(.99); L.tick(POOL); assert.equal(L.S.trades[0].reason, 'Stop loss', 'the stop works as soon as the push is gone');
});

test('selling part of a bag dents the price for a while but does not trip the rest of the exits', async () => {
  const { L, price, wait, events, quotes } = await setup(RICH, { ...THIN, tf: { m5: { vol: 20000 } } }); L.execute(POOL, 'buy', 3000, { slip: 50 }); wait(6 * 3600e3); price(3); L.setExits(POOL, [{ type: 'trail', at: 8, sell: 100 }]); L.tick(POOL);
  const a = L.execute(POOL, 'sell', L.S.positions[POOL].quantity * .6, { slip: 50 }); assert.ok(a.moved < -8 && L.paper(quotes[POOL]).price < 3 * .92); L.tick(POOL); assert.equal(events.filter(e => e.type === 'exit').length, 0);
  price(2.7); L.tick(POOL); assert.equal(events.filter(e => e.type === 'exit').length, 1, 'a real fall still does');
});

test('with own impact off, every number is the same as before', async () => {
  const { L, quotes } = await setup(RICH, THIN); L.S.prefs.ownImpact = false; const a = L.execute(POOL, 'buy', 2000, { slip: 50 }); near(a.fp, 1.1); assert.equal(L.pushAt(POOL), 0); assert.equal(L.paper(quotes[POOL]), quotes[POOL]); near(L.metrics().equity, 8000 + 2000 / 1.1);
  const b = L.execute(POOL, 'buy', 2000, { slip: 50 }); near(b.fp, 1.1); const q = L.S.positions[POOL].quantity, c = L.execute(POOL, 'sell', q / 2, { slip: 50 }); near(c.fp, 1 - q / 2 / 20000); assert.deepEqual(L.S.push, {}); assert.ok(!('moved' in L.S.trades[0]));
});

test('the push is saved, reloaded and cleaned', async () => {
  const { Ledger, L } = await setup(RICH, THIN); L.execute(POOL, 'buy', 2000, { slip: 50 }); const s = JSON.parse(JSON.stringify(L.S)); assert.deepEqual(Ledger.load(s).push, s.push);
  assert.deepEqual(Ledger.load({ version: 1, cash: 1 }).push, {}); assert.equal(Ledger.load({ version: 1, cash: 1, prefs: {} }).prefs.ownImpact, true);
  assert.deepEqual(Ledger.load({ version: 1, cash: 1, push: { [POOL]: [[1, 0, 99, 1, 1, 1, 1], ['x'], null, [1, 0, .1, 0, 1, 1, 1]], nope: s.push[POOL] } }).push, {});
});

test('Max reserves fees and respects price impact, remaining position room and freshness', async () => {
  const { L, wait, Ledger } = await setup();
  near(L.maxBuy(POOL), 2500);
  near(L.maxBuy(POOL, {slip: 1}), 500);
  L.execute(POOL, 'buy', 500);
  const left = L.maxBuy(POOL, {slip: 10});
  assert.ok(left < 2100 && left > 1900);
  assert.doesNotThrow(() => L.calc(POOL, 'buy', left, {slip: 10}));
  assert.throws(() => L.calc(POOL, 'buy', left + 1, {slip: 10}), /position size/);
  wait(Ledger.FRESH_MS + 1);
  assert.equal(L.maxBuy(POOL), 0);
  const small = (await setup({cash: 100, start: 100, maxPosition: 100})).L;
  const order = small.calc(POOL, 'buy', small.maxBuy(POOL, {network: .25}), {network: .25});
  near(order.total, 100);
});

test('Scenarios account for round-trip costs and highlight depth without changing the ledger', async () => {
  const { L, Ledger, wait } = await setup();
  const order = L.calc(POOL, 'buy', 100, {network: .05}), before = JSON.stringify(L.S);
  const flat = L.stress(POOL, order, 0, 5);
  assert.ok(flat.pnl < -1 && flat.pnl > -1.2);
  assert.ok(L.stress(POOL, order, 25, 5).pnl > 20);
  assert.ok(L.stress(POOL, order, -25, 5).pnl < -25);
  assert.equal(L.stress(POOL, order, 0, .1).blocked, true);
  assert.equal(L.stress(POOL, order, -100, 5), null);
  assert.equal(JSON.stringify(L.S), before);
  wait(Ledger.FRESH_MS + 1);
  assert.equal(L.stress(POOL, order, 10, 5), null);
});

test('Trading delay and accessibility choices survive validated backups', async () => {
  const { Ledger } = await setup();
  const settings = delay => Ledger.load({version: 1, cash: 1000, prefs: {delay, reducedMotion: true, tapFX: false}}).prefs;
  assert.equal(settings('1500').delay, '1500');
  assert.equal(settings('-20').delay, '0');
  assert.equal(settings('0').reducedMotion, true);
  assert.equal(settings('3000').tapFX, false);
});

// Two open tabs, with the real hand-over code from 20-store.js and a small stand-in for the browser's locks.
test('two open tabs: the one you use leads, one opened in the background waits', async () => {
  const { readFileSync } = await import('node:fs'), code = readFileSync(new URL('../worker/ui/js/20-store.js', import.meta.url), 'utf8');
  const part = code.slice(code.indexOf("let hold = 0;"), code.indexOf("document.addEventListener('visibilitychange'")), disk = { rev: 1, more: false };
  const line = { holder: null, queue: [] }, rest = () => new Promise(r => setTimeout(r, 0));
  const locks = { request(name, a, b) { const steal = !!a.steal, fn = b || a; return new Promise((_, no) => { const me = { no, fn }, start = () => { line.holder = me; fn(); }; if (steal) { const old = line.holder; line.holder = null; if (old) old.no(Object.assign(Error('stolen'), { name: 'AbortError' })); start(); } else if (!line.holder) start(); else line.queue.push(me); }); } };
  const tab = hidden => { const on = {}, document = { hidden }, engine = { S: { ...disk } }; const make = new Function('KEY', 'navigator', 'document', 'engine', 'Ledger', 'addEventListener', 'readSaved', 'redraw', 'applyLook', 'flush', `let leader = true; ${part}; firstLead(); return { get leader() { return leader; } };`);
    const it = make('k', { locks }, document, engine, { load: x => ({ ...x }) }, (n, f) => (on[n] ||= []).push(f), () => ({ ...disk }), () => {}, () => {}, () => {}); return { get leader() { return it.leader; }, touch: n => (on[n] || []).forEach(f => f({})), engine }; };
  const front = tab(false); await rest(); assert.equal(front.leader, true);
  const behind = tab(true); await rest(); assert.equal(behind.leader, false, 'a background tab must not take over'); assert.equal(front.leader, true, 'the tab in use keeps the lead');
  Object.assign(disk, { rev: 5, more: true }); behind.touch('pointerdown'); assert.equal(behind.leader, true, 'touching a tab makes it lead at once'); assert.equal(behind.engine.S.more, true, 'with the newest state'); await rest(); assert.equal(front.leader, false);
  front.touch('keydown'); assert.equal(front.leader, true); await rest(); assert.equal(behind.leader, false);
  const newer = tab(false); await rest(); assert.equal(newer.leader, true, 'a tab opened in front leads'); assert.equal(front.leader, false);
});
