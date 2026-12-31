/*
 * Paper ledger: orders, fills, exits, alerts and statistics.
 * Pure logic. No page, no network, no storage, so the tests run this file directly.
 *
 * Saved data keeps the first release's format (version 1). Everything added since is optional,
 * so an old backup loads here and a save from here still opens in the old build.
 */
const Ledger = (() => {
  const num = x => typeof x === 'number' && Number.isFinite(x);
  const FRESH_MS = 35000;   // an older quote never fills anything
  const CURVE_FEE = 1.25;   // percent pump.fun charges per trade while a coin is on its launch curve
  const KEEP_TRADES = 4000; // older fills are folded into S.carry so totals stay right
  const EPS = 1e-10;
  const KEEP_PUSH = 100;    // of your own fills remembered per pool, so the chart can redraw what they did
  const KEEP_CALLS = 60;    // of your own callouts
  const MINUTE = 60000;
  const MOST = 5;           // times a pool's own depth. Past this the constant-product answer is right but meaningless
  const uid = () => { try { return crypto.randomUUID(); } catch { return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); } };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // What an order is sent with, kept apart for buys and sells the way real terminals do. slip: how far the price may run away from
  // you while the order travels, in percent. prio and tip: SOL paid to get in quickly. The first one holds Axiom's own starting
  // values. slip and net on the preset itself are only there so an older build can still open the save.
  const speed = (buy, sell, prio, tip) => ({ slip: buy, net: +(prio + tip).toFixed(6), buy: { slip: buy, prio, tip }, sell: { slip: sell, prio, tip } });
  const speeds = () => [speed(20, 40, 0.001, 0.01), speed(20, 40, 0.0005, 0.001), speed(35, 50, 0.005, 0.02)];

  const defaultPrefs = () => ({
    v: 0, theme: 'ink', compact: false, colors: 'classic', unit: 'price', frame: '5m', win: '1h', railTab: 'trending', rail: true, dock: 260,
    chart: { type: 'candles', volume: true, ema1: false, ema2: false, vwap: false, log: false, currency: 'usd', lines: true, fills: true, whales: true, entry: true, exit: true, zone: true, dev: true, watched: true, calls: true, peak: true, timer: true },
    pay: 'usd', quickBuy: 100, quickSol: 1, buys: [50, 100, 250, 500], buysSol: [0.5, 1, 2, 5], sells: [25, 50, 75, 100],
    preset: 0, presets: [{ slip: 5, net: 0.0005 }, { slip: 12, net: 0.002 }, { slip: 25, net: 0.01 }],
    exits: { on: false, rules: [{ type: 'sl', at: 20, sell: 100 }, { type: 'tp', at: 50, sell: 50 }, { type: 'tp', at: 100, sell: 100 }] },
    realFill: true, delay: '0', reducedMotion: false, tapFX: true, lossLimit: 0, sound: true, volume: 0.5, haptics: true, notify: false, hotkeys: true, instant: false, instantAt: null, admin: { ms: 45000, then: 'hold', more: false }, adminAt: null, toldAdmin: false, crowd: true, callAlerts: true, moments: true,
    direct: true, stream: true, hideAmounts: false, seenIntro: false, ownImpact: true, seenImpact: false
  });
  const initial = (cash = 10000) => ({
    version: 1, cash, start: cash, positions: {}, trades: [], limits: [], watch: {}, fee: 0.3, slippage: 5, maxPosition: 25, note: '', ai: { prompt: '', grok: '', claude: '' },
    prefs: defaultPrefs(), alerts: [], hidden: {}, wallets: [], equity: [], flows: [], recent: [], log: [], calls: [], follows: [], carry: { pnl: 0, fees: 0, count: 0 }, push: {}, rev: 0
  });

  /* ---------- loading and checking saved data ---------- */
  const okRule = r => r && ['sl', 'tp', 'trail'].includes(r.type) && num(r.at) && r.at > 0 && (r.type === 'tp' || r.at < 100) && num(r.sell) && r.sell > 0 && r.sell <= 100;
  const okPosition = p => p && Market.isAddr(p.pool) && Market.isAddr(p.mint) && num(p.quantity) && p.quantity > 0 && num(p.cost) && p.cost >= 0 && num(p.entry) && p.entry > 0;
  const okOrder = o => o && Market.isAddr(o.pool) && ['buy', 'sell'].includes(o.side) && num(o.limit) && o.limit > 0 && num(o.amount) && o.amount >= 0;
  const okTrade = t => t && num(t.quantity) && num(t.fill) && num(t.fee) && ['buy', 'sell'].includes(t.side) && num(t.time);
  const okCall = c => c && Market.isAddr(c.pool) && Market.isAddr(c.mint) && num(c.at) && num(c.price) && c.price > 0;
  const object = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const list = x => Array.isArray(x) ? x : [];

  // A backup is just a file someone can edit, so coins from one are cleaned like any other outside data.
  const word = (x, n) => typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, n) : null;
  const cleanCoin = x => ({ ...x, symbol: word(x.symbol, 32) || '?', name: word(x.name, 80), icon: Market.safeImg(x.icon), ...(x.links ? { links: list(x.links).map(l => ({ type: word(l?.type, 12) || 'web', url: Market.safeUrl(l?.url) })).filter(l => l.url) } : {}) });
  const CHOICES = { delay: ['0','500','1500','3000'], theme: ['ink', 'oled', 'paper'], colors: ['classic', 'safe'], unit: ['cap', 'price'], frame: [...Object.keys(Market.FAST), ...Object.keys(Market.FRAMES)], win: Object.keys(Market.WINDOWS), railTab: ['trending', 'new', 'watch', 'held'], pay: ['usd', 'sol'] };

  function readPrefs(saved) {
    const base = defaultPrefs(), from = object(saved), out = { ...base };
    for (const k of Object.keys(base)) {
      const v = from[k]; if (v === undefined) continue;
      if (Array.isArray(base[k])) { if (Array.isArray(v) && v.length === base[k].length && v.every((x, i) => typeof x === typeof base[k][i])) out[k] = v; }
      else if (base[k] && typeof base[k] === 'object') out[k] = { ...base[k], ...object(v) };
      else if (base[k] === null || typeof v === typeof base[k]) out[k] = v;
    }
    for (const k of Object.keys(CHOICES)) if (!CHOICES[k].includes(out[k])) out[k] = base[k];
    out.exits.rules = list(out.exits.rules).filter(okRule).slice(0, 8);
    out.presets = out.presets.map((p, i) => {
      const pick = (v, lo, hi, or) => num(v) ? clamp(v, lo, hi) : or, slip = pick(p?.slip, 0.1, 100, base.presets[i].slip), net = pick(p?.net, 0, 1, base.presets[i].net), side = x => ({ slip: pick(x?.slip, 0.1, 100, slip), prio: pick(x?.prio, 0, 1, net), tip: pick(x?.tip, 0, 1, 0) });
      return { slip, net, buy: side(p?.buy), sell: side(p?.sell) };
    });
    for (const k of ['buys', 'buysSol']) out[k] = out[k].map((v, i) => v > 0 ? v : base[k][i]); out.sells = out.sells.map((v, i) => v > 0 && v <= 100 ? v : base.sells[i]);
    out.volume = clamp(out.volume, 0, 1);
    out.preset = clamp(Math.floor(out.preset) || 0, 0, 2);
    return out;
  }

  // Some versions start people off differently. Each step runs once per portfolio and only replaces settings that still have their
  // old starting value.
  function upgrade(S) {
    const p = S.prefs, slips = String(p.presets.map(x => x.slip));
    if (p.v < 4) { // market cap on screen, one-minute candles, and room for a buy that really moves a small coin
      p.unit = 'cap'; if (p.frame === '5m') p.frame = '1m'; if (S.maxPosition === 25) S.maxPosition = 100;
      if (String(p.buys) === '50,100,250,500') p.buys = [100, 500, 1000, 2500];
      if (slips === '5,12,25') S.slippage = 100;
    }
    if (p.v < 5) { // the fee and order settings a real app starts you with
      if (S.fee === 0.3) S.fee = 1; if (slips === '5,12,25' || slips === '100,50,15') { p.presets = speeds(); p.preset = 0; }
      if (p.chart.lines === false) { p.chart.lines = true; p.chart.entry = p.chart.exit = p.chart.zone = false; } p.v = 5; // one switch became several
    }
    return S;
  }

  function load(saved) {
    const s = initial(); if (!saved || saved.version !== 1 || !num(saved.cash)) return upgrade(s);
    const out = { ...s, ...saved, prefs: readPrefs(saved.prefs), ai: { ...s.ai, ...object(saved.ai) }, watch: object(saved.watch), hidden: object(saved.hidden), carry: { ...s.carry, ...object(saved.carry) } };
    // First visit after the upgrade: carry the old slippage setting into preset 1.
    if (!saved.prefs && num(saved.slippage)) { const q = out.prefs.presets[0]; q.slip = q.buy.slip = q.sell.slip = clamp(saved.slippage, 0.1, 50); }
    if (!num(out.start) || out.start <= 0) out.start = s.start;
    out.positions = Object.fromEntries(Object.values(object(saved.positions)).filter(okPosition).map(p => [p.pool, { ...cleanCoin(p), exits: exitsOf(p) }]));
    out.trades = list(saved.trades).filter(okTrade).map(t => ({ ...t, symbol: word(t.symbol, 32) || '?' })); out.limits = list(saved.limits).filter(okOrder).map(o => ({ ...o, symbol: word(o.symbol, 32) || '?' }));
    out.alerts = list(saved.alerts).filter(a => a && Market.isAddr(a.pool) && num(a.value) && a.value > 0);
    out.wallets = list(saved.wallets).filter(w => Market.isAddr(w?.address)); out.recent = list(saved.recent).filter(x => Market.isAddr(x?.pool) && Market.isAddr(x?.mint)).slice(0, 12).map(cleanCoin);
    out.equity = list(saved.equity).filter(e => Array.isArray(e) && num(e[0]) && num(e[1])); out.flows = list(saved.flows).filter(e => Array.isArray(e) && num(e[0]) && num(e[1])); out.log = list(saved.log).slice(0, 120);
    out.watch = Object.fromEntries(Object.values(out.watch).filter(x => Market.isAddr(x?.pool) && Market.isAddr(x?.mint)).map(x => [x.pool, cleanCoin(x)]));
    for (const k of ['fee', 'slippage', 'maxPosition']) if (!num(out[k])) out[k] = s[k];
    out.push = readPush(saved.push); out.calls = list(saved.calls).filter(okCall).slice(0, KEEP_CALLS).map(c => ({ ...cleanCoin(c), text: word(c.text, 90) || '', top: Math.max(c.price, num(c.top) ? c.top : 0), ...(c.dumped ? { dumped: true } : {}) })); out.follows = [...new Set(list(saved.follows).filter(n => Number.isInteger(n) && n >= 0 && n < 100))];
    return upgrade(out);
  }

  // [time, push before, push after, half-life, real price, one-sided depth, dollars traded]
  const okPush = e => Array.isArray(e) && e.length === 7 && e.every(num) && Math.abs(e[1]) < 5 && Math.abs(e[2]) < 5 && e[3] > 0 && e[4] > 0 && e[5] > 0 && e[6] >= 0;
  const readPush = saved => Object.fromEntries(Object.entries(object(saved)).filter(([pool]) => Market.isAddr(pool)).map(([pool, l]) => [pool, list(l).filter(okPush).slice(-KEEP_PUSH)]).filter(([, l]) => l.length));

  // Used before restoring a file: refuses anything that would quietly corrupt the portfolio.
  function check(x) {
    if (!x || x.version !== 1 || !num(x.cash) || x.cash < 0 || !num(x.start) || x.start <= 0 || !Array.isArray(x.trades) || !Array.isArray(x.limits) || !x.positions || typeof x.positions !== 'object' || !x.watch || typeof x.watch !== 'object') throw Error('This is not a Solis backup.');
    if (!Object.values(x.positions).every(okPosition) || !x.limits.every(okOrder) || !x.trades.every(okTrade)) throw Error('This backup has a damaged position, order or fill.');
    return x;
  }

  // Saves from the first release only had one stop and one target.
  function exitsOf(p) {
    if (Array.isArray(p.exits)) return p.exits.filter(okRule);
    const out = [];
    if (num(p.sl) && p.sl > 0 && p.sl < 100) out.push({ id: uid(), type: 'sl', at: p.sl, sell: 100 });
    if (num(p.tp) && p.tp > 0) out.push({ id: uid(), type: 'tp', at: p.tp, sell: 100 });
    return out;
  }
  function mirrorOldFields(p) {
    const live = p.exits.filter(r => !r.done), sl = live.filter(r => r.type === 'sl').map(r => r.at), tp = live.filter(r => r.type === 'tp').map(r => r.at);
    p.sl = sl.length ? Math.max(...sl) : null; p.tp = tp.length ? Math.max(...tp) : null;
  }

  /* ---------- the engine ---------- */
  // sendFee(side): what your priority fee and bribe cost right now. Orders that fill by themselves pay it too.
  function create({ quote, now = Date.now, emit = () => {}, sendFee = () => 0 }) {
    const L = { S: initial() };

    const fresh = pool => { const x = quote(pool); return !!x && num(x.at) && x.at <= now() + 1000 && now() - x.at <= FRESH_MS && num(x.price) && x.price > 0 && !!Market.depth(x); };
    const feePct = x => Math.max(L.S.fee, x.stage === 'curve' && /^pump-?fun$/.test(x.dex || '') ? CURVE_FEE : 0);

    /* ---------- your own price impact ----------
     * A real order moves the pool it trades in. While prefs.ownImpact is on, S.push remembers how far your fills
     * have moved each pool away from the real market, as a natural log: 0.19 means 21% above it.
     * Each fill walks the constant-product curve from wherever the last one left it, so twenty small buys cost the
     * same as one big one, and buying then selling straight back costs only fees. Real trading then absorbs it.
     * Quotes, sorting, evidence and alerts always keep the real price. What is printed goes through paper(), so every
     * screen shows the same number for the same coin. */
    const moving = () => L.S.prefs.ownImpact !== false;
    const pushes = pool => moving() && L.S.push?.[pool] || [];
    function pushAt(pool, t = now()) {
      const l = pushes(pool); let i = l.length - 1; while (i >= 0 && l[i][0] > t) i--; if (i < 0) return 0;
      const left = l[i][2] * 2 ** ((l[i][0] - t) / l[i][3]); return Math.abs(left) < 5e-5 ? 0 : left;
    }
    // A quote as your own trades have left it: price and one-sided depth both shift along x*y=k.
    function paper(x) {
      const s = x && num(x.price) ? pushAt(x.pool) : 0; if (!s) return x; const up = Math.exp(s), side = Math.exp(s / 2), by = (v, f) => num(v) ? v * f : v;
      return { ...x, price: x.price * up, cap: by(x.cap, up), priceNative: by(x.priceNative, up), liq: by(x.liq, side), curve: x.curve ? { ...x.curve, vTok: x.curve.vTok / side } : x.curve, push: s };
    }
    // An assumption, not a measurement: half of a push is gone once the market has traded what the pool holds on one side.
    function halfLife(x, depth) {
      const tf = x.tf || {}, each = [['m5', 5], ['h1', 60], ['h6', 360], ['h24', 1440]].map(([k, m]) => num(tf[k]?.vol) && tf[k].vol > 0 ? tf[k].vol / m : 0).find(Boolean);
      return each ? clamp(depth / each, 1 / 3, 30) * MINUTE : 30 * MINUTE;
    }
    function remember(pool, e) {
      const all = L.S.push || (L.S.push = {}); all[pool] = [...(all[pool] || []), e].slice(-KEEP_PUSH);
      const pools = Object.keys(all); if (pools.length > 80) delete all[pools.reduce((a, b) => all[a].at(-1)[0] <= all[b].at(-1)[0] ? a : b)];
    }

    // What a position counts for: its coins at the price on screen, the way every real terminal counts it. So a price above your
    // average entry always shows a profit. Once a pool's liquidity is gone the last price means nothing: nobody is left to buy.
    const worth = p => p.dead ? 0 : p.quantity * (num(p.mark) && p.mark > 0 ? p.mark : p.entry) * Math.exp(pushAt(p.pool));
    // The same with your own spike left out: the coins that caused it are worth what selling them back would pay. The equity line
    // and your risk limits use this, so pushing up a thin coin yourself never counts as a gain there.
    function settled(p) {
      if (p.dead) return 0; const at = num(p.mark) && p.mark > 0 ? p.mark : p.entry, value = p.quantity * at, s = pushAt(p.pool); if (!s) return value; if (s < 0) return value * Math.exp(s);
      const e = pushes(p.pool).at(-1), depth = e[5] * Math.sqrt(at / e[4]), mine = depth * (1 - Math.exp(-s / 2));
      return value >= mine ? value - mine + depth * (Math.exp(s / 2) - 1) : value * Math.exp(s / 2) / (Math.exp(-s / 2) + value / depth);
    }
    function metrics() {
      const S = L.S; let value = 0, sober = 0, cost = 0, stale = 0, count = 0;
      for (const p of Object.values(S.positions)) { value += worth(p); sober += settled(p); cost += p.cost; count++; if (!p.markAt || now() - p.markAt > FRESH_MS) stale++; }
      const realized = S.trades.reduce((a, t) => a + (t.pnl || 0), 0) + S.carry.pnl, equity = S.cash + value;
      return { value, cost, unreal: value - cost, realized, equity, settled: S.cash + sober, pnl: equity - S.start, stale, count };
    }

    const midnight = (t = now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    // Today's result, measured from the last value before midnight. Added cash is not a gain.
    function today(equity = metrics().equity) {
      const S = L.S, from = midnight(), older = (S.trades.at(-1)?.time ?? from) < from, ref = S.equity.filter(e => e[0] < from).at(-1) || (older ? S.equity[0] : null);
      const base = ref ? ref[1] + S.flows.filter(f => f[0] > ref[0]).reduce((a, f) => a + f[1], 0) : S.start, pnl = equity - base;
      return { pnl, pct: base > 0 ? pnl / base * 100 : 0 };
    }

    // The newest round trip in a coin. The chart and the panels ask many times a second, so it is worked out once per fill.
    const seen = { list: null, n: 0, id: null, by: new Map() };
    function trip(mint) {
      const list = L.S.trades, id = list[0]?.id; if (seen.list !== list || seen.n !== list.length || seen.id !== id) { Object.assign(seen, { list, n: list.length, id }); seen.by.clear(); }
      if (!seen.by.has(mint)) seen.by.set(mint, lastTrip(list, mint)); return seen.by.get(mint);
    }
    // Your money in one coin the way terminals sum it up: what went in, what came out, what you still hold and the result. While you
    // hold it this is the open position, afterwards the last trade you finished. up: the part still held. made: the part already sold.
    function ride(pool, mint) {
      const p = L.S.positions[pool], t = trip(p?.mint || mint); if (!p && (!t || t.open)) return null;
      if (!p) return { open: false, bought: t.spent, sold: t.back, value: 0, pnl: t.pnl, pct: t.roi, entry: t.entry, exit: t.exit, up: 0, upPct: null, made: t.pnl, madePct: t.roi, buys: t.buys, sells: t.sells, from: t.opened, to: t.closed, left: 0, trip: t };
      const value = worth(p), bought = p.bought || p.cost, sold = p.sold || 0, made = p.realized || 0, basis = bought - p.cost, mine = t?.open ? t : null;
      return { open: true, p, bought, sold, value, pnl: made + value - p.cost, pct: (made + value - p.cost) / bought * 100, entry: p.entry, exit: sold > 0 ? mine?.exit || null : null, up: value - p.cost, upPct: (value / p.cost - 1) * 100, made, madePct: basis > bought * 1e-9 ? made / basis * 100 : null,
        buys: mine?.buys || 0, sells: mine?.sells || 0, from: mine?.opened || p.openedAt || 0, to: null, left: mine?.inQty ? p.quantity / mine.inQty : null, trip: mine };
    }

    const stopped = () => { const limit = L.S.prefs.lossLimit; return limit > 0 && today(metrics().settled).pct <= -limit; }; // the daily loss limit has been reached

    // What a launch curve still has for sale, as a multiple of its depth. A pool has no such end.
    const left = x => x.curve?.vTok > 0 && num(x.curve.progress) ? Math.max(0, x.curve.vTok / (Market.PUMP.tokens - Market.PUMP.forSale) - 1) : Infinity;
    // A quote-sized ceiling, rounded down by the ticket in the selected currency.
    function maxBuy(pool, { slip = L.S.slippage, network = 0 } = {}) {
      if (!fresh(pool) || stopped()) return 0;
      const q = quote(pool), x = paper(q), depth = Market.depth(x).usd;
      const cash = (L.S.cash - network) / (1 + feePct(x) / 100);
      const room = metrics().settled * L.S.maxPosition / 100 - (L.S.positions[pool]?.quantity || 0) * q.price;
      return Math.max(0, Math.min(cash, room, slip >= 100 ? depth * MOST : depth * slip / 100, left(x) * depth * .999));
    }
    // Exit on a future constant-product pool after the local push has decayed.
    // Price moves along x*y=k, so USD reserves scale with sqrt(price ratio).
    function stress(pool, order, change, slip) {
      const q = quote(pool), d = Market.depth(q), ratio = 1 + change / 100;
      if (!d || !fresh(pool) || !(ratio > 0) || !order?.quantity) return null;
      const value = q.price * ratio * order.quantity, impact = value / (d.usd * Math.sqrt(ratio));
      const sale = value * (moving() ? 1 / (1 + impact) : 1 - impact);
      const proceeds = Math.max(0, sale * (1 - feePct(q) / 100) - order.network);
      return { impact: impact * 100, blocked: slip < 100 && impact * 100 > slip, pnl: proceeds - order.total };
    }

    function calc(pool, side, amount, o = {}) {
      const S = L.S, market = quote(pool);
      if (!fresh(pool)) throw Error('Fresh price and known depth required.'); const x = paper(market), walk = moving();
      if (!num(amount) || amount <= 0) throw Error('Enter an amount above zero.');
      const deep = Market.depth(x), p = S.positions[pool], value = side === 'buy' ? amount : amount * x.price, impact = value / deep.usd * 100, cap = o.slip ?? S.slippage;
      if (side === 'sell' && (!p || amount > p.quantity * (1 + EPS) + 1e-9)) throw Error('Not enough tokens in this position.');
      if (!num(impact) || (impact > cap && cap < 100)) throw Error('Price impact ' + impact.toFixed(impact < 10 ? 2 : 0) + '% is over your ' + cap + '% limit.');
      if (impact >= (walk ? MOST * 100 : 100)) throw Error('Not enough liquidity for this size.');
      if (side === 'buy' && impact / 100 > left(x)) throw Error('That is more than this launch curve has left to sell.');
      // The constant-product average price. With own impact off, sells are slightly worse than that on purpose, because nothing else charges for the size.
      const i = impact / 100, fp = side === 'buy' ? x.price * (1 + i) : walk ? x.price / (1 + i) : x.price * (1 - i), after = !walk ? 0 : (x.push || 0) + (side === 'buy' ? 2 : -2) * Math.log1p(i), quantity = side === 'buy' ? amount / fp : Math.min(amount, p.quantity), gross = side === 'buy' ? amount : quantity * fp;
      const pct = feePct(x), fee = gross * pct / 100, network = side === 'buy' ? o.network || 0 : Math.min(o.network || 0, Math.max(0, gross - fee));
      if (side === 'buy') {
        if (gross + fee + network > S.cash + 1e-6) throw Error('Not enough paper cash.');
        if ((p?.quantity || 0) * market.price + amount > metrics().settled * S.maxPosition / 100 + 0.001) throw Error('Over your max position size (' + S.maxPosition + '% of equity).');
        if (stopped()) throw Error('Daily loss limit reached. Buying opens again tomorrow.');
      }
      return { fp, quantity, gross, fee, feePct: pct, network, impact, total: side === 'buy' ? gross + fee + network : gross - fee - network, model: deep.model, price: x.price, cap: num(x.cap) ? x.cap / x.price * fp : null, before: x.push || 0, after, moved: walk ? Math.expm1(after - (x.push || 0)) * 100 : 0 };
    }

    // Selling your initials: the smallest share of the position whose sale pays back what you still have in it, with every cost and
    // your own impact counted. What is left then rides for free. Nothing to offer until the position could cover it.
    function initials(pool, o = {}) {
      const p = L.S.positions[pool]; if (!p || p.dead || !fresh(pool)) return null; const owed = (p.bought || p.cost) - (p.sold || 0); if (!(owed > 0)) return null;
      const back = part => { try { return calc(pool, 'sell', p.quantity * part, { ...o, slip: 100 }).total; } catch { return 0; } }; if (back(1) < owed * 1.02) return null;
      let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (back(m) >= owed) hi = m; else lo = m; } return hi * 100;
    }

    function execute(pool, side, amount, o = {}) {
      const S = L.S, x = quote(pool), a = calc(pool, side, amount, o), t = now();
      let pnl = null, closed = false, held = 0, basis = null;
      if (side === 'buy') {
        const p = S.positions[pool] || { pool, mint: x.mint, symbol: x.symbol, quantity: 0, cost: 0, openedAt: t, bought: 0, sold: 0, realized: 0, exits: [] };
        S.cash -= a.total; p.quantity += a.quantity; p.cost += a.total; p.entry = p.cost / p.quantity; p.bought = (p.bought ?? p.cost - a.total) + a.total;
        const rules = o.exits?.length ? o.exits : [num(o.sl) && { type: 'sl', at: o.sl, sell: 100 }, num(o.tp) && { type: 'tp', at: o.tp, sell: 100 }].filter(Boolean);
        if (rules.length) p.exits = rules.filter(okRule).map(r => ({ id: uid(), type: r.type, at: r.at, sell: r.sell, ...(r.type === 'trail' ? { high: x.price } : {}) }));
        p.exits = p.exits || exitsOf(p); mirrorOldFields(p);
        Object.assign(p, { mark: x.price, markAt: x.at, name: x.name || p.name || null, icon: x.icon || p.icon || null, supply: num(x.cap) ? x.cap / x.price : p.supply || null, dex: x.dex || p.dex || null });
        S.positions[pool] = p; held = p.quantity;
      } else {
        const p = S.positions[pool], part = a.quantity / p.quantity; basis = p.cost * part; pnl = a.total - basis;
        S.cash += a.total; p.quantity -= a.quantity; p.cost -= basis; p.sold = (p.sold || 0) + a.total; p.realized = (p.realized || 0) + pnl;
        closed = p.quantity < EPS || part > 1 - 1e-9; held = closed ? 0 : p.quantity;
        if (closed) { delete S.positions[pool]; for (const w of S.limits) if (w.pool === pool && w.side === 'sell' && w.status === 'Working') { w.status = 'Canceled'; w.lastError = 'Position closed'; } }
        else p.entry = p.cost / p.quantity;
      }
      if (moving() && (a.before || Math.abs(a.after) >= 5e-5)) { const depth = Market.depth(x).usd; remember(pool, [t, a.before, a.after, halfLife(x, depth), x.price, depth, a.gross]); }
      const trade = { id: uid(), time: t, pool, mint: x.mint, symbol: x.symbol, side, quantity: a.quantity, fill: a.fp, quote: x.price, fee: a.fee, network: a.network, impact: a.impact, pnl, basis, cap: a.cap, reason: o.reason || 'Market', ...(Math.abs(a.moved) >= .05 ? { moved: +a.moved.toFixed(2) } : {}) };
      S.trades.unshift(trade);
      while (S.trades.length > KEEP_TRADES) { const old = S.trades.pop(); S.carry.pnl += old.pnl || 0; S.carry.fees += old.fee + (old.network || 0); S.carry.count++; }
      emit('fill', { trade, calc: a, closed, held });
      return { ...a, pnl, basis, closed, held, trade };
    }

    // Calling a coin out to the people who follow you. You have to hold it, and once an hour per coin is enough.
    function callOut(pool, text = '') {
      const S = L.S, x = quote(pool), p = S.positions[pool], t = now(); if (!p || p.dead) throw Error('Buy some first. You can only call out a coin you hold.'); if (!fresh(pool)) throw Error('Waiting for a fresh price.');
      const had = S.calls.find(c => c.mint === x.mint && t - c.at < 60 * MINUTE); if (had) throw Error('You called this one ' + Math.max(1, Math.round((t - had.at) / MINUTE)) + ' min ago. Once an hour is enough.');
      const at = paper(x), call = { id: uid(), at: t, pool, mint: x.mint, symbol: x.symbol, name: x.name || null, icon: x.icon || null, price: at.price, cap: num(at.cap) ? at.cap : null, text: String(text).slice(0, 90), top: at.price, topAt: t }; S.calls.unshift(call); S.calls.length = Math.min(S.calls.length, KEEP_CALLS); return call;
    }

    // Selling most of a bag right after telling everybody to buy it. Your followers see that, unless it had doubled by then.
    function dumped(trade, had) { const c = L.S.calls.find(c => c.mint === trade.mint && trade.time >= c.at && trade.time - c.at < 10 * MINUTE); if (!c || c.dumped || trade.side !== 'sell' || !(trade.quantity >= had * .5) || c.top >= 2 * c.price) return null; c.dumped = true; return c; }

    // Books a coin with no liquidity left as a total loss.
    function writeOff(pool) {
      const S = L.S, p = S.positions[pool]; if (!p?.dead) throw Error('This coin still has a market, so sell it instead.');
      const trade = { id: uid(), time: now(), pool, mint: p.mint, symbol: p.symbol, side: 'sell', quantity: p.quantity, fill: 0, quote: 0, fee: 0, network: 0, impact: 100, pnl: -p.cost, basis: p.cost, cap: 0, reason: 'Written off' };
      S.trades.unshift(trade); delete S.positions[pool]; for (const w of S.limits) if (w.pool === pool && w.status === 'Working') { w.status = 'Canceled'; w.lastError = 'Position closed'; }
      emit('fill', { trade, closed: true, held: 0 }); return trade;
    }

    /* ---------- working orders ---------- */
    const direction = o => o.when || (o.side === 'buy' ? 'lte' : 'gte');
    // A target under the market waits for a fall, a target above it waits for a rise.
    function place(o) {
      const x = paper(quote(o.pool)); if (!num(o.limit) || o.limit <= 0) throw Error('Enter a target price.');
      if (o.side === 'buy') { if (!num(o.amount) || o.amount <= 0) throw Error('Enter an amount above zero.'); if (o.amount * (1 + (x ? feePct(x) : L.S.fee) / 100) + (o.network || 0) > L.S.cash + 1e-6) throw Error('Not enough paper cash.'); }
      else if (!L.S.positions[o.pool]) throw Error('Not enough tokens in this position.');
      const when = o.when || (x && num(x.price) ? (o.limit <= x.price ? 'lte' : 'gte') : direction(o));
      const order = { id: uid(), pool: o.pool, mint: o.mint, symbol: o.symbol, side: o.side, amount: o.amount || 0, pct: o.pct || null, limit: o.limit, when, sl: o.sl ?? null, tp: o.tp ?? null, exits: (o.exits || []).filter(okRule), slip: o.slip ?? null, network: o.network || 0, expires: o.expires || null, time: now(), status: 'Working' };
      L.S.limits.unshift(order); return order;
    }
    const cancel = id => { const o = L.S.limits.find(x => x.id === id); if (o && o.status === 'Working') { o.status = 'Canceled'; return o; } return null; };

    // Runs on every fresh quote: working orders first, then exits, then alerts.
    function tick(pool) {
      const S = L.S, t = now(); let changed = false;
      for (const o of S.limits) if (o.status === 'Working' && o.expires && t > o.expires) { o.status = 'Expired'; changed = true; emit('expired', { order: o }); }
      if (!fresh(pool)) return changed;
      // Your own push can never set off your own orders: a fall has to show in both the real and the paper price, and so does a rise.
      const x = quote(pool); let hi, lo; const look = () => { const mine = paper(x).price; hi = Math.max(x.price, mine); lo = Math.min(x.price, mine); }; look();
      for (const o of [...S.limits]) {
        if (o.pool !== pool || o.status !== 'Working') continue;
        const when = direction(o); if (when === 'lte' ? hi > o.limit : lo < o.limit) continue;
        // The target is a trigger. Once the market gets there the order takes the market price, own impact included, as it does on Solana terminals.
        const amount = o.side === 'sell' && o.pct ? (S.positions[pool]?.quantity || 0) * o.pct / 100 : o.amount;
        try { const a = execute(pool, o.side, amount, { sl: o.sl, tp: o.tp, exits: o.exits, slip: 100, network: o.network, reason: (o.side === 'buy') === (when === 'lte') ? 'Limit' : o.side === 'buy' ? 'Breakout' : 'Stop order' }); look(); o.status = 'Filled'; o.filledAt = t; delete o.lastError; changed = true; emit('order', { order: o, fill: a }); }
        catch (e) { o.lastError = e.message; }
      }
      const p = S.positions[pool];
      if (p) {
        p.exits = p.exits || exitsOf(p);
        for (const r of p.exits) {
          if (r.done) continue;
          if (r.type === 'trail') r.high = Math.max(r.high || x.price, x.price);
          const hit = r.type === 'sl' ? (hi / p.entry - 1) * 100 <= -r.at : r.type === 'tp' ? (lo / p.entry - 1) * 100 >= r.at : hi <= r.high * (1 - r.at / 100);
          if (!hit || !S.positions[pool]) continue;
          const why = r.type === 'sl' ? 'Stop loss' : r.type === 'tp' ? 'Take profit' : 'Trailing stop';
          try { const a = execute(pool, 'sell', p.quantity * r.sell / 100, { reason: why, slip: 100, network: sendFee('sell') }); look(); r.done = t; delete p.triggerError; mirrorOldFields(p); changed = true; emit('exit', { rule: r, why, fill: a, symbol: p.symbol, pool }); }
          catch (e) { p.triggerError = e.message; }
        }
      }
      for (const a of S.alerts) {
        if (a.pool !== pool || a.hit) continue; const v = a.metric === 'cap' ? x.cap : x.price;
        if (!num(v) || (a.when === 'lte' ? v > a.value : v < a.value)) continue;
        a.hit = t; changed = true; emit('alert', { alert: a, value: v });
      }
      return changed;
    }

    // Records the latest price on anything held or watched.
    function mark(x) {
      const p = L.S.positions[x.pool];
      if (p && num(x.price) && x.price > 0) { p.mark = x.price; p.markAt = x.at; p.dead = x.stage === 'pool' && num(x.liq) && x.liq < 1; if (num(x.cap)) p.supply = x.cap / x.price; if (x.icon) p.icon = x.icon; if (x.name) p.name = x.name; p.dex = x.dex || p.dex; }
      const w = L.S.watch[x.pool]; if (w) L.S.watch[x.pool] = Market.fill({ ...x }, w);
      if (num(x.price)) for (const c of L.S.calls) if (c.pool === x.pool && x.price > c.top) { c.top = x.price; c.topAt = x.at || now(); }
    }

    // When a coin graduates its launch curve closes. Same coin, new pool: bring everything along.
    function movePool(from, x) {
      const S = L.S, p = S.positions[from]; let moved = false; if (from === x.pool) return false;
      if (p) {
        const into = S.positions[x.pool]; delete S.positions[from]; moved = true;
        if (into) { into.quantity += p.quantity; into.cost += p.cost; into.entry = into.cost / into.quantity; into.bought = (into.bought || 0) + (p.bought || p.cost); into.sold = (into.sold || 0) + (p.sold || 0); into.realized = (into.realized || 0) + (p.realized || 0); }
        else S.positions[x.pool] = { ...p, pool: x.pool, movedFrom: from };
      }
      for (const o of S.limits) if (o.pool === from && o.status === 'Working') { o.pool = x.pool; moved = true; }
      for (const a of S.alerts) if (a.pool === from && !a.hit) { a.pool = x.pool; moved = true; }
      if (S.watch[from]) { delete S.watch[from]; S.watch[x.pool] = x; moved = true; }
      for (const c of S.calls) if (c.pool === from) { c.pool = x.pool; moved = true; }
      return moved;
    }

    function addCash(amount) { if (!num(amount) || amount <= 0 || L.S.cash + amount > 1e9) throw Error('Enter an amount up to $1B.'); L.S.cash += amount; L.S.start += amount; L.S.flows.push([now(), amount]); }
    function setExits(pool, rules) { const p = L.S.positions[pool], x = quote(pool); if (!p) return; const done = (p.exits || []).filter(r => r.done); p.exits = [...done, ...rules.filter(okRule).map(r => ({ id: r.id || uid(), type: r.type, at: r.at, sell: r.sell, ...(r.type === 'trail' ? { high: r.high || x?.price || p.mark || p.entry } : {}) }))]; delete p.triggerError; mirrorOldFields(p); }

    // One point a minute at most, thinned as it ages. Skipped while any holding has no fresh price.
    function snapshot(force) {
      const S = L.S, m = metrics(), t = now(), last = S.equity.at(-1); if (m.stale && !force) return false;
      if (last && t - last[0] < 60000 && !force) return false;
      if (last && Math.abs(last[1] - m.settled) < 0.005 && t - last[0] < 3600000) return false;
      S.equity.push([t, +m.settled.toFixed(2)]);
      if (S.equity.length > 1200) { const out = []; for (const e of S.equity) { const age = t - e[0], gap = age > 7 * 864e5 ? 3600000 : age > 864e5 ? 600000 : 60000; if (!out.length || e[0] - out.at(-1)[0] >= gap || age < 60000) out.push(e); } S.equity = out.slice(-1200); }
      return true;
    }

    return Object.assign(L, { fresh, maxBuy, stress, feePct, paper, pushAt, pushes, worth, settled, trip, ride, initials, writeOff, metrics, today, calc, execute, callOut, dumped, place, cancel, direction, tick, mark, movePool, addCash, setExits, snapshot, midnight });
  }

  /* ---------- statistics ---------- */
  // Groups fills into round trips: from the first buy until nothing is left. entry and exit are the average price paid and the
  // average price received per coin, costs included, so exit against entry is exactly the result.
  function trips(trades) {
    const open = new Map(), closed = [];
    for (let i = trades.length - 1; i >= 0; i--) {
      const t = trades[i]; let c = open.get(t.mint);
      if (t.side === 'buy') {
        if (!c) open.set(t.mint, c = { mint: t.mint, pool: t.pool, symbol: t.symbol, opened: t.time, spent: 0, back: 0, pnl: 0, fees: 0, qty: 0, peak: 0, buys: 0, sells: 0, capIn: 0, inQty: 0, outQty: 0, entry: null, exit: null, ids: [] });
        c.spent += t.quantity * t.fill + t.fee + (t.network || 0); c.qty += t.quantity; c.inQty += t.quantity; c.entry = c.spent / c.inQty; c.peak = Math.max(c.peak, c.qty); c.buys++; c.capIn += (t.cap || 0) * t.quantity;
      } else {
        if (!c) continue;
        c.back += t.quantity * t.fill - t.fee - (t.network || 0); c.pnl += t.pnl || 0; c.qty -= t.quantity; c.sells++; c.outQty += t.quantity; c.exit = c.back / c.outQty; c.firstOut = c.firstOut || t.time; c.capOut = t.cap || null; c.reason = t.reason;
      }
      c.fees += t.fee + (t.network || 0); c.ids.push(t.id); c.last = t.time; c.pool = t.pool; c.note = t.note || c.note; c.tags = [...new Set([...(c.tags || []), ...(t.tags || [])])];
      if (c.qty <= c.peak * 1e-7) { closed.push({ ...c, closed: t.time, roi: c.spent > 0 ? c.pnl / c.spent * 100 : 0, held: t.time - c.opened }); open.delete(t.mint); }
    }
    return { closed: closed.reverse(), open: [...open.values()] };
  }
  // The newest round trip in one coin, still open or already finished.
  function lastTrip(trades, mint) { const { open, closed } = trips(trades.filter(t => t.mint === mint)); return open[0] ? { ...open[0], open: true } : closed[0] || null; }
  function stats(closed) {
    const wins = closed.filter(c => c.pnl > 0), losses = closed.filter(c => c.pnl <= 0), sum = l => l.reduce((a, c) => a + c.pnl, 0), won = sum(wins), lost = Math.abs(sum(losses));
    return {
      count: closed.length, wins: wins.length, losses: losses.length, winRate: closed.length ? wins.length / closed.length * 100 : null, avgWin: wins.length ? won / wins.length : null, avgLoss: losses.length ? -lost / losses.length : null,
      factor: lost > 0 ? won / lost : null, best: closed.reduce((a, c) => !a || c.roi > a.roi ? c : a, null), worst: closed.reduce((a, c) => !a || c.roi < a.roi ? c : a, null),
      held: closed.length ? closed.reduce((a, c) => a + c.held, 0) / closed.length : null,
      buckets: [['Over 500%', c => c.roi > 500], ['200% to 500%', c => c.roi > 200 && c.roi <= 500], ['0% to 200%', c => c.roi > 0 && c.roi <= 200], ['0% to −50%', c => c.roi <= 0 && c.roi >= -50], ['Under −50%', c => c.roi < -50]].map(([label, f]) => ({ label, count: closed.filter(f).length }))
    };
  }
  // How many people follow your callouts. A good call brings some in, a bad one costs some. What counts is the best price after the call.
  function followers(calls, now = Date.now()) {
    let n = 0; for (const c of [...calls].reverse()) { const x = c.top / c.price; if (c.dumped) { n = Math.floor(n * .7); continue; } n = Math.max(0, n + (x >= 10 ? 900 : x >= 5 ? 420 : x >= 3 ? 200 : x >= 2 ? 110 : x >= 1.5 ? 45 : x >= 1.2 ? 15 : now - c.at > 15 * MINUTE ? -30 : 0)); } return n;
  }
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function byDay(trades) { const out = {}; for (const t of trades) if (t.side === 'sell') { const k = dayKey(t.time), d = out[k] || (out[k] = { pnl: 0, sells: 0 }); d.pnl += t.pnl || 0; d.sells++; } return out; }

  function csv(trades) {
    const cols = ['time', 'symbol', 'pool', 'mint', 'side', 'quantity', 'fill', 'cap', 'fee', 'network', 'impact', 'pnl', 'reason', 'tags', 'note'];
    // A leading = + - @ would run as a formula in a spreadsheet, and token names are written by strangers.
    const cell = x => { let v = String(x ?? ''); if (/^[=+@\-\t\r]/.test(v) && !Number.isFinite(Number(v))) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    return cols.join(',') + '\n' + trades.map(t => cols.map(c => cell(c === 'time' ? new Date(t.time).toISOString() : c === 'tags' ? (t.tags || []).join(' ') : t[c])).join(',')).join('\n');
  }

  return { create, initial, defaultPrefs, speeds, load, check, exitsOf, trips, lastTrip, stats, followers, byDay, dayKey, csv, okRule, num, clamp, uid, FRESH_MS, CURVE_FEE };
})();
