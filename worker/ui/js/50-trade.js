/* The coin page: header, order ticket, position, evidence, activity tables, instant panel. */

const WIN = [['m5', '5m'], ['h1', '1h'], ['h6', '6h'], ['h24', '24h']];
const tapes = new Map(), siblings = new Map(), copies = new Map();
const T = { side: 'buy', type: 'market', amount: '', pct: '100', target: '', field: 'amount', life: 0 }; // what is typed into the ticket
const ui = { flow: 'h1', dock: 'trades', tape: 'all', open: null, more: false };
const sending = new Set();

/* ---------- money in and out ---------- */
const payInSol = () => prefs().pay === 'sol';
const solReady = () => sol.price > 0 && Date.now() - sol.at < 90000;
const toUsd = v => payInSol() ? v * sol.price : v;
const amounts = () => payInSol() ? prefs().buysSol : prefs().buys;
const quickAmount = () => payInSol() ? prefs().quickSol : prefs().quickBuy;
const payText = v => payInSol() ? +(+v).toFixed(3) + ' SOL' : '$' + (v >= 1000 ? short(v).replace(/\.?0+(?=[KMB])/, '') : +(+v).toFixed(2));
const slipText = v => v >= 100 ? 'No limit' : v + '%';
const preset = () => prefs().presets[prefs().preset];
const networkCost = () => preset().net * (solReady() ? sol.price : 0);
// Accepts 250k, 1.2m, $3,400
function readNumber(s) { const m = String(s ?? '').replace(/[$,\s]/g, '').match(/^(\d*\.?\d+)([kmb])?$/i); return m ? Number(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1) : NaN; }
const supplyOf = x => x?.cap && x?.price ? x.cap / x.price : x?.supply || null;
const byCap = x => prefs().unit === 'cap' && !!supplyOf(x);
// The coin on screen the way your own trades have left it. Real quotes stay in Q.
const onScreen = () => engine.paper(current());
const fromYou = (x, words = 'from you') => Math.abs(x?.push || 0) >= .0025 ? html`<span class="you" title="Your own trades moved the price. Only you see it, and it fades as real trades come in.">${pct(Math.expm1(x.push) * 100)} ${words}</span>` : '';
const headline = x => byCap(x) || (prefs().unit === 'cap' && x?.cap) ? money(x.cap) : price(x?.price);

const looser = () => prefs().presets.reduce((best, p, i, all) => p.slip > preset().slip && (best < 0 || p.slip > all[best].slip) ? i : best, -1); // the preset that lets the largest order through
function orderPlan() {
  const x = current(), S = engine.S; if (!x) return { error: 'Pick a coin to trade.' }; const pos = S.positions[x.pool], buy = T.side === 'buy', opts = { slip: preset().slip, network: networkCost() };
  if (buy && payInSol() && !solReady()) return {x,pos,buy,error:'Waiting for a fresh SOL quote.'};
  const typed = readNumber(buy ? T.amount : T.pct), plan = { x, pos, buy, usd: buy ? toUsd(typed) : null, pct: buy ? null : typed };
  if (!buy && !pos) return { ...plan, error: 'You do not hold ' + (x.symbol || 'this coin') + ' yet.' };
  if (!(typed > 0)) return { ...plan, blank: true, error: buy ? 'Enter an amount.' : 'Choose how much to sell.' }; if (!buy && typed > 100) return { ...plan, error: 'You can sell up to 100%.' };
  if (T.type === 'limit') {
    const v = readNumber(T.target); if (!(v > 0)) return { ...plan, blank: true, error: 'Enter a target ' + (byCap(x) ? 'market cap.' : 'price.') }; plan.limit = byCap(x) ? v / supplyOf(x) : v; const seen = onScreen()?.price; if (!seen) return { ...plan, error: 'Waiting for a price.' };
    plan.move = (plan.limit / seen - 1) * 100; plan.when = plan.limit <= seen ? 'lte' : 'gte'; if (buy && plan.usd * (1 + engine.feePct(x)/100) + opts.network > S.cash + 1e-6) return { ...plan, error: 'Not enough paper cash.' }; return plan;
  }
  try { plan.est = engine.calc(x.pool, T.side, buy ? plan.usd : pos.quantity * typed / 100, opts); }
  catch (e) { plan.error = !x.price || Date.now() - x.at > Ledger.FRESH_MS ? 'Waiting for a fresh price.' : !Market.depth(x) ? 'No provider reports how deep this market is, so a fill cannot be modelled.' : e.message; if (/impact/.test(e.message)) plan.fix = looser(); }
  return plan;
}

async function submit({ pool, mint, symbol, side, usd: spend, pct: share, reason }) {
  const key = pool + side; if (sending.has(pool + 'buy') || sending.has(pool + 'sell')) return;
  if (side === 'buy' && payInSol() && !solReady()) return oops(Error('Waiting for a fresh SOL quote.')); sending.add(key); redraw(); const p = prefs(), pre = preset(), network = networkCost(), exits = side === 'buy' && p.exits.on ? p.exits.rules.map(r => ({...r})) : undefined, t0 = performance.now(); let waiting = null, slow = null;
  const size = () => side === 'buy' ? spend : (engine.S.positions[pool]?.quantity || 0) * share / 100, opts = () => ({ slip: pre.slip, network, reason: reason || 'Market', exits });
  try {
    const before = Q.get(pool), ready = engine.fresh(pool); if (ready) engine.calc(pool, side, size(), opts()); // obvious problems fail at once
    const owner = engine.S, held = owner.positions[pool]?.quantity;
    if (p.realFill || !ready || Number(p.delay)) {
      slow = setTimeout(() => { waiting = toast((side === 'buy' ? 'Buying ' : 'Selling ') + (symbol || 'coin'), { kind: 'wait' }); }, Number(p.delay) ? 0 : 900); // most orders are back before this shows
      if (Number(p.delay)) await wait(Number(p.delay));
      const returned = await refreshQuotes([{ pool, mint }], true);
      if (!returned?.has(pool)) throw Error('No new quote for this pool. Order skipped.');
      if (owner !== engine.S || !leader) throw Error('Account changed. Review your order and try again.');
      if (held !== owner.positions[pool]?.quantity) throw Error('Position changed while waiting. Check your new size.');
      const after = Q.get(pool), drift = ready && before?.price && after?.price ? (after.price / before.price - 1) * 100 * (side === 'buy' ? 1 : -1) : 0;
      if (drift > pre.slip) throw Error('Not filled. The price moved ' + drift.toFixed(1) + '% against you on the way, past your ' + pre.slip + '% limit.');
    }
    clearTimeout(slow); const a = engine.execute(pool, side, size(), opts()); save(); engine.snapshot(); const slip = toast('', { trade: a.trade, closed: a.closed, took: performance.now() - t0, replaces: waiting }); waiting = null; explainImpact(a.trade, slip); return a;
  } catch (e) { clearTimeout(slow); if (waiting) dropToast(waiting); oops(e, /impact/.test(e.message) && looser() >= 0 ? ['allow', 'Allow'] : /paper cash/.test(e.message) ? ['purse', 'Add cash'] : null); return null; } finally { sending.delete(key); redraw(); Chart.marks(); }
}
// Said once, the first time one of your own trades visibly moves a chart.
function explainImpact(t, receipt) { const p = prefs(); if (p.seenImpact || Math.abs(t.moved || 0) < 2 || now.view !== 'trade' || now.pool !== t.pool) return; p.seenImpact = true; save(); setTimeout(() => toast(t.side === 'buy' ? 'That spike is your own buy' : 'That drop is your own sale', phone.matches ? { detail: 'It fades as other people trade.', icon: 'info', ms: 5000, replaces: receipt } : { detail: 'Only you see it. It fades as other people trade.', icon: 'info', ms: 9000, do: ['impact', 'Turn off'] }), phone.matches ? 2700 : 1200); }
act.impact = () => { const p = prefs(); p.ownImpact = !p.ownImpact; p.seenImpact = true; save(); redraw(); Chart.draw(); toast(p.ownImpact ? 'Your trades move the price again' : 'Charts show only the real market now', { detail: p.ownImpact ? '' : 'Turn it back on under Indicators or in Preferences.' }); };
act.allow = () => act.preset({ dataset: { v: looser() } });
const quickBuy = x => submit({ ...idOf(x), symbol: x.symbol, side: 'buy', usd: toUsd(quickAmount()) });
act['max-size'] = () => {
  const ceiling = engine.maxBuy(now.pool, {slip:preset().slip,network:networkCost()});
  const unit = payInSol() ? sol.price : 1, precision = payInSol() ? 1e5 : 100;
  const amount = Math.floor(ceiling / unit * precision) / precision;
  if (!num(amount) || amount <= 0 || (payInSol() && !solReady())) return oops(Error('No available size at the current quote and risk limits.'));
  act.fill({dataset:{v:String(amount)}});
  T.fresh = true;
};
act.quick = (el, e) => { e.stopPropagation(); const x = Q.get(el.dataset.p); if (x) quickBuy(x); };
act['sell-pct'] = el => { const p = engine.S.positions[el.dataset.p]; if (p) submit({ ...idOf(p), symbol: p.symbol, side: 'sell', pct: Number(el.dataset.v) }); };
// Sells just enough to get back what was put in, so the rest rides on profit.
function initialsPct(p) { const x = Q.get(p.pool); if (!x?.price) return null; const left = (p.bought || p.cost) - (p.sold || 0), value = p.quantity * x.price * (1 - Math.max(engine.S.fee, 1) / 100); return left > 0 && value > left * 1.02 ? Math.min(100, left / value * 100) : null; }
act.initials = el => { const p = engine.S.positions[el.dataset.p], s = p && initialsPct(p); if (s) submit({ ...idOf(p), symbol: p.symbol, side: 'sell', pct: s, reason: 'Initials out' }); };

/* ---------- choosing a coin ---------- */
// A coin that launched ten minutes ago has nothing to show on 1h candles, so step down until there is a chart.
const frameNow = () => ui.frame || prefs().frame;
function frameFor(x) { const f = Object.keys(SIZES), age = x?.created ? (Date.now() - x.created) / 1000 : Infinity; let i = f.indexOf(prefs().frame); while (i > 0 && age / SIZES[f[i]] < 24) i--; return f[i]; }
function setCoin(pool) {
  if (Chart.replaying) Chart.stopReplay(); now.pool = pool; Object.assign(T, { type: 'market', target: '', field: 'amount', side: 'buy' }); if (!T.amount) T.amount = String(quickAmount()); ui.open = null; ui.more = false;
  const x = Q.get(pool) || { pool }; ui.frame = frameFor(x); remember(x); Chart.load(); Feed.sync(); fetchCoin();
}
function remember(x) { if (!Market.isAddr(x?.mint)) return; const S = engine.S; S.recent = [{ pool: x.pool, mint: x.mint, symbol: x.symbol, name: x.name, icon: x.icon || null }, ...S.recent.filter(r => r.mint !== x.mint)].slice(0, 12); save(); }
async function fetchCoin() {
  const pool = now.pool; loadTape();
  try { await refreshQuotes([{ pool, mint: Q.get(pool)?.mint || engine.S.positions[pool]?.mint }]); } catch (e) { redraw(); }
  const x = Q.get(pool); if (now.pool !== pool || !x?.mint) return; remember(x); loadFacts(x); loadSiblings(x);
}
// Busy coins are asked about more often than quiet ones, so the tape and the candles keep up without wasting requests.
async function loadTape() { const pool = now.pool; if (!pool || Feed.running) return; const t = tapes.get(pool) || { data: null }; if (t.busy || (t.at && Date.now() - t.at < (t.gap || 9000))) return; t.busy = true;
  tapes.set(pool, t); try { const r = await Net.ask('trades', pool), heard = Feed.trades(pool, r.data); Object.assign(t, { data: merge(r.data, t.data), at: r.at, error: null, gap: heard.added > 2 ? 8500 : 14000 }); if (heard.added && now.pool === pool) Chart.heard(heard.late); } catch (e) { t.error = e.message; } t.busy = false;
  if (tapes.size > 24) tapes.delete(tapes.keys().next().value); if (now.pool === pool) redraw('dock', 'flow'); }
// Newest first, each trade once.
function merge(fresh, had) { const seen = new Set(), key = x => (x.id || x.at) + x.side + Math.round(x.usd || 0); return [...fresh, ...(had || [])].filter(x => !seen.has(key(x)) && seen.add(key(x))).sort((a, b) => b.at - a.at).slice(0, 400); }
// Other pools for this coin, and other coins wearing the same ticker.
async function loadSiblings(x) {
  if (siblings.has(x.mint) || !x.symbol) return; siblings.set(x.mint, null);
  const [pools, same] = await Promise.allSettled([Net.ask('pools', x.mint), Net.ask('search', x.symbol)]);
  if (pools.status === 'fulfilled') siblings.set(x.mint, pools.value.data); else siblings.delete(x.mint);
  if (same.status === 'fulfilled') { const twins = same.value.data.filter(y => String(y.symbol).toLowerCase() === x.symbol.toLowerCase()), rank = twins.findIndex(y => y.mint === x.mint); copies.set(x.mint, { count: twins.filter(y => y.mint !== x.mint).length, rank, oldest: twins.length > 1 && x.created ? twins.every(y => y.mint === x.mint || !y.created || y.created >= x.created) : null }); }
  redraw('about', 'evidence');
}

/* ---------- header ---------- */
const LINK_ICON = { twitter: 'xsocial', telegram: 'telegram', discord: 'discord' }, LINK_NAME = { twitter: 'X', telegram: 'Telegram', discord: 'Discord', web: 'Website' };
const linkIcons = x => (x.links || []).slice(0, 4).map(l => html`<a class="mini" href="${l.url}" target="_blank" rel="noopener noreferrer nofollow" title="${LINK_NAME[l.type] || 'Link'}" aria-label="${LINK_NAME[l.type] || 'Link'}">${icon(LINK_ICON[l.type] || 'globe')}</a>`);
const isWatched = x => !!engine.S.watch[x.pool];
const starBtn = x => html`<button class="ghost star ${isWatched(x) ? 'on' : ''}" data-a="watch" data-p="${x.pool}" aria-pressed="${isWatched(x)}" aria-label="Watch ${x.symbol}" title="Watch (L)">${icon(isWatched(x) ? 'star-on' : 'star')}</button>`;
act.watch = (el, e) => { e?.stopPropagation(); const x = Q.get(el.dataset.p) || engine.S.watch[el.dataset.p]; if (!x) return; const S = engine.S; if (S.watch[x.pool]) { delete S.watch[x.pool]; toast(x.symbol + ' removed from your watchlist'); } else { S.watch[x.pool] = x; toast(x.symbol + ' added to your watchlist', { icon: 'star-on' }); } buzz(8); save(); redraw(); };
act.unit = () => { prefs().unit = prefs().unit === 'cap' ? 'price' : 'cap'; T.target = ''; save(); redraw(); Chart.draw(); };
act['unit-set'] = el => { if (prefs().unit !== el.dataset.v) act.unit(); };
const unitSeg = () => html`<div class="seg tight unit-seg" role="group" aria-label="Show market cap or price">${[['cap', 'MC'], ['price', 'Price']].map(([v, l]) => html`<button data-a="unit-set" data-v="${v}" class="${prefs().unit === v ? 'on' : ''}" aria-pressed="${String(prefs().unit === v)}" title="${v === 'cap' ? 'Market cap' : 'Price per coin'}">${l}</button>`)}</div>`;
const outLinks = x => DEMO ? [] : [['DEX Screener', 'https://dexscreener.com/solana/' + x.pool], ['Solscan', 'https://solscan.io/token/' + x.mint], ['RugCheck', 'https://rugcheck.xyz/tokens/' + x.mint], ['Bubblemaps', 'https://app.bubblemaps.io/sol/token/' + x.mint], /pump$/.test(x.mint) && ['Pump.fun', 'https://pump.fun/coin/' + x.mint], ['Search X for this address', 'https://x.com/search?q=' + x.mint + '&f=live']].filter(Boolean).map(([text, href]) => ({ text, href }));
act.outside = el => { const x = current(); if (x) openMenu([{ head: 'Open ' + (x.symbol || 'coin') + ' in' }, ...outLinks(x)], el.getBoundingClientRect()); };
act['coin-more'] = el => { const x = current(); if (!x) return; openMenu([{ text: 'Set an alert', icon: 'bell', run: () => alertSheet(x) }, { text: 'Copy address', icon: 'copy', run: () => copy(x.mint, 'Address copied') }, { text: 'Review with AI', icon: 'flask', run: () => act.review() }, { text: 'Hide this coin', icon: 'hide', run: () => hideCoin(x) }, '-', ...outLinks(x)], el.getBoundingClientRect()); };

region('head', ['trade'], () => {
  const x = onScreen(), el = $('tk-head'); if (!x) return paint(el,html`<div class="tk-row">${phone.matches ? html`<button class="ghost" data-a="back" aria-label="Back">${icon('back')}</button>` : ''}${!lists.trending?.error ? html`<span class="spin"></span>` : icon('plug')}<span class="mute">${lists.trending?.error ? 'Market data unavailable' : 'Loading market data…'}</span><button class="link" data-a="find">Search</button>${phone.matches ? marketButton() : ''}</div>`);
  const f = factsOf(x), old = !x.at || Date.now() - x.at > Ledger.FRESH_MS, holders = f.jup?.holders ?? f.gecko?.holders, tf = x.tf || {};
  if (phone.matches) return paint(el, html`<div class="tkp-bar"><button class="ghost" data-a="back" aria-label="Back">${icon('back')}</button>${coinPic(x, 34, x.curve?.progress)}<div class="tkp-name"><b>${x.symbol || 'Unknown'}</b><small>${x.name}</small></div>${marketButton()}<button class="ghost" data-a="find" aria-label="Search">${icon('search')}</button>${starBtn(x)}<button class="ghost" data-a="coin-more" aria-label="More">${icon('more')}</button></div>
    <div class="tkp-price ${ptone(tf.h1?.change)}"><div><button data-a="unit" class="reading wide" aria-label="Switch between market cap and price">${headline(x)}</button><div class="tkp-sub"><span class="${ptone(tf.h1?.change)}">${pct(tf.h1?.change)} <small>1h</small></span><span class="${ptone(tf.h24?.change)}">${pct(tf.h24?.change)} <small>24h</small></span>${old ? html`<span class="tag warn">${x.at ? 'Price ' + ago(x.at) + ' old' : 'No price'}</span>` : fromYou(x) || html`<span class="mute">${byCap(x) ? price(x.price) : money(x.cap) + ' MC'}</span>`}</div></div>${unitSeg()}</div>`);
  const change = tf.h24?.change;
  const venueAge = x.created ? ago(x.created) : '';
  paint(el,html`<div class="tk-row" data-k="${x.pool}">
    ${coinPic(x,46,x.curve?.progress)}
    <div class="tk-name"><div><h2 title="${x.symbol}">${x.symbol || 'Unknown'}</h2>${starBtn(x)}</div>
      <small><button class="mini" data-a="copy" data-v="${x.mint}" title="Copy token address">${cut(x.mint)}${icon('copy')}</button></small></div>
    <div class="tk-read">
      <div class="tk-lead"><button class="tk-big wide" data-a="unit" title="Switch price and market cap (M)">${headline(x)}</button>${unitSeg()}</div>
      <div>${num(change) ? html`<span class="change ${ptone(change)}">${pct(change,2)}</span><small>24h</small>` : ''}${fromYou(x)}${old ? html`<span class="amber">${x.at ? ago(x.at)+' old':'waiting'}</span>` : ''}</div>
    </div>
    <div class="token-extras"><span>${x.name}</span><small>${venue(x)} ${venueAge ? ' · '+venueAge : ''}</small></div>
    <div class="tk-acts">${DEMO ? '' : linkIcons(x)}<button class="ghost" data-a="alert-new" aria-label="Set an alert" title="Set an alert">${icon('bell')}</button>
    <button class="ghost" data-a="coin-more" aria-label="Token actions">${icon('more')}</button></div>
  </div>
  <dl class="tk-stats">${[
    [byCap(x)?'Price': x.capType==='FDV'?'FDV':'Market cap', byCap(x) ? price(x.price) : money(x.cap)],
    [x.stage==='curve'?'Curve filled':'Liquidity', x.stage==='curve' ? (x.curve ? (x.curve.progress*100).toFixed(1)+'%':DASH) : money(current().liq)],
    ['Vol (24h)',money(tf.h24?.vol)],['Holders',count(holders)],['Age',venueAge || DASH],['Pool',venue(x)]
  ].map(([title,value])=>html`<div><dt>${title}</dt><dd>${value}</dd></div>`)}</dl>`);
});

region('head', ['trade'], () => {
  const x = current(), el = $('tk-facts'); el.hidden = !(phone.matches && x); if (el.hidden) return; const f = factsOf(x);
  paint(el, [x.stage === 'curve' ? ['Curve', x.curve ? (x.curve.progress * 100).toFixed(0) + '% sold' : DASH] : ['Liquidity', money(x.liq)], ['Volume 24h', money(x.tf?.h24?.vol)], ['Holders', count(f.jup?.holders ?? f.gecko?.holders)], ['Age', x.created ? ago(x.created) : DASH]].map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`));
});

/* ---------- chart toolbar ---------- */
const FRAME_WORDS = { '1s': '1 second', '5s': '5 seconds', '15s': '15 seconds', '30s': '30 seconds', '1m': '1 minute', '5m': '5 minutes', '15m': '15 minutes', '1h': '1 hour', '4h': '4 hours', '1d': '1 day' };
// A phone shows the intervals people switch between most. The rest open from the arrow, and a picked one takes the last place.
const PINNED = ['1s', '15s', '1m', '5m', '15m', '1h'];
act['frame-more'] = el => openMenu([{ head: 'Candle length' }, ...Object.keys(SIZES).map(f => ({ text: FRAME_WORDS[f], icon: frameNow() === f ? 'check' : 'candles', run: () => act.frame({ dataset: { v: f } }) }))], el.getBoundingClientRect());
region('chartbar', ['trade'], () => {
  const p = prefs(), c = p.chart, x = current(), small = phone.matches, on = frameNow(), frames = !small ? Object.keys(SIZES) : PINNED.includes(on) ? PINNED : [...PINNED.slice(0, -1), on];
  paint($('chart-bar'), html`<div class="seg tight frames">${frames.map(f => html`<button data-a="frame" data-v="${f}" class="${on === f ? 'on' : ''}" title="${FRAME_WORDS[f]} candles">${f}</button>`)}<button data-a="frame-more" class="more" aria-haspopup="menu" aria-label="All candle lengths">${icon('down')}</button></div>
    <button class="ghost" data-a="chart-type" aria-label="Switch between candles and a line" title="Candles or line">${icon(c.type === 'candles' ? 'candles' : 'line')}</button><button class="tool" data-a="chart-tools" aria-haspopup="menu" aria-label="Indicators">${icon('tune')}${small ? '' : raw('<span class="t">Indicators</span>')}</button>
    ${small ? '' : html`<button class="tool" data-a="chart-cur" title="Quote in dollars or ${x?.quote || 'SOL'}">${c.currency === 'usd' ? 'USD' : x?.quote || 'SOL'} ${icon('swap')}</button>`}<span class="gap"></span>
    ${small ? '' : html`<button class="tool ${Chart.replaying ? 'on' : ''}" data-a="replay" aria-label="Replay past candles" title="Practice on past candles">${icon('replay')}<span class="t">Replay</span></button>`}<button class="ghost" data-a="chart-full" aria-label="Full screen chart" title="Full screen (F)">${icon($('chart-box').classList.contains('full') ? 'unfull' : 'full')}</button>`);
});
Object.assign(act, {
  frame: el => { if (Chart.replaying) Chart.stopReplay(); prefs().frame = ui.frame = el.dataset.v; save(); redraw('chartbar'); Chart.load(); },
  'chart-type': () => { const c = prefs().chart; c.type = c.type === 'candles' ? 'line' : 'candles'; save(); redraw('chartbar'); Chart.draw(); },
  'chart-cur': () => { const c = prefs().chart; c.currency = c.currency === 'usd' ? 'token' : 'usd'; save(); redraw('chartbar'); Chart.load(); },
  'chart-full': () => { $('chart-box').classList.toggle('full'); redraw('chartbar'); Chart.fitted(); },
  'chart-tools': el => { const c = prefs().chart, flip = (k, text) => ({ text, icon: c[k] ? 'check' : 'minus', run: () => { c[k] = !c[k]; save(); Chart.draw(); } });
    openMenu([{ head: 'Show on the chart' }, flip('volume', 'Volume'), flip('ema1', 'EMA 9'), flip('ema2', 'EMA 21'), flip('vwap', 'VWAP'), flip('fills', 'My buys and sells'), flip('whales', 'Large trades'), flip('lines', 'Average cost, orders and exits'), { text: 'My price impact', icon: prefs().ownImpact ? 'check' : 'minus', run: act.impact }, flip('log', 'Log scale'), '-', ...(phone.matches ? [{ text: c.currency === 'usd' ? 'Quote in SOL' : 'Quote in USD', icon: 'coins', run: act['chart-cur'] }, { text: Chart.replaying ? 'Leave replay' : 'Practice on past candles', icon: 'replay', run: act.replay }] : [])], el.getBoundingClientRect()); }
});

/* ---------- order ticket ---------- */
const ruleText = r => (r.type === 'sl' ? 'Stop ' + MINUS + r.at + '%' : r.type === 'trail' ? 'Trail ' + r.at + '%' : '+' + r.at + '%') + (r.sell < 100 ? ', sell ' + r.sell + '%' : r.type === 'tp' ? ', sell all' : '');
const exitsLine = rules => rules.length ? rules.map(r => html`<span class="tag ${r.done ? '' : r.type === 'sl' ? 'bad' : r.type === 'trail' ? 'warn' : 'good'}">${r.done ? icon('check') : ''}${ruleText(r)}</span>`) : html`<span class="mute">None set</span>`;
const targetChips = () => T.side === 'buy' ? [-10, -25, -50, 25] : [50, 100, 300, -20];
function estimateRows(p) {
  if (p.limit) { const s = supplyOf(p.x); return html`<div class="kv"><span>${p.buy ? (p.when === 'lte' ? 'Buys if it falls' : 'Buys if it rises') : p.when === 'gte' ? 'Sells if it rises' : 'Sells if it falls'}</span><span class="${tone(p.move)}">${pct(p.move)}</span></div><div class="kv"><span>Trigger</span><span>${s && byCap(p.x) ? money(p.limit * s) + ' MC' : price(p.limit)}</span></div>`; }
  const e = p.est; if (!e) return '';
  const basis = p.pos ? p.pos.cost * e.quantity / p.pos.quantity : 0;
  return html`
    <div class="kv"><span>${p.buy ? 'Est. received' : 'Net proceeds'}</span><span>${p.buy ? short(e.quantity)+' '+p.x.symbol : usd(e.total)}</span></div>
    ${!p.buy ? html`<div class="kv"><span>Realized P&L</span><span class="${tone(e.total-basis)}">${gain(e.total-basis)}</span></div>` : ''}
    ${Math.abs(e.moved) >= .005 ? html`<div class="kv"><span title="What this order does to the candle">Moves the price</span><span class="${tone(e.moved)}">${pct(e.moved, 2)}${e.model==='curve-estimate'?' est.':''}</span></div>` : html`<div class="kv"><span>Price impact</span><span class="${e.impact>3?'amber':'up'}">${e.impact<.01?'<0.01':e.impact.toFixed(2)}%</span></div>`}
    <div class="kv"><span title="Trading fee and simulated network fee">${!solReady() && preset().net ? 'Fees excl. network' : 'Est. fees'}</span><span>${usd(e.fee+e.network)}</span></div>
    ${p.buy ? html`<div class="kv"><button class="estimate-link" data-a="scenarios" title="See fill details and price scenarios">Total cost ${icon('info')}</button><span>${usd(e.total)}</span></div>` : ''}
  `;
}
act.scenarios = () => {
  const p = orderPlan(), e = p.est;
  if (!p.buy || !e) return;
  const slip = preset().slip;
  const changes = [-50,-20,-10,0,10,20,50,100].map(v=>[v,engine.stress(p.x.pool,e,v,slip)]);
  openSheet('scenarios',()=>sheetFrame('Trade preview', html`
    <div class="row">${coinPic(p.x,40)}<div><h2>${short(e.quantity)} ${p.x.symbol}</h2><small>${usd(e.total)} in paper funds</small></div></div>
    <div>${[['Average fill',price(e.fp)],['Trading fee',usd(e.fee)],['Network fee',!solReady() && preset().net ? 'Excluded · SOL unavailable' : usd(e.network)],['Immediate price move',pct(e.moved,2)],['Impact limit',slipText(slip)]].map(([k,v])=>html`<div class="kv"><span>${k}</span><span>${v}</span></div>`)}</div>
    <h2>What if you sold later?</h2>
    <small>This estimate assumes your own impact has faded, the pool follows a constant-product curve and fees stay fixed. A sale above your impact limit is blocked.</small>
    <table class="tbl"><thead><tr><th>Price move</th><th>Sale impact</th><th>Net P&L</th></tr></thead><tbody>${changes.map(([v,a])=>html`<tr><td>${pct(v,0)}</td><td>${a ? a.impact.toFixed(2)+'%' : DASH}</td><td class="${a?.blocked?'amber':tone(a?.pnl)}">${!a?DASH:a.blocked?'Blocked':gain(a.pnl)}</td></tr>`)}</tbody></table>`, phone.matches ? html`<button class="btn main big" data-a="back-to-ticket">Back to order</button>` : ''));
};
act['back-to-ticket'] = () => ticketSheet(T.side, true);
const goLabel = p => { const s = p.x?.symbol || 'coin'; return sending.has(now.pool + T.side) ? 'Sending' : T.type === 'limit' ? (p.buy ? 'Place buy order' : 'Place sell order') : p.buy === false ? 'Sell ' + (p.pct > 0 && p.pct <= 100 ? (p.pct === 100 ? 'all ' : +p.pct.toFixed(1) + '% of ') : '') + s : 'Buy ' + s; };
region('ticket', ['trade'], () => {
  if (phone.matches) return; if (Chart.replaying) return paint($('ticket'), html`<h2>Replay is running</h2><p class="mute">Use the buttons under the chart to practice on past candles with $1,000. Your portfolio is not touched.</p><button class="btn" data-a="replay">Leave replay and trade live</button>`); const p = orderPlan(), P = prefs(), buy = T.side === 'buy', x = p.x, set = buy ? amounts() : P.sells, cap = byCap(x), seen = onScreen();
  paint($('ticket'), html`
    <div class="row between order-title"><h2>Trade</h2><button class="paper-tag" data-a="purse" title="Manage paper funds">${icon('flask')}Paper trading</button></div>
    <div class="sides"><button data-a="side" data-v="buy" class="${buy ? 'on buy' : ''}">Buy</button><button data-a="side" data-v="sell" class="${buy ? '' : 'on sell'}">Sell</button></div>
    <div class="row between order-actions"><div class="seg tight"><button data-a="type" data-v="market" class="${T.type === 'market' ? 'on' : ''}">Market</button><button data-a="type" data-v="limit" class="${T.type === 'limit' ? 'on' : ''}">Limit</button></div><button class="slip-edit" data-a="presets" title="Edit preset ${P.preset+1}: the most price impact you accept">${icon('tune')} ${preset().slip >= 100 ? 'No impact limit' : 'Max ' + preset().slip + '% impact'}</button></div>
    <div class="row between amount-label"><span>${buy?'Amount':'Sell quantity'}</span><small>${icon('wallet')}${buy ? hide(usd(engine.S.cash)) : p.pos ? short(p.pos.quantity)+' '+x.symbol : '0 tokens'}</small></div>
    <label class="field amount"><span class="sr">${buy ? 'Amount to spend' : 'Percent to sell'}</span>${buy && !payInSol() ? html`<span>$</span>` : ''}<input id="t-amount" data-i="${buy ? 'amount' : 'pct'}" inputmode="decimal" autocomplete="off" value="${buy ? T.amount : T.pct}" placeholder="0">${buy ? html`<button class="currency" data-a="pay" title="Switch between dollars and SOL">${payInSol() ? icon('sol') : html`<i>$</i>`}${payInSol()?'SOL':'USD'} ${icon('swap')}</button>` : html`<span>% of position</span>`}</label>
    <div class="four">${set.map(v => html`<button data-a="fill" data-v="${v}" class="${readNumber(buy ? T.amount : T.pct) === v ? 'on' : ''}">${buy ? payText(v) : v + '%'}</button>`)}${buy ? html`<button data-a="max-size" title="Maximum within your cash, impact and position limits">Max</button>` : ''}</div>
    ${!buy && p.pos && initialsPct(p.pos) ? html`<button class="btn small line" data-a="fill" data-v="${initialsPct(p.pos).toFixed(2)}">Take initials out (${initialsPct(p.pos).toFixed(0)}%)</button>` : ''}
    ${T.type === 'limit' ? html`<label class="field"><span>${cap ? 'Target MC' : 'Target price'}</span><input id="t-target" data-i="target" inputmode="decimal" autocomplete="off" value="${T.target}" placeholder="${cap ? short(seen.cap) : priceText(seen?.price)}"></label><div class="four">${targetChips().map(v => html`<button data-a="target" data-v="${v}">${v > 0 ? '+' : MINUS}${Math.abs(v)}%</button>`)}</div><label class="field"><span>Good for</span><select data-i="life">${[[0, 'Until I cancel'], [1, '1 hour'], [24, '1 day'], [168, '1 week']].map(([v, l]) => html`<option value="${v}" ${T.life === v ? raw('selected') : ''}>${l}</option>`)}</select></label>` : ''}
    ${buy ? html`<div class="exits"><label class="switch"><input type="checkbox" data-i="exits-on" ${P.exits.on ? raw('checked') : ''}><span>Take profit / Stop loss</span></label><button class="mini" data-a="exits-edit" title="Edit exit rules" aria-label="Edit exit rules">${icon('edit')}</button>${P.exits.on ? html`<div class="tags">${exitsLine(P.exits.rules)}</div>` : ''}</div>` : ''}
    <div class="est">${estimateRows(p)}</div>
    <button class="btn big ${buy ? 'buy' : 'sell'}" data-a="send" ${p.error || sending.has(now.pool + T.side) ? raw('disabled') : ''}>${icon(T.type==='limit'?'target':'lightning')}${goLabel(p)}</button>
    ${p.error && !p.blank ? html`<p class="why">${p.error}${p.fix >= 0 ? html` <button class="link" data-a="preset" data-v="${p.fix}">Use preset ${p.fix + 1} (${slipText(P.presets[p.fix].slip).toLowerCase()})</button>` : ''}</p>` : ''}
    <div class="preset-row row between"><div class="seg tight" title="Impact limit and network cost">${P.presets.map((q, i) => html`<button data-a="preset" data-v="${i}" class="${P.preset === i ? 'on' : ''}">P${i + 1}</button>`)}</div>${p.buy && p.est ? html`<button class="mini" data-a="scenarios">${icon('chartbars')} Scenarios</button>` : html`<small>${slipText(preset().slip)}</small>`}<button class="ghost" data-a="presets" aria-label="Edit presets">${icon('edit')}</button></div>`);
});
Object.assign(inputs, { amount: el => { T.amount = el.value; redraw('ticket'); }, pct: el => { T.pct = el.value; redraw('ticket'); }, target: el => { T.target = el.value; redraw('ticket'); }, life: el => { T.life = Number(el.value); }, 'exits-on': el => { prefs().exits.on = el.checked; save(); redraw(); } });
Object.assign(act, {
  side: el => { T.side = el.dataset.v; T.target = ''; T.field = 'amount'; redraw(); }, type: el => { T.type = el.dataset.v; T.field = T.type === 'limit' ? 'target' : 'amount'; redraw(); },
  fill: el => { if (T.side === 'buy') T.amount = el.dataset.v; else T.pct = el.dataset.v; T.field = 'amount'; buzz(6); const i = $('t-amount'); if (i) i.value = el.dataset.v; redraw(); },
  target: el => { const x = onScreen(); if (!x?.price) return; const v = (byCap(x) ? x.cap : x.price) * (1 + Number(el.dataset.v) / 100); T.target = byCap(x) ? short(v) : v.toPrecision(5).replace(/\.?0+$/, ''); if (/e/.test(T.target)) T.target = v.toFixed(14).replace(/0+$/, ''); const i = $('t-target'); if (i) i.value = T.target; redraw(); },
  pay: () => { const p = prefs(); if (p.pay === 'usd' && !solReady()) return oops(Error('Waiting for the SOL price.')); p.pay = p.pay === 'usd' ? 'sol' : 'usd'; T.amount = String(quickAmount()); save(); redraw(); },
  preset: el => { prefs().preset = Number(el.dataset.v); save(); redraw(); toast('Preset ' + (prefs().preset + 1) + ': ' + (preset().slip >= 100 ? 'no impact limit' : 'up to ' + preset().slip + '% impact') + ', ' + preset().net + ' SOL network cost', { key: 'preset' }); },
  send: async () => {
    const p = orderPlan(); if (p.error) return oops(Error(p.error));
    if (T.type === 'limit') { try { engine.place({ ...idOf(p.x), symbol: p.x.symbol, side: T.side, amount: p.usd || 0, pct: p.pct, limit: p.limit, when: p.when, slip: preset().slip, network: networkCost(), exits: p.buy && prefs().exits.on ? prefs().exits.rules : [], expires: T.life ? Date.now() + T.life * 36e5 : null }); addLog('placed', 'Order placed: ' + (p.buy ? 'buy ' + usd(p.usd) : 'sell ' + p.pct + '%') + ' of ' + p.x.symbol, p.x); save(); toast('Order placed', { detail: 'It fills only while MemeLab is open.', icon: 'target' }); T.target = ''; closeSheet(); redraw(); Chart.lines(); } catch (e) { oops(e); } return; }
    const a = await submit({ ...idOf(p.x), symbol: p.x.symbol, side: T.side, usd: p.usd, pct: p.pct }); if (a) { closeSheet(); if (a.closed) T.side = 'buy'; redraw(); }
  }
});
function orderFromChart(side, p) { const x = current(), v = byCap(x) ? p * supplyOf(x) : p; Object.assign(T, { side, type: 'limit', field: 'target', target: byCap(x) ? short(v) : v < 1e-4 ? v.toFixed(14).replace(/0+$/, '') : String(+v.toPrecision(5)) }); if (!T.amount) T.amount = String(quickAmount()); redraw(); if (phone.matches) ticketSheet(side, true); else setTimeout(() => $('t-amount')?.focus(), 30); }

/* ---------- presets and exit rules ---------- */
act.presets = () => { const d = prefs().presets.map(p => ({ ...p })); openSheet('presets', () => sheetFrame('Order presets', html`<p class="mute">Each preset sets how much price impact you accept and what the simulated network cost is per trade. 100% means no limit, so any size fills and the candle shows it.</p>${d.map((p, i) => html`<div class="three-col"><b>Preset ${i + 1}</b><label class="label">Impact limit<span class="field"><input data-i="preset-slip" data-n="${i}" inputmode="decimal" value="${p.slip}"><span>%</span></span></label><label class="label">Network cost<span class="field"><input data-i="preset-net" data-n="${i}" inputmode="decimal" value="${p.net}"><span>SOL</span></span></label></div>`)}`, html`<button class="btn main big" data-a="presets-save">Save presets</button>`));
  inputs['preset-slip'] = el => { d[el.dataset.n].slip = Number(el.value); }; inputs['preset-net'] = el => { d[el.dataset.n].net = Number(el.value); };
  act['presets-save'] = () => { if (!d.every(p => p.slip >= .1 && p.slip <= 100 && p.net >= 0 && p.net <= 1)) return oops(Error('Impact must be 0.1 to 100% and network cost 0 to 1 SOL.')); prefs().presets = d; engine.S.slippage = d[0].slip; save(); closeSheet(); toast('Presets saved'); redraw(); }; };
let rulesDraft = null;
function exitsSheet(title, rules, done, hint) {
  rulesDraft = { rules: rules.filter(r => !r.done).map(r => ({ ...r })), done }; openSheet('exits', () => sheetFrame(title, html`<p class="mute">${hint}</p>${rulesDraft.rules.map((r, i) => html`<div class="rule" data-k="r${i}"><div class="field"><select data-i="rule-type" data-n="${i}" aria-label="Rule type">${[['sl', 'Stop loss'], ['tp', 'Take profit'], ['trail', 'Trailing stop']].map(([v, l]) => html`<option value="${v}" ${r.type === v ? raw('selected') : ''}>${l}</option>`)}</select></div><label class="field"><span>${r.type === 'tp' ? '+' : MINUS}</span><input data-i="rule-at" data-n="${i}" inputmode="decimal" value="${r.at}" aria-label="Trigger percent"><span>%</span></label><label class="field"><span>Sell</span><input data-i="rule-sell" data-n="${i}" inputmode="decimal" value="${r.sell}" aria-label="Percent to sell"><span>%</span></label><button class="ghost" data-a="rule-del" data-n="${i}" aria-label="Remove">${icon('x')}</button></div>`)}${rulesDraft.rules.length < 8 ? html`<button class="btn line" data-a="rule-add">${icon('plus')}Add a rule</button>` : ''}<p class="mute">Percentages are measured from your average cost. A trailing stop is measured from the highest price since it was set. Rules run only while MemeLab is open.</p>`, html`<button class="btn main big" data-a="rules-save">Save exits</button>`));
}
Object.assign(inputs, { 'rule-type': el => { rulesDraft.rules[el.dataset.n].type = el.value; drawSheet(); }, 'rule-at': el => { rulesDraft.rules[el.dataset.n].at = Number(el.value); }, 'rule-sell': el => { rulesDraft.rules[el.dataset.n].sell = Number(el.value); } });
Object.assign(act, {
  'rule-add': () => { rulesDraft.rules.push({ type: rulesDraft.rules.some(r => r.type === 'sl') ? 'tp' : 'sl', at: 25, sell: 100 }); drawSheet(); }, 'rule-del': el => { rulesDraft.rules.splice(el.dataset.n, 1); drawSheet(); },
  'rules-save': () => { if (!rulesDraft.rules.every(Ledger.okRule)) return oops(Error('Stops must be under 100%, and every rule needs a trigger and an amount to sell.')); rulesDraft.done(rulesDraft.rules); save(); closeSheet(); toast('Exits saved', { icon: 'target' }); redraw(); Chart.lines(); },
  'exits-edit': () => exitsSheet('Auto exits', prefs().exits.rules, r => { prefs().exits.rules = r; prefs().exits.on = r.length > 0; }, 'Added to every new buy while auto exits are on, including quick buys.'),
  'exits-pos': el => { const p = engine.S.positions[el.dataset.p]; if (p) exitsSheet('Exits for ' + p.symbol, p.exits || [], r => engine.setExits(p.pool, r), 'These rules apply only to this position.'); }
});

/* ---------- position ---------- */
act['write-off'] = el => { try { const t = engine.writeOff(el.dataset.p); save(); toast('', { trade: t, closed: true, why: 'Written off' }); redraw(); } catch (e) { oops(e); } };
const worthOf = p => engine.worth(p), hide = x => prefs().hideAmounts ? '•••' : x;
function netIfSold(p) { try { return engine.calc(p.pool, 'sell', p.quantity, { slip: 100, network: networkCost() }).total; } catch { return null; } }
region('hold', ['trade'], () => {
  const p = engine.S.positions[now.pool], el = $('hold'); el.hidden = !p; if (!p) return paint(el, ''); const value = worthOf(p), pnl = value - p.cost + (p.realized || 0), net = netIfSold(p), s = supplyOf(current()) || p.supply;
  paint(el, html`<div class="row between"><h2>Your position</h2><button class="link" data-a="share" data-m="${p.mint}">Share</button></div><div class="hold-pnl ${tone(pnl)}"><b class="wide">${prefs().hideAmounts ? '•••' : gain(pnl)}</b><span>${pct(pnl / (p.bought || p.cost) * 100)}</span></div><div class="cells three"><div><small>Bought</small><b>${hide(money(p.bought || p.cost))}</b></div><div><small>Sold</small><b>${hide(money(p.sold || 0))}</b></div><div><small>Holding</small><b>${hide(money(value))}</b></div></div>
    ${p.dead ? html`<div class="finding"><b class="down">The liquidity is gone</b><p>Nobody can buy this coin from you, so it counts as worth nothing.</p><button class="btn small sell" data-a="write-off" data-p="${p.pool}">Write it off</button></div>` : phone.matches ? '' : html`<div class="four">${prefs().sells.map(v => html`<button class="s" data-a="sell-pct" data-p="${p.pool}" data-v="${v}" ${sending.has(p.pool + 'sell') ? raw('disabled') : ''}>${v === 100 ? 'Sell all' : v + '%'}</button>`)}</div>`}
    <div><div class="kv"><span>Average cost</span><span>${byCap({ cap: s, price: 1 }) ? money(p.entry * s) + ' MC' : price(p.entry)}</span></div>${num(net) ? html`<div class="kv"><span title="After price impact, fees and network cost">You get if you sell now</span><span>${hide(usd(net))}</span></div>` : ''}</div>
    <div class="exits"><span class="mute">Exits</span><button class="link" data-a="exits-pos" data-p="${p.pool}">Edit</button><div class="tags">${exitsLine(p.exits || [])}</div></div>${p.triggerError ? html`<p class="why">An exit could not fill: ${p.triggerError}</p>` : ''}`);
});

/* ---------- evidence ---------- */
const checkValue = c => c.id === 'depth' && num(c.usd) ? money(c.usd) + ' deep' : c.value;
const litmus = x => { const cs = Market.evidence(x, factsOf(x)); return html`<span class="litmus" role="img" aria-label="${cs.map(c => c.label + ' ' + checkValue(c)).join(', ')}" title="${cs.map(c => c.label + ': ' + checkValue(c)).join('\n')}">${cs.map(c => raw(`<i class="${c.state}"></i>`))}</span>`; };
const STATE = { ok: 'clear', warn: 'caution', bad: 'failed', unknown: 'unknown', na: 'not applicable' };
region('evidence', ['trade'], () => {
  const x = current(), el = $('evidence'); if (!x?.mint) return paint(el, ''); const f = factsOf(x), cs = Market.evidence(x, f), full = facts.get(x.mint), n = s => cs.filter(c => c.state === s).length, twin = copies.get(x.mint), pick = cs.find(c => c.id === ui.open);
  const summary = [[n('bad'), 'failed'], [n('warn'), 'caution'], [n('ok'), 'clear'], [n('unknown'), 'unknown']].filter(s => s[0]).map(s => s[0] + ' ' + s[1]).join(', ');
  paint(el, html`<div class="row between"><h2>${icon('shield')}Risk checks</h2><button class="ghost" data-a="facts" aria-label="Check again" title="Check again">${full?.busy ? raw('<span class="spin"></span>') : icon('refresh')}</button></div><p class="mute">${summary}. Tap a check for details.</p>
    <div class="litmus big">${cs.map(c => html`<button data-a="check" data-v="${c.id}" aria-expanded="${ui.open === c.id}"><i class="${c.state}"></i><span>${c.label}</span><span class="sr">${STATE[c.state]}</span></button>`)}</div>
    ${pick ? html`<div class="finding"><b>${pick.label}: ${checkValue(pick)}</b><p>${pick.detail}</p><small>${pick.sources.length ? 'Source: ' + pick.sources.join(', ') : 'No source yet'}</small></div>` : ''}
    <div class="facts">${cs.map(c => html`<div class="kv"><span>${{ mint: 'Mint authority', freeze: 'Freeze authority', lp: 'Liquidity pool', top10: 'Top 10 holders', dev: 'Creator holds', depth: 'Market depth' }[c.id]}</span><span class="${c.state === 'bad' ? 'down' : c.state === 'warn' ? 'amber' : c.state === 'ok' ? 'up' : 'mute'}">${checkValue(c)}</span></div>`)}
      ${num(f.jup?.devMints) ? html`<div class="kv"><span>Creator's launches</span><span>${count(f.jup.devMints)}${num(f.jup.devGrads) ? ', ' + f.jup.devGrads + ' graduated' : ''}</span></div>` : ''}${twin ? html`<div class="kv"><span>Same ticker</span><span class="${twin.count && twin.rank > 0 ? 'amber' : ''}">${twin.count ? twin.count + ' other coin' + (twin.count > 1 ? 's' : '') + (twin.oldest ? ', this is the oldest' : twin.rank > 0 ? ', this is not the biggest' : '') : 'None found'}</span></div>` : ''}${f.paid ? html`<div class="kv"><span>DEX Screener profile</span><span>${f.paid.profile ? 'Paid' : 'Not paid'}${f.paid.takeover ? ', community takeover' : ''}</span></div>` : ''}${num(x.boosts) && x.boosts ? html`<div class="kv"><span>Paid boosts</span><span class="amber">${x.boosts}</span></div>` : ''}${f.jup?.sus ? html`<div class="kv"><span>Jupiter</span><span class="down">Flagged as suspicious</span></div>` : ''}</div>
    ${f.rug?.risks?.length ? html`<div class="finding"><b>RugCheck flags</b>${f.rug.risks.slice(0, 5).map(r => html`<p><span class="${/danger|error/i.test(r.level) ? 'down' : 'amber'}">${r.name}</span> ${r.value}</p>`)}</div>` : ''}
    ${full?.at ? html`<small>Checked ${ago(full.at)} ago${Object.values(full.errors).some(Boolean) ? '. No answer from ' + Object.entries(full.errors).filter(e => e[1]).map(e => ({ jup: 'Jupiter', rug: 'RugCheck', gecko: 'GeckoTerminal', paid: 'DEX Screener', rpc: 'Solana RPC' }[e[0]])).join(', ') : ''}.</small>` : ''}<button class="btn small line" data-a="review">${icon('flask')}Review with Grok or Claude</button>`);
});
act.review = () => { buildPacket(); go('research'); };
act.check = el => { ui.open = ui.open === el.dataset.v ? null : el.dataset.v; redraw('evidence'); };
act.facts = () => { const x = current(); if (x) loadFacts(x, true); };

region('flow', ['trade'], () => {
  const x = current(), el = $('flow'); if (!x?.tf) return paint(el, ''); const w = x.tf[ui.flow] || {}, j = factsOf(x).jup?.tf?.[ui.flow] || {}, total = (w.buys || 0) + (w.sells || 0), share = total ? w.buys / total * 100 : 50;
  const known = num(w.buys) && num(w.sells) && total > 0;
  paint(el,html`<div class="row between"><h2>${icon('pulse')}Market activity</h2><small>${count(known ? total : null)} txns</small></div>
    <div class="seg flow-seg">${WIN.map(([k, l]) => html`<button data-a="flow" data-v="${k}" class="${ui.flow === k ? 'on' : ''}"><span>${l}</span><small class="${ptone(x.tf[k]?.change)}">${pct(x.tf[k]?.change)}</small></button>`)}</div>
    <div class="pressure"><div class="row between"><strong class="up">${count(w.buys)} buys</strong><strong class="down">${count(w.sells)} sells</strong></div>
    <div class="split">${known ? html`<i style="width:${share.toFixed(1)}%"></i><i></i>` : ''}</div>
    <div class="row between"><small>${known ? share.toFixed(1)+'%': DASH}</small><small>${known ? (100-share).toFixed(1)+'%': DASH}</small></div></div>
    <div class="cells three"><div><small>Volume</small><b>${money(w.vol)}</b></div><div><small>Net flow</small><b class="${tone(j.net)}">${num(j.net) ? (j.net > 0 ? '+' : '') + money(j.net) : DASH}</b></div><div><small>Traders</small><b>${count(j.traders)}</b></div></div>
    `);
});
act.flow = el => { ui.flow = el.dataset.v; redraw('flow'); };

region('about', ['trade'], () => {
  const x = current(), el = $('about'); if (!x?.mint) return paint(el, ''); const f = factsOf(x), pools = siblings.get(x.mint) || [];
  paint(el, html`<h2>About ${x.symbol}</h2>${f.gecko?.about ? html`<p class="about-text">${f.gecko.about}</p>` : ''}${!DEMO && x.links?.length ? html`<div class="tags">${x.links.map(l => html`<a class="btn small line" href="${l.url}" target="_blank" rel="noopener noreferrer nofollow">${icon(LINK_ICON[l.type] || 'globe')}${LINK_NAME[l.type] || 'Link'}</a>`)}</div>` : html`<p class="mute">No website or socials reported.</p>`}
    <div class="kv"><span>Coin address</span><button class="mini" data-a="copy" data-v="${x.mint}">${cut(x.mint)}${icon('copy')}</button></div><div class="kv"><span>Pool address</span><button class="mini" data-a="copy" data-v="${x.pool}">${cut(x.pool)}${icon('copy')}</button></div><div class="kv"><span>Price source</span><span>${x.source || DASH}${x.at ? ', ' + ago(x.at) + ' ago' : ''}</span></div>
    ${pools.length > 1 ? html`<h3>Other pools</h3>${pools.filter(p => p.pool !== x.pool).slice(0, 4).map(p => html`<a class="kv poolrow" href="#t-${p.pool}" data-a="coin" data-p="${p.pool}"><span>${venue(p)} / ${p.quote}</span><span>${p.stage === 'curve' ? 'Launch curve' : money(p.liq)}</span></a>`)}` : ''}`);
});

/* ---------- tables under the chart ---------- */
const solscan = (kind, id, text) => DEMO ? (kind === 'tx' ? '' : html`<span class="mute">${text}</span>`) : html`<a class="link plain" href="https://solscan.io/${kind}/${id}" target="_blank" rel="noopener noreferrer" ${kind === 'tx' ? raw('aria-label="Open transaction on Solscan"') : ''}>${text}</a>`;
function traders(data) { const by = new Map(); for (const t of data) { if (!t.wallet) continue; const w = by.get(t.wallet) || by.set(t.wallet, { wallet: t.wallet, buy: 0, sell: 0, n: 0, last: 0 }).get(t.wallet); w[t.side] += t.usd || 0; w.n++; w.last = Math.max(w.last, t.at); } return [...by.values()].sort((a, b) => b.buy + b.sell - a.buy - a.sell); }
function activitySummary(x,error) {
  if (!x?.tf) return nothing('Trade history unavailable',error);
  const columns = WIN.map(([k,label])=>[label,x.tf[k] || {}]);
  return html`<div class="dock-tools"><small>Pool totals · individual trades unavailable</small><button class="mini" data-a="tape-retry">${icon('refresh')}Retry</button></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>Period</th><th>Buys</th><th>Sells</th><th>Volume</th><th>Change</th></tr></thead>
    <tbody>${columns.map(([label,w])=>html`<tr><td>${label}</td><td class="up">${count(w.buys)}</td><td class="down">${count(w.sells)}</td><td>${money(w.vol)}</td><td class="${ptone(w.change)}">${pct(w.change,2)}</td></tr>`)}</tbody></table></div>`;
}
act['tape-retry'] = () => { loadTape(); toast('Checking trade history',{icon:'refresh'}); };
const DOCK = {
  trades: () => {
    const t = tapes.get(now.pool), x = current(), s = supplyOf(x); if (!t?.data?.length) return t?.error || t?.data ? activitySummary(x,t.error) : bones(6); const big = t.data.length ? [...t.data].map(d => d.usd || 0).sort((a, b) => b - a)[Math.floor(t.data.length * .06)] || 0 : 0;
    const since = t.data.at(-1)?.at ?? 0, mine = prefs().ownImpact ? engine.S.trades.filter(f => f.pool === now.pool && f.time >= since && f.reason !== 'Written off').map(f => ({ id: f.id, at: f.time, side: f.side, usd: f.quantity * f.fill, tokens: f.quantity, price: f.fill, you: true })) : [], all = mine.length ? [...t.data, ...mine].sort((a, b) => b.at - a.at) : t.data;
    const list = all.filter(d => ui.tape === 'all' || (ui.tape === 'big' ? d.usd >= big : d.side === ui.tape)).slice(0, phone.matches && !ui.more ? 10 : 90), top = Math.max(1, ...list.map(d => d.usd || 0));
    return html`<div class="dock-tools"><div class="seg tight">${[['all', 'All'], ['buy', 'Buys'], ['sell', 'Sells'], ['big', 'Large']].map(([v, l]) => html`<button data-a="tape" data-v="${v}" class="${ui.tape === v ? 'on' : ''}">${l}</button>`)}</div><small>${t.error ? t.error + '. ' : ''}${Feed.running || Date.now() - t.at < 3000 ? html`<i class="lamp ${DEMO ? 'sim' : ''}"></i> ${DEMO ? 'Simulated' : 'Live'}` : 'Read ' + ago(t.at) + ' ago'}</small></div><div class="scroll"><table class="tbl tape"><thead><tr><th>Age</th><th>Type</th><th>Value (USD)</th><th class="wide-only">Amount</th><th>${s && byCap(x) ? 'Market cap' : 'Price'}</th><th>Trader</th></tr></thead><tbody>${list.map(d => html`<tr data-k="${d.id || d.at}" class="${d.you ? 'mine' : d.usd >= big ? 'large' : ''}"><td class="mute">${ago(d.at)}</td><td class="${d.side === 'buy' ? 'up' : 'down'}"><span class="type-badge">${d.side === 'buy' ? 'Buy' : 'Sell'}</span></td><td class="bar ${d.side}" style="--w:${(Math.sqrt((d.usd || 0) / top) * 100).toFixed(0)}%">${usd(d.usd)}</td><td class="wide-only">${short(d.tokens)}</td><td>${s && byCap(x) ? money(d.price * s) : price(d.price)}</td><td>${d.you ? html`<b class="you">You</b>` : d.wallet ? solscan('account', d.wallet, phone.matches ? d.wallet.slice(0,4) : cut(d.wallet)) : DASH}${d.id && !d.you ? html` ${solscan('tx', d.id, icon('out'))}` : ''}</td></tr>`)}</tbody></table></div>${phone.matches && !ui.more && t.data.length > 10 ? html`<div class="more"><button class="btn small" data-a="tape-more">Show more trades</button></div>` : ''}`;
  },
  traders: () => { const t = tapes.get(now.pool); if (!t?.data) return t?.error ? nothing('No traders to show', t.error) : bones(6); const list = traders(t.data).slice(0, 40); return html`<div class="dock-tools"><small>Biggest traders in the last ${t.data.length} trades, not all time.</small></div><div class="scroll"><table class="tbl"><thead><tr><th>Trader</th><th>Bought</th><th>Sold</th><th>Net</th><th class="wide-only">Trades</th><th class="wide-only">Last</th></tr></thead><tbody>${list.map((w, i) => html`<tr data-k="${w.wallet}"><td>${solscan('account', w.wallet, cut(w.wallet))} <button class="mini" data-a="track" data-v="${w.wallet}">${icon('binoculars')}${phone.matches ? '' : 'Watch'}</button></td><td class="up">${money(w.buy)}</td><td class="down">${money(w.sell)}</td><td class="${tone(w.buy - w.sell)}">${money(w.buy - w.sell)}</td><td class="wide-only">${w.n}</td><td class="wide-only">${ago(w.last)}</td></tr>`)}</tbody></table></div>`; },
  holders: () => { const f = facts.get(current()?.mint); if (!f?.list) return f?.busy ? bones(6) : nothing('Holder list unavailable', (f?.errors?.rpc || 'The public Solana RPC did not answer') + (STANDALONE ? '. Public Solana endpoints often refuse websites, so this list comes and goes.' : '. A private RPC address on the server makes this dependable.')); const KIND = { pool: ['Pool', 'violet'], program: ['Program', 'violet'], burned: ['Burned', 'good'] }; return html`<div class="dock-tools"><small>The 20 largest accounts. "Program" means a contract owns it, such as a pool or a lock.</small></div><div class="scroll"><table class="tbl"><thead><tr><th>Holder</th><th>Share</th><th>Amount</th><th>Value</th></tr></thead><tbody>${f.list.map((h, i) => html`<tr data-k="${h.account}"><td>${i + 1}. ${solscan('account', h.owner || h.account, cut(h.owner || h.account))} ${KIND[h.kind] ? html`<span class="tag ${KIND[h.kind][1]}">${KIND[h.kind][0]}</span>` : ''}</td><td class="bar buy" style="--w:${Math.min(100, h.pct * 3).toFixed(0)}%">${h.pct.toFixed(2)}%</td><td>${short(h.amount)}</td><td>${money(h.amount * (current()?.price || 0))}</td></tr>`)}</tbody></table></div>`; },
  positions: () => phone.matches ? positionRows() : positionsTable(true), orders: () => ordersTable(engine.S.limits.filter(o => o.status === 'Working')), fills: () => fillsTable(engine.S.trades.filter(t => t.mint === current()?.mint), true)
};
const nothing = (title, text, button) => html`<div class="empty"><b>${title}</b>${text ? html`<p>${text}</p>` : ''}${button || ''}</div>`;
const bones = n => html`<div class="bones" aria-label="Loading">${Array.from({ length: n }, (_, i) => raw(`<div class="bone" style="width:${92 - i * 7 % 40}%"></div>`))}</div>`;
region('dock', ['trade'], () => {
  const S = engine.S, held = Object.keys(S.positions).length, open = S.limits.filter(o => o.status === 'Working').length, mine = S.trades.filter(t => t.mint === current()?.mint).length, tabs = [['trades', 'Trades'], ['positions', 'Positions', held], ['orders', 'Orders', open], ['fills','My fills',mine], ['holders','Holders'], ['traders','Top traders']];
  paint($('dock-tabs'), tabs.map(([v, l, n]) => html`<button data-a="dock" data-v="${v}" class="${ui.dock === v ? 'on' : ''}">${v==='trades'?icon('pulse'):''}${l}${n ? html` <small>${n}</small>` : ''}</button>`)); paint($('dock-body'), (DOCK[ui.dock] || DOCK.trades)());
});
act.dock = el => { ui.dock = el.dataset.v; redraw('dock'); $('dock-body').scrollTop = 0; }; act['tape-more'] = () => { ui.more = true; redraw('dock'); }; act.tape = el => { ui.tape = el.dataset.v; redraw('dock'); };
{ // drag the divider to give the chart or the tables more room
  const g = $('dock-grip'); let y0 = null, h0 = 0; const set = h => { prefs().dock = clamp(h, 120, Math.max(160, innerHeight - 380)); document.documentElement.style.setProperty('--dock', prefs().dock + 'px'); g.setAttribute('aria-valuenow', Math.round(prefs().dock)); };
  g.addEventListener('pointerdown', e => { y0 = e.clientY; h0 = $('dock').offsetHeight; g.setPointerCapture(e.pointerId); }); g.addEventListener('pointermove', e => { if (y0 !== null) set(h0 + y0 - e.clientY); }); g.addEventListener('pointerup', () => { y0 = null; save(); }); g.addEventListener('dblclick', () => { set(260); save(); });
  g.addEventListener('keydown', e => { const d = { ArrowUp: 24, ArrowDown: -24 }[e.key]; if (d) { e.preventDefault(); set(prefs().dock + d); save(); } });
}

/* ---------- phone: buy and sell bar, keypad sheet ---------- */
// One tap trades. The amounts are the four buy buttons from Preferences, and the pencil opens the full ticket for any other size.
region('tradebar', null, () => {
  const x = now.view === 'trade' && phone.matches && !Chart.replaying ? onScreen() : null, el = $('trade-bar'); el.hidden = !x; if (!x) return;
  const p = engine.S.positions[x.pool], P = prefs(), busy = sending.has(x.pool + 'buy') ? 'buy' : sending.has(x.pool + 'sell') ? 'sell' : '', off = busy ? raw('disabled') : '', value = p ? worthOf(p) : 0, pnl = value - (p?.cost || 0), last = tapes.get(x.pool)?.data?.[0];
  paint(el, html`<div class="tb-top">${p ? html`<button class="tb-hold" data-a="hold-look" aria-label="See your position"><span>You hold</span><b>${hide(usd(value))}</b><b class="${tone(pnl)}">${P.hideAmounts ? '' : gain(pnl) + ' '}(${pct(pnl / p.cost * 100)})</b></button>` : last && engine.S.trades.length ? html`<button class="tb-hold" data-a="tape-look" aria-label="See live trades"><i class="lamp ${DEMO ? 'sim' : ''}"></i><span>Last trade</span><b class="${last.side === 'buy' ? 'up' : 'down'}">${last.side === 'buy' ? 'Buy' : 'Sell'} ${usd(last.usd)}</b></button>` : html`<span class="tb-tip">${icon('lightning')}One tap buys</span>`}<button class="mobile-funds" data-a="purse" aria-label="Paper cash">${icon('wallet')}${hide(usd(engine.S.cash))}</button></div>
    <div class="tb-row ${busy === 'buy' ? 'busy' : ''}">${amounts().map((v, i) => html`<button class="b" data-a="instant-buy" data-v="${v}" data-k="b${i}" aria-label="Buy ${payText(v)} now" ${off}>${payText(v)}</button>`)}<button class="b tb-edit" data-a="ticket" data-v="buy" data-k="be" aria-label="Buy another amount or set a limit">${icon('edit')}</button></div>
    ${p?.dead ? html`<div class="tb-row one"><button class="s" data-a="write-off" data-p="${x.pool}">No liquidity left. Write it off</button></div>` : p ? html`<div class="tb-row ${busy === 'sell' ? 'busy' : ''}">${P.sells.map((v, i) => html`<button class="s" data-a="instant-sell" data-v="${v}" data-k="s${i}" aria-label="Sell ${v}% now" ${off}>${v === 100 ? 'All' : v + '%'}</button>`)}<button class="s tb-edit" data-a="ticket" data-v="sell" data-k="se" aria-label="Sell another amount or set a limit">${icon('edit')}</button></div>` : html`<div class="tb-row one"><button class="btn buy" data-a="ticket" data-v="buy">Buy ${x.symbol || ''}</button></div>`}`);
});
const glideTo = id => { if ($('chart-box').classList.contains('full')) act['chart-full'](); $(id).scrollIntoView({ behavior: calm.matches || prefs().reducedMotion ? 'auto' : 'smooth', block: 'center' }); };
act['hold-look'] = () => glideTo('hold'); act['tape-look'] = () => { act.dock({ dataset: { v: 'trades' } }); glideTo('dock'); };
act.ticket = el => { T.type = 'market'; ticketSheet(el.dataset.v); };
function ticketSheet(side, keep) { T.side = side; if (!keep) { T.field = 'amount'; if (side === 'sell') T.pct = '100'; T.fresh = true; } if (!T.amount) T.amount = String(quickAmount()); openSheet('ticket', phoneTicket, { look: 'ticket-sheet' }); }
function phoneTicket() {
  const p = orderPlan(), P = prefs(), buy = T.side === 'buy', x = onScreen() || {}, limit = T.type === 'limit', target = limit && T.field === 'target', value = target ? T.target : buy ? T.amount : T.pct, cap = byCap(x), set = target ? targetChips() : buy ? amounts() : P.sells, e = p.est;
  const sub = p.error && !p.blank ? html`<span class="down">${p.error}</span>` : target ? (num(p.move) ? pct(p.move) + ' from here' : 'Now ' + (cap ? money(x.cap) : priceText(x.price))) : e ? html`${buy ? short(e.quantity) + ' ' + x.symbol : usd(e.total) + ' after costs'}${Math.abs(e.moved) >= .05 ? html` · <span class="${tone(e.moved)}">moves price ${pct(e.moved)}</span>` : ''}` : limit && p.limit ? 'at ' + (cap ? money(p.limit * supplyOf(x)) + ' MC' : priceText(p.limit)) : raw('&nbsp;');
  return html`<div class="sheet-grab" aria-hidden="true"></div><header class="sheet-head">${coinPic(x, 30)}<div class="pt-name"><b>${x.symbol}</b><small>${cap ? money(x.cap) + ' MC' : price(x.price)}</small></div>${p.pos || !buy ? html`<div class="seg"><button data-a="side" data-v="buy" class="${buy ? 'on' : ''}">Buy</button><button data-a="side" data-v="sell" class="${buy ? '' : 'on'}">Sell</button></div>` : ''}<button class="ghost" data-a="close" aria-label="Close">${icon('x')}</button></header>
    <div class="pt">${limit ? html`<div class="seg pt-fields"><button data-a="field" data-v="amount" class="${target ? '' : 'on'}">${buy ? 'Spend ' + payText(readNumber(T.amount) || 0) : 'Sell ' + (T.pct || 0) + '%'}</button><button data-a="field" data-v="target" class="${target ? 'on' : ''}">${T.target ? 'At ' + (cap ? '$' + T.target : '$' + T.target) : 'Set target'}</button></div>` : ''}
      <output class="pt-amount wide ${String(value).length > 9 ? 'long' : ''}">${target || (buy && !payInSol()) ? '$' : ''}${value || '0'}${target ? (cap ? html`<small>MC</small>` : '') : buy ? (payInSol() ? html`<small>SOL</small>` : '') : '%'}</output><p class="pt-sub">${sub}</p>
      <div class="pt-chips">${set.map(v => target ? html`<button data-a="target" data-v="${v}">${v > 0 ? '+' : MINUS}${Math.abs(v)}%</button>` : html`<button data-a="fill" data-v="${v}" class="${readNumber(value) === v ? 'on' : ''}">${buy ? payText(v) : v === 100 ? 'All' : v + '%'}</button>`)}${!target && buy ? html`<button data-a="max-size">Max</button>` : ''}${!target && !buy && p.pos && initialsPct(p.pos) ? html`<button data-a="fill" data-v="${initialsPct(p.pos).toFixed(2)}">Initials</button>` : ''}</div>
      <div class="pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map(k => html`<button data-a="key" data-v="${k}" aria-label="${k === 'del' ? 'Delete' : k}">${k === 'del' ? icon('del') : k}</button>`)}</div>
      <div class="pt-opts"><button data-a="type" data-v="${limit ? 'market' : 'limit'}" class="${limit ? 'on' : ''}">${icon('target')}Limit</button>${buy ? html`<button data-a="exits-flip" class="${P.exits.on ? 'on' : ''}">${icon('shield')}Exits</button>` : ''}<button data-a="pay">${icon('coins')}${payInSol() ? 'SOL' : 'USD'}</button><button data-a="preset" data-v="${(P.preset + 1) % 3}">P${P.preset + 1} ${preset().slip >= 100 ? 'no limit' : preset().slip + '%'}</button></div>
      <button class="btn big ${buy ? 'buy' : 'sell'}" data-a="send" ${p.error || sending.has(now.pool + T.side) ? raw('disabled') : ''}>${goLabel(p)}</button>
      <p class="pt-foot">${e && buy ? html`<button class="link" data-a="scenarios">Scenarios</button> ` : ''}${p.fix >= 0 && p.error ? html`<button class="link" data-a="preset" data-v="${p.fix}">${P.presets[p.fix].slip >= 100 ? 'Allow any impact' : 'Allow up to ' + P.presets[p.fix].slip + '% impact'}</button>` : e ? 'Fees ' + usd(e.fee + e.network) + (!solReady() && preset().net ? ' excl. network' : '') + (buy ? ', cash after ' + hide(usd(engine.S.cash - e.total)) : ', average fill ' + (Math.abs(e.impact) < .01 ? 'at market' : pct((e.fp / e.price - 1) * 100))) : 'Paper cash ' + hide(usd(engine.S.cash))}</p></div>`;
}
Object.assign(act, {
  field: el => { T.field = el.dataset.v; redraw(); }, 'exits-flip': () => { const e = prefs().exits; e.on = !e.on && e.rules.length > 0; if (!e.on && !e.rules.length) return act['exits-edit'](); save(); redraw(); toast(e.on ? 'Auto exits on: ' + e.rules.map(ruleText).join('; ') : 'Auto exits off'); },
  key: el => { const k = T.type === 'limit' && T.field === 'target' ? 'target' : T.side === 'buy' ? 'amount' : 'pct', v = el.dataset.v; let s = T.fresh ? '' : String(T[k] || '').replace(/[KMB]$/i, m => { T.scale = m; return ''; }); if (k === 'target' && T.scale) s = String(readNumber(T[k]) || ''); T.scale = null; T.fresh = false; s = v === 'del' ? s.slice(0, -1) : v === '.' && s.includes('.') ? s : s.length > 12 ? s : s + v; if (/^0\d/.test(s)) s = s.slice(1); if (s === '.') s = '0.'; if (k === 'pct' && Number(s) > 100) s = '100'; T[k] = s; buzz(5); redraw('sheet'); }
});

/* ---------- alerts ---------- */
function addAlert(x, metric, value) { const nowAt = metric === 'cap' ? x.cap : x.price; engine.S.alerts.unshift({ id: Ledger.uid(), ...idOf(x), symbol: x.symbol, metric, when: value <= nowAt ? 'lte' : 'gte', value, created: Date.now(), hit: null }); engine.S.alerts.length = Math.min(engine.S.alerts.length, 100); save(); toast('Alert set for ' + x.symbol, { detail: (value <= nowAt ? 'When it falls to ' : 'When it reaches ') + (metric === 'cap' ? money(value) + ' market cap' : priceText(value)), icon: 'bell-on' }); redraw(); Chart.lines(); if (prefs().notify === false && !engine.S.askedNotify && typeof Notification !== 'undefined' && Notification.permission === 'default') { engine.S.askedNotify = true; toast('Want alerts while this tab is in the background?', { icon: 'bell', do: ['notify-on', 'Turn on'], ms: 10000 }); } }
let alertDraft = '';
function alertSheet(x) {
  alertDraft = ''; const cap = byCap(x); openSheet('alert', () => { const l = live(x); return sheetFrame('Alert for ' + x.symbol, html`<p class="mute">Now ${cap ? money(l.cap) + ' market cap' : priceText(l.price)}. Alerts run while MemeLab is open, even in a background tab.</p><label class="field"><span>${cap ? 'Market cap' : 'Price'}</span><input id="al-value" data-i="alert-value" inputmode="decimal" placeholder="${cap ? 'e.g. 1.5M' : priceText(l.price)}" value="${alertDraft}"></label><div class="pt-chips">${[-50, -25, -10, 10, 25, 50, 100].map(v => html`<button data-a="alert-chip" data-v="${v}">${v > 0 ? '+' : MINUS}${Math.abs(v)}%</button>`)}</div>`, html`<button class="btn main big" data-a="alert-save">Set alert</button>`); });
  inputs['alert-value'] = el => { alertDraft = el.value; }; act['alert-chip'] = el => { const l = live(x), v = (cap ? l.cap : l.price) * (1 + el.dataset.v / 100); alertDraft = cap ? short(v) : v.toFixed(14).replace(/0+$/, '').slice(0, 16); $('al-value').value = alertDraft; };
  act['alert-save'] = () => { const v = readNumber(alertDraft); if (!(v > 0)) return oops(Error('Enter a ' + (cap ? 'market cap, like 1.5M.' : 'price.'))); closeSheet(); addAlert(live(x), cap ? 'cap' : 'price', v); };
}
act['alert-new'] = () => { const x = current(); if (x?.price) alertSheet(x); };

/* ---------- instant trade panel ---------- */
// The same buttons sit at the top of the side column, or float over the chart where hotkeys work too.
function pads(x, keys) {
  const p = engine.S.positions[x.pool], P = prefs(), pnl = p ? worthOf(p) - p.cost : 0;
  return html`<p><span>Buy</span><span>Cash ${hide(usd(engine.S.cash))}</span></p><div class="four">${amounts().map((v, i) => html`<button class="b" data-a="instant-buy" data-v="${v}" title="Buy ${payText(v)} now" ${sending.has(x.pool + 'buy') ? raw('disabled') : ''}>${payText(v)}${keys ? html`<kbd>${'QWER'[i]}</kbd>` : ''}</button>`)}</div><p><span>Sell</span><span>${p ? html`${hide(money(worthOf(p)))} <b class="${tone(pnl)}">${P.hideAmounts ? '' : gain(pnl) + ' '}(${pct(pnl / p.cost * 100)})</b>` : 'No position'}</span></p><div class="four">${P.sells.map((v, i) => html`<button class="s" data-a="instant-sell" data-v="${v}" title="Sell ${v}% now" ${p && !p.dead && !sending.has(x.pool + 'sell') ? '' : raw('disabled')}>${v}%${keys ? html`<kbd>${'ASDF'[i]}</kbd>` : ''}</button>`)}</div>`;
}
region('instant', null, () => {
  const el = $('instant'), dock = $('quick'), P = prefs(), x = now.view === 'trade' && !phone.matches && !Chart.replaying ? onScreen() : null; el.hidden = !(x && P.instant); dock.hidden = !x || P.instant; if (!x) return;
  if (!P.instant) return paint(dock, html`<div class="row between"><h2>${icon('lightning')}Instant trade</h2><button class="ghost" data-a="instant" title="Float over the chart (I)" aria-label="Float over the chart">${icon('full')}</button></div>${pads(x)}`);
  if (!el.style.left) { const at = P.instantAt || [innerWidth - 640, innerHeight - 330]; el.style.left = clamp(at[0], 8, Math.max(8, innerWidth - 280)) + 'px'; el.style.top = clamp(at[1], 60, Math.max(60, innerHeight - 260)) + 'px'; }
  paint(el, html`<div class="instant-head">${coinPic(x, 20)}<b>${x.symbol} <span class="thin mute">${headline(x)}</span></b><button class="ghost" data-a="instant" title="Back to the side column (I)" aria-label="Back to the side column">${icon('unfull')}</button></div><div class="instant-body">${pads(x, P.hotkeys && device.kind === 'desktop')}</div>`);
});
Object.assign(act, { instant: () => { prefs().instant = !prefs().instant; save(); redraw(); }, 'instant-buy': el => { const x = current(); if (x) submit({ ...idOf(x), symbol: x.symbol, side: 'buy', usd: toUsd(Number(el.dataset.v)) }); }, 'instant-sell': el => { const x = current(); if (x && engine.S.positions[x.pool]) submit({ ...idOf(x), symbol: x.symbol, side: 'sell', pct: Number(el.dataset.v) }); } });
{ let from = null; const el = $('instant');
  el.addEventListener('pointerdown', e => { if (!e.target.closest('.instant-head') || e.target.closest('button')) return; const r = el.getBoundingClientRect(); from = [e.clientX - r.left, e.clientY - r.top]; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (!from) return; el.style.left = clamp(e.clientX - from[0], 4, innerWidth - el.offsetWidth - 4) + 'px'; el.style.top = clamp(e.clientY - from[1], 4, innerHeight - el.offsetHeight - 4) + 'px'; });
  const end = () => { if (!from) return; from = null; prefs().instantAt = [parseInt(el.style.left), parseInt(el.style.top)]; save(); }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); }
