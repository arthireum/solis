/* Browser-only market. The mock transport is scoped to this closure, never installed
 * as the page's fetch. This instance has a separate API cache and a separate ledger. */
const t0 = Date.now();
let epoch = t0;
try {
  const saved = Number(localStorage.getItem('memelab-practice-epoch'));
  if (saved > 0 && saved <= t0) epoch = saved;
  else localStorage.setItem('memelab-practice-epoch', String(t0));
} catch {}
const mock = createMockMarket({epoch, pictures: false, pace: 12000});
const fetch = mock.fetch;
const ASSETS = {};
const simulation = (() => {
  //__local_api__
})();
const callouts = createCallouts(mock);
const known = (pool, run, none) => { const c = mock.byPool(pool); return c ? run(c) : none; };
// What the admin panel did to each coin, and how the market answered your trades. It is kept, so a chart you pumped still looks pumped
// after a reload and in your other tabs.
const RUNS = 'solis-practice-runs';
const readRuns = () => { try { const x = JSON.parse(localStorage.getItem(RUNS)); return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
mock.load(readRuns());
const keepRuns = () => { try { localStorage.setItem(RUNS, JSON.stringify(mock.save())); } catch {} };
window.addEventListener?.('storage', e => { if (e.key === RUNS || e.key === null) mock.load(readRuns()); });
window.SolisPractice = {
  identity: mock.identity,
  async request(path, opts) {
    await new Promise(r => setTimeout(r, 35));
    return simulation.fetch(new Request('https://practice.invalid' + path, opts), {});
  },
  mini(pool) {
    const step = 76000, end = Math.floor(Date.now() / step) * step; // fixed moments, so the little line moves along instead of wobbling
    return known(pool, c => Array.from({length: 45}, (_, i) => mock.priceAt(c, end - (44 - i) * step)).filter(p => p > 0), []);
  },
  // The open coin reads the simulator directly, so its chart can follow every trade instead of waiting for the next request.
  quote: pool => known(pool, c => ({...Market.fromDex(mock.pair(c)), at: Date.now()}), null),
  creator: (pool, since) => known(pool, c => mock.creatorTrades(c, since), []),
  // The admin panel: give a command, ask what it would take, how it is going, and what came of it.
  send(pool, order) {
    const done = mock.send(pool, order);
    if (done) keepRuns();
    return done;
  },
  plan: (pool, x) => mock.plan(pool, x),
  status: pool => mock.status(pool),
  story: (pool, from) => mock.story(pool, from),
  // The market's answer to a trade or a callout of yours, and what has come of it so far.
  react(pool, order) {
    const done = mock.react(pool, order);
    if (done) keepRuns();
    return done;
  },
  echo: (pool, at) => mock.echo(pool, at),
  // The people who call coins out.
  callers: callouts.people,
  calls: (limit, by) => callouts.latest(limit, by),
  callsOn: (pool, since) => callouts.on(pool, since),
  callsSince: (from, by) => callouts.since(from, by),
  callTable: () => callouts.top(),
  // The price right now, and the best one since a moment.
  price: pool => known(pool, c => mock.priceAt(c, Date.now()), null),
  best: (pool, from) => known(pool, c => mock.highest(c, from, Date.now()), null),
  peak: pool => known(pool, c => mock.peak(c), null),
  trades: (pool, since) => known(pool, c => mock.since(c, since), []),
  candles: (pool, seconds, limit, before) => known(pool, c => mock.candles(c, seconds * 1000, limit, before ? before * 1000 : null).reverse(), []),
  solPrice: t => mock.solPrice(t)
};
