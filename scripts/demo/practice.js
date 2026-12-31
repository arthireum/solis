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
const known = (pool, run, none) => { const c = mock.byPool(pool); return c ? run(c) : none; };
window.SolisPractice = {
  identity: mock.identity,
  async request(path, opts) {
    await new Promise(r => setTimeout(r, 35));
    return simulation.fetch(new Request('https://practice.invalid' + path, opts), {});
  },
  mini(pool) {
    const end = Date.now();
    return known(pool, c => Array.from({length: 45}, (_, i) => mock.priceAt(c, end - (44 - i) * 76000)).filter(p => p > 0), []);
  },
  // The open coin reads the simulator directly, so its chart can follow every trade instead of waiting for the next request.
  quote: pool => known(pool, c => ({...Market.fromDex(mock.pair(c)), at: Date.now()}), null),
  creator: (pool, since) => known(pool, c => mock.creatorTrades(c, since), []),
  peak: pool => known(pool, c => mock.peak(c), null),
  trades: (pool, since) => known(pool, c => mock.since(c, since), []),
  candles: (pool, seconds, limit, before) => known(pool, c => mock.candles(c, seconds * 1000, limit, before ? before * 1000 : null).reverse(), []),
  solPrice: t => mock.solPrice(t)
};
