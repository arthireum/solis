/* Finding coins: ribbon, side list, Discover, Trenches, search, and the live launch stream. */

const D = { mode: 'trending', meta: null, sort: null };            // Discover
const L3 = { lane: 'fresh', frozen: {}, born: [] };                // Trenches
const LANES = [['fresh', 'New', 'Just launched'], ['stretch', 'Final stretch', 'Launch curve at least half sold'], ['migrated', 'Migrated', 'Graduated to a real pool in the last 3 days']];
const winKey = () => Market.WINDOWS[prefs().win] || 'h1';
const chg = (x, k = winKey()) => x.tf?.[k]?.change;

/* ---------- shared pieces ---------- */
const spark = x => { // five known points: 24h, 6h, 1h and 5m ago, and now
  const p = [...['h24', 'h6', 'h1', 'm5'].map(k => num(chg(x, k)) && chg(x, k) > -99.9 ? 1 / (1 + chg(x, k) / 100) : null), 1], v = p.filter(num); if (v.length < 3) return raw('<svg class="spark" viewBox="0 0 56 22"></svg>');
  const lo = Math.min(...v), hi = Math.max(...v), d = p.map((q, i) => num(q) ? (2 + i * 13).toFixed(1) + ' ' + (19 - (q - lo) / (hi - lo || 1) * 16).toFixed(1) : null).filter(Boolean).join('L'); return raw(`<svg class="spark" viewBox="0 0 56 22" aria-hidden="true"><path d="M${d}"/></svg>`);
};
const zap = x => html`<button class="zap over" data-a="quick" data-p="${x.pool}" ${sending.has(x.pool + 'buy') ? raw('disabled') : ''} title="Buy ${payText(quickAmount())} now" aria-label="Quick buy ${payText(quickAmount())} of ${ticker(x)}">${icon('bolt')}${payText(quickAmount())}</button>`;
const holdersOf = x => { const f = factsOf(x); return f.jup?.holders ?? f.gecko?.holders ?? null; };
const quickField = () => html`<label class="field quick" title="Used by every quick buy button">${icon('bolt')}<span>Quick buy${payInSol() ? '' : ' $'}</span><input data-i="quick-amount" inputmode="decimal" value="${quickAmount()}" aria-label="Quick buy amount">${payInSol() ? html`<span>SOL</span>` : ''}</label>`;
// A phone shows the amount on a button that opens this sheet, where a thumb can pick one.
const quickChip = () => html`<button class="btn quick-chip" data-a="quick-size" aria-label="Quick buy size, now ${payText(quickAmount())}">${icon('bolt')}${payText(quickAmount())}</button>`;
act['quick-size'] = () => openSheet('quick', () => sheetFrame('Quick buy size', html`<p class="mute">Every lightning button buys this much with one tap.</p><div class="pt-chips">${amounts().map(v => html`<button data-a="quick-set" data-v="${v}" class="${quickAmount() === v ? 'on' : ''}">${payText(v)}</button>`)}</div>${quickField()}`, html`<button class="btn main big" data-a="close">Done</button>`));
act['quick-set'] = el => { prefs()[payInSol() ? 'quickSol' : 'quickBuy'] = Number(el.dataset.v); save(); redraw(); drawSheet(); };
inputs['quick-amount'] = el => { const v = readNumber(el.value); if (v > 0) { prefs()[payInSol() ? 'quickSol' : 'quickBuy'] = v; save(); redraw(); } };
const winSeg = () => html`<div class="seg tight">${Object.keys(Market.WINDOWS).map(w => html`<button data-a="win" data-v="${w}" class="${prefs().win === w ? 'on' : ''}">${w}</button>`)}</div>`;
act.win = el => { prefs().win = el.dataset.v; save(); redraw(); loadTrending(); if (now.view === 'discover') loadDiscover(); };

/* ---------- filters ---------- */
const FILTERS = [['minCap', 'Market cap over', '$'], ['maxCap', 'Market cap under', '$'], ['minLiq', 'Liquidity over', '$'], ['minVol', '24h volume over', '$'], ['minHolders', 'Holders over', ''], ['maxTop10', 'Top 10 hold under', '%'], ['maxDev', 'Creator holds under', '%'], ['maxAge', 'Younger than', 'h']];
const filterOf = name => (engine.S.filters || {})[name] || {}, filterCount = f => Object.values(f).filter(v => v !== '' && v !== null && v !== false && v !== undefined).length;
function passes(x, f) {
  const e = factsOf(x).jup || {}, over = (v, min) => !min || (num(v) && v >= min), under = (v, max) => !max || (num(v) && v <= max); if (engine.S.hidden[x.mint]) return false;
  return over(x.cap, f.minCap) && under(x.cap, f.maxCap) && over(x.liq, f.minLiq) && over(x.vol, f.minVol) && over(holdersOf(x), f.minHolders) && under(e.top10, f.maxTop10) && under(e.dev, f.maxDev) && under(x.created ? (Date.now() - x.created) / 36e5 : null, f.maxAge) && (!f.venue || venue(x) === f.venue) && (!f.links || !!x.links?.length) && (!f.revoked || (e.mint === 'disabled' && e.freeze === 'disabled'));
}
act.filter = el => {
  const name = el.dataset.v, d = { ...filterOf(name) }, title = { rail: 'Filter markets', discover: 'Filter coins', fresh: 'Filter New', stretch: 'Filter Final stretch', migrated: 'Filter Migrated' }[name];
  openSheet('filter', () => sheetFrame(title, html`<div class="two-col">${FILTERS.map(([k, l, u]) => html`<label class="label">${l}<span class="field">${u === '$' ? html`<span>$</span>` : ''}<input data-i="filter" data-k2="${k}" inputmode="decimal" value="${d[k] ? (u === '$' ? short(d[k]) : d[k]) : ''}" placeholder="Any">${u && u !== '$' ? html`<span>${u}</span>` : ''}</span></label>`)}</div><label class="label">Venue<span class="field"><select data-i="filter" data-k2="venue"><option value="">Any</option>${['Pump.fun', 'PumpSwap', 'Raydium', 'LaunchLab', 'Meteora', 'Orca'].map(v => html`<option ${d.venue === v ? raw('selected') : ''}>${v}</option>`)}</select></span></label><label class="switch"><input type="checkbox" data-i="filter" data-k2="links" ${d.links ? raw('checked') : ''}><span>Has a website or socials</span></label><label class="switch"><input type="checkbox" data-i="filter" data-k2="revoked" ${d.revoked ? raw('checked') : ''}><span>Mint and freeze authority revoked</span></label><p class="mute">Coins with an unknown value are left out when you filter on it.</p>`, html`<button class="btn" data-a="filter-clear">Clear</button><button class="btn main" data-a="filter-save">Show coins</button>`));
  inputs.filter = i => { const k = i.dataset.k2, v = i.type === 'checkbox' ? i.checked : k === 'venue' ? i.value : readNumber(i.value); if (v && !Number.isNaN(v)) d[k] = v; else delete d[k]; };
  act['filter-save'] = () => { engine.S.filters = { ...engine.S.filters, [name]: d }; save(); closeSheet(); redraw(); }; act['filter-clear'] = () => { for (const k of Object.keys(d)) delete d[k]; act['filter-save'](); };
};
function hideCoin(x) { engine.S.hidden[x.mint] = { symbol: x.symbol, at: Date.now() }; save(); redraw(); toast(ticker(x) + ' is hidden from lists', { icon: 'hide', do: ['unhide-last', 'Undo'] }); act['unhide-last'] = () => { delete engine.S.hidden[x.mint]; save(); redraw(); }; }

/* ---------- ribbon ---------- */
region('ribbon', null, () => {
  const S = engine.S, held = Object.values(S.positions), watch = Object.values(S.watch), el = $('ribbon'); el.hidden = phone.matches || !(held.length + watch.length); if (el.hidden) return;
  paint(el, html`${held.map(p => { const g = engine.ride(p.pool, p.mint).pct; return html`<a class="held" href="#t-${p.pool}" data-a="coin" data-p="${p.pool}" data-k="h${p.pool}" title="Your position">${coinPic(p, 18)}<b>${ticker(p)}</b><span class="${tone(g)}">${pct(g)}</span></a>`; })}${held.length && watch.length ? html`<hr data-k="gap">` : ''}${watch.map(w => { const x = live(w), k = winKey(); return html`<a href="#t-${x.pool}" data-a="coin" data-p="${x.pool}" data-k="w${x.pool}" title="On your watchlist">${coinPic(x, 18)}<b>${ticker(x)}</b><span class="mute">${capOf(x)}</span><span class="${ptone(chg(x, k))}">${pct(chg(x, k))}</span></a>`; })}`);
});

/* ---------- side list ---------- */
const RAIL = [['trending','Trending','fire'],['new','New','rocket'],['watch','Watchlist','star'],['held','Positions','pie']];
// Reuse the active chart for sparklines. No extra calls compete with the trade screen.
const trends = new Map();
function saveTrend(pool, rows) {
  trends.set(pool,rows.slice(-48).map(b => b[4]));
  if (trends.size > 80) trends.delete(trends.keys().next().value);
}
function railTrend(x,k) {
  const values = DEMO ? window.SolisPractice?.mini(x.pool) : trends.get(x.pool);
  const seen = samples.get(x.pool) || [];
  const recent = seen.slice(-50).map(row => row[1]);
  const points = values?.length > 2 ? [...values, x.price].filter(num) : recent.length > 5 && new Set(recent).size >= 3 ? recent : [];
  if (points.length < 3) return html`<span class="strip ${ptone(chg(x,k))}" title="Reported price changes at 24h, 6h, 1h and 5m">${spark(x)}</span>`;
  const lo = Math.min(...points), span = Math.max(...points) - lo;
  const d = points.map((p,i) => (i ? 'L' : 'M') + (i*66/(points.length-1)+1).toFixed(1) + ' ' + (span ? 25-22*(p-lo)/span : 14).toFixed(1)).join('');
  return html`<span class="strip ${ptone(chg(x,k))}" title="${values?.length > 2 ? 'Recent closing prices' : 'Observed quotes'}"><svg viewBox="0 0 68 30" aria-hidden="true"><path d="${d}L67 30H1Z" opacity=".11" fill="currentColor"/><path d="${d}" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
}
act['rail-options'] = el => openMenu([{head:'Sort by'},...[['rank','Feed order'],['change','Biggest gain'],['vol','24h volume'],['liq','Liquidity'],['cap','Market cap']].map(([v,text]) => ({text,icon:(ui.railSort || 'rank') === v ? 'check' : 'minus',run:() => {ui.railSort=v; redraw('rail');}})), '-', {text:'Filter markets',icon:'filter',run:()=>act.filter({dataset:{v:'rail'}})}, {text:'Quick buy size',icon:'bolt',run:act['quick-size']}],el.getBoundingClientRect());
act['rail-win'] = el => openMenu(Object.keys(Market.WINDOWS).map(w => ({text:w+' change',icon:prefs().win===w?'check':'minus',run:()=>act.win({dataset:{v:w}})})),el.getBoundingClientRect());
const railSource =  () => { const t = prefs().railTab, S = engine.S; return t === 'watch' ? Object.values(S.watch).map(live) : t === 'held' ? Object.values(S.positions).map(p => live({ ...p, tf: {} })) : (lists[t === 'new' ? 'fresh' : 'trending']?.data || []).map(live).filter(x => !S.hidden[x.mint]); };
// What a list prints matches the coin page, your own push included. Sorting and filters keep to the real numbers.
const capOf = x => money(engine.paper(x).cap);
const railRows = () => {
  const list = railSource().filter(x => ['held','watch'].includes(prefs().railTab) || passes(x,filterOf('rail')));
  const metric = x => ui.railSort === 'change' ? chg(x) : x[ui.railSort];
  return !ui.railSort || ui.railSort === 'rank' ? list : list.sort((a,b) => (metric(b) ?? -Infinity) - (metric(a) ?? -Infinity));
};
// Trades a minute, over the last five or since it launched. A coin everyone is trading right now gets a flame.
const HOT = 250, rateOf = x => { const t = x.tf?.m5; return t ? ((t.buys || 0) + (t.sells || 0)) / (x.created ? clamp((Date.now() - x.created) / 60000, 1, 5) : 5) : 0; };
const flame = (x, words) => { const n = rateOf(x); return n >= HOT ? html`<i class="hot" title="${count(n)} trades a minute">${icon('fire')}${words ? (n < 995 ? Math.round(n) : (n / 1000).toFixed(1) + 'K') + '/m' : ''}</i>` : ''; };
const worthCell = r => r ? html`<div class="vals"><b>${hide(lean(r.value))}</b><small class="${ptone(r.pct)}">${pct(r.pct)}</small></div>` : '';
region('rail', ['trade'], () => {
  if (phone.matches || !prefs().rail) return; const t = prefs().railTab, l = lists[t === 'new' ? 'fresh' : 'trending'] || {}, rows = railRows(), k = winKey();
  paint($('rail-top'), html`<div class="market-head row between"><h2>Markets</h2><div class="row">
    <button class="ghost ${filterCount(filterOf('rail')) || (ui.railSort && ui.railSort !== 'rank') ? 'on':''}" data-a="rail-options" title="Sort and filter" aria-label="Sort and filter">${icon('tune')}</button>
    <button class="ghost" data-a="find" title="Find a token" aria-label="Find a token">${icon('search')}</button></div></div>
    <div class="rail-tabs">${RAIL.map(([v,n,i])=>html`<button title="${n}" aria-label="${n}" data-a="rail-tab" data-v="${v}" class="${t===v?'on':''}">${icon(i)}${['new','trending'].includes(v) ? n : ''}</button>`)}</div>
    <div class="rail-cols"><span>Token</span><span>Trend</span>${t === 'held' ? html`<span class="end">Value / PnL</span>` : html`<button data-a="rail-win">MC / ${prefs().win} ${icon('down')}</button>`}</div>
    ${t==='trending' && /paid boosts/i.test(l.source || '') ? html`<small class="amber">Paid boosts · trending unavailable</small>` : ''}`);
  paint($('rail-list'), rows.length ? rows.map(x=>html`<div class="rrow ${x.pool===now.pool?'sel':''}" data-k="${x.pool}" data-row="${x.pool}">
    <a class="cover" href="#t-${x.pool}" data-a="coin" data-p="${x.pool}" aria-label="Open ${ticker(x)}"></a>
    ${coinPic(x,36,x.curve?.progress)}
    <div class="who"><b>${ticker(x)}</b><small>${x.created ? ago(x.created) : venue(x)} ${isWatched(x)?icon('star-on'):''}${flame(x, true)}</small></div>
    ${railTrend(x,k)}
    ${worthCell(t === 'held' && engine.ride(x.pool, x.mint)) || html`<div class="vals"><b>${capOf(x)}</b><small class="${ptone(chg(x,k))}">${pct(chg(x,k),2)}</small></div>`}${zap(x)}</div>`) : t === 'watch' ? nothing('Nothing watched yet', 'Press the star on any coin to keep it here.') : t === 'held' ? nothing('No open positions', 'Coins you buy show up here.') : l.data?.length ? nothing('No matches', 'Change the market filters to see more coins.',html`<button class="btn" data-a="filter" data-v="rail">Filters</button>`) : l.error ? nothing('List unavailable', l.error, html`<button class="btn small" data-a="again">Try again</button>`) : bones(9));
});
act['rail-tab'] = el => { prefs().railTab = el.dataset.v; save(); redraw('rail'); if (el.dataset.v === 'new') loadFresh(); }; act['rail-flip'] = () => { prefs().rail = !prefs().rail; save(); applyLook(); redraw(); };
act.again = () => { for (const t of tasks) t.next = 0; beat(); };

/* ---------- Discover ---------- */
const MODES = [['trending', 'Trending'], ['calls', 'Callouts'], ['top', 'Top volume'], ['new', 'New'], ['boosted', 'Boosted'], ['watch', 'Watchlist']];
const loadTrending = () => loadList('trending', () => Net.ask('discover', 'trending', prefs().win)).then(l => { if (!now.pool && l.data?.length && now.view === 'trade') {
    const rows = l.data.map(live).filter(x => !engine.S.hidden[x.mint]);
    const selected = (DEMO && rows.slice(0, 14).filter(x => x.price && x.liq >= 1e4 && Date.now() - x.created > 6 * 36e5).sort((a, b) => rateOf(b) - rateOf(a))[0]) || rows.find(x => x.price && Market.depth(x)?.usd >= 2500 && ![Market.WSOL, Market.USDC, Market.USDT].includes(x.mint)) || rows[0];
    if (selected) openCoin(selected, true);
  } else if (l.error) offerPractice(); return l; });
const loadFresh = () => loadList('fresh', () => Net.ask('discover', 'new', '1h'));
const discoverName = () => D.meta ? 'meta-' + D.meta : D.mode === 'trending' ? 'trending' : D.mode === 'new' ? 'fresh' : 'list-' + D.mode;
function loadDiscover() { if (D.meta) return loadList(discoverName(), () => Net.ask('meta', D.meta)); if (D.mode === 'trending') return loadTrending(); if (D.mode === 'new') return loadFresh(); if (D.mode !== 'watch' && D.mode !== 'calls') return loadList(discoverName(), () => Net.ask('discover', D.mode, prefs().win)); }
const COLS = [['cap', 'Market cap', x => x.cap], ['m5', '5m', x => chg(x, 'm5')], ['h1', '1h', x => chg(x, 'h1')], ['h6', '6h', x => chg(x, 'h6')], ['h24', '24h', x => chg(x, 'h24')], ['liq', 'Liquidity', x => x.liq], ['vol', 'Volume', x => x.tf?.[winKey()]?.vol], ['tx', 'Trades', x => (x.tf?.[winKey()]?.buys || 0) + (x.tf?.[winKey()]?.sells || 0)], ['holders', 'Holders', holdersOf]];
function discoverRows() {
  const list = (D.mode === 'watch' && !D.meta ? Object.values(engine.S.watch) : lists[discoverName()]?.data || []).map(live), f = filterOf('discover'), rows = list.filter(x => D.mode === 'watch' && !D.meta ? true : passes(x, f)), s = D.sort && COLS.find(c => c[0] === D.sort.key);
  if (s) rows.sort((a, b) => ((s[2](b) ?? -Infinity) - (s[2](a) ?? -Infinity)) * D.sort.dir); return { rows, dropped: list.length - rows.length };
}
region('discover', ['discover'], () => {
  const l = lists[discoverName()] || {}, f = filterCount(filterOf('discover')), metas = lists.metas?.data || [], { rows, dropped } = discoverRows(), k = winKey(), watching = D.mode === 'watch' && !D.meta, calls = D.mode === 'calls' && !D.meta;
  const filters = html`<button class="btn ${f ? 'main' : ''}" data-a="filter" data-v="discover" aria-label="Filters">${icon('filter')}${phone.matches ? f || '' : html`Filters${f ? ' ' + f : ''}`}</button>`;
  paint($('dc-bar'), html`<div class="page-head"><h1 class="desk">Discover</h1><div class="seg">${MODES.map(([v, n]) => html`<button data-a="mode" data-v="${v}" class="${!D.meta && D.mode === v ? 'on' : ''}">${n}</button>`)}</div>${calls ? '' : winSeg()}<span class="gap"></span>${!phone.matches ? quickField() : calls ? '' : quickChip()}${calls ? '' : filters}</div>`);
  paint($('dc-metas'), metas.length && !calls ? html`<div class="metas">${metas.slice(0, 14).map(m => html`<button data-a="meta" data-v="${m.slug}" class="${D.meta === m.slug ? 'on' : ''}" title="${m.about}">${m.icon ? html`<span>${m.icon}</span>` : ''}<b>${m.name}</b><span class="${ptone(m.change[k])}">${pct(m.change[k])}</span></button>`)}</div>` : '');
  if (calls) return paint($('dc-list'), Calls.board());
  const foot = html`<p class="source">${l.source ? (DEMO ? modeText(l.source, 'Solis') : l.source) + ', read ' + ago(l.at) + ' ago. ' : ''}${dropped ? dropped + ' coin' + (dropped > 1 ? 's' : '') + ' left out by your filters or hidden. ' : ''}${l.error && l.data ? 'Latest refresh failed: ' + l.error + '. ' : ''}${D.mode === 'boosted' && !D.meta ? 'Boosts are paid promotion, not a quality signal.' : ''}</p>`;
  if (!rows.length) return paint($('dc-list'), watching ? nothing('Your watchlist is empty', 'Press the star on any coin and it will be waiting here.') : l.data ? nothing('No coins match', 'Loosen the filters to see more.', html`<button class="btn" data-a="filter" data-v="discover">Edit filters</button>`) : l.error ? nothing('This list is unavailable', l.error, html`<button class="btn" data-a="again">Try again</button>`) : bones(12));
  if (phone.matches) return paint($('dc-list'), html`<div class="cards">${rows.map(x => coinRow(x, k))}</div>${foot}`);
  paint($('dc-list'), html`<table class="tbl big"><thead><tr><th>Coin</th><th style="text-align:left">Evidence</th>${COLS.map(([c, n]) => html`<th aria-sort="${D.sort?.key === c ? (D.sort.dir > 0 ? 'descending' : 'ascending') : 'none'}"><button data-a="sort" data-v="${c}" class="${D.sort?.key === c ? 'on' : ''}">${n}${D.sort?.key === c ? icon(D.sort.dir > 0 ? 'down' : 'up') : ''}</button></th>`)}<th><span class="sr">Actions</span></th></tr></thead><tbody>${rows.map(x => { const t = x.tf?.[k] || {}, n = (t.buys || 0) + (t.sells || 0); return html`<tr data-k="${x.pool}" data-row="${x.pool}"><td><div class="who">${starBtn(x)}${coinPic(x, 34, x.curve?.progress)}<div><a class="cover" href="#t-${x.pool}" data-a="coin" data-p="${x.pool}"><b>${ticker(x)}</b></a> <span class="mute">${coinName(x)}</span> ${flame(x, true)}<br><small>${ago(x.created)}, ${venue(x)}${x.boosts ? html` <span class="amber">boosted</span>` : ''}</small></div></div></td><td style="text-align:left">${litmus(x)}</td><td><b>${capOf(x)}</b></td>${['m5', 'h1', 'h6', 'h24'].map(c => html`<td class="${ptone(chg(x, c))}">${pct(chg(x, c))}</td>`)}<td>${x.stage === 'curve' ? html`<span class="mute">Curve</span>` : money(x.liq)}</td><td>${money(t.vol)}</td><td><div class="tx">${count(n)}<div class="split"><i style="width:${n ? (t.buys / n * 100).toFixed(0) : 50}%"></i><i></i></div></div></td><td>${count(holdersOf(x))}</td><td>${zap(x)}</td></tr>`; })}</tbody></table>${foot}`);
});
const coinRow = (x, k) => html`<div class="crow" data-k="${x.pool}" data-row="${x.pool}"><a class="cover" href="#t-${x.pool}" data-a="coin" data-p="${x.pool}" aria-label="Open ${ticker(x)}"></a>${coinPic(x, 42, x.curve?.progress)}<div class="who"><b>${ticker(x)}${flame(x)}</b><small>${x.created ? ago(x.created) : venue(x)} · ${money(x.tf?.[k]?.vol)} vol</small></div>${railTrend(x, k)}<div class="vals"><b>${capOf(x)}</b><small class="${ptone(chg(x, k))}">${pct(chg(x, k))}</small></div>${zap(x)}</div>`;
Object.assign(act, { mode: el => { D.mode = el.dataset.v; D.meta = null; D.sort = null; redraw(); loadDiscover(); }, meta: el => { D.meta = D.meta === el.dataset.v ? null : el.dataset.v; redraw(); loadDiscover(); }, sort: el => { const k = el.dataset.v; D.sort = D.sort?.key !== k ? { key: k, dir: 1 } : D.sort.dir === 1 ? { key: k, dir: -1 } : null; redraw('discover'); } });

/* ---------- Trenches ---------- */
const loadTrenches = () => loadList('trenches', () => Net.ask('trenches'));
function laneRows(name) {
  if (L3.frozen[name]) return L3.frozen[name].map(live).filter(x => !engine.S.hidden[x.mint]);
  const base = lists.trenches?.data?.[name] || [], seen = new Set(), t = Date.now(), fresh = name === 'fresh' ? L3.born.filter(x => t - x.created < 15 * 60000) : name === 'migrated' ? L3.grads || [] : [];
  let rows = [...fresh, ...base].filter(x => !seen.has(x.mint) && seen.add(x.mint)).map(live).filter(x => passes(x, filterOf(name)));
  // A coin can cross the halfway mark, or graduate, between list refreshes.
  if (name === 'stretch') rows = [...rows, ...(lists.trenches?.data?.fresh || []).map(live).filter(x => !seen.has(x.mint) && x.curve?.progress >= .5 && passes(x, filterOf(name)))].sort((a, b) => (b.curve?.progress || 0) - (a.curve?.progress || 0)); else if (name === 'fresh') rows = rows.filter(x => !(x.curve?.progress >= .5));
  return rows.slice(0, 40);
}
const launchCard = x => { const j = factsOf(x).jup || {}, w = x.tf?.h24 || {}, stat = (ic, v, warn, title) => html`<span class="${warn ? 'amber' : ''}" title="${title}">${icon(ic)}${v}</span>`; return html`<article class="lcard" data-k="${x.pool}" data-row="${x.pool}"><a class="cover" href="#t-${x.pool}" data-a="coin" data-p="${x.pool}" aria-label="Open ${ticker(x)}"></a>${coinPic(x, 48, x.curve?.progress)}<div class="lc-main"><div><b>${ticker(x)}</b> <span class="mute">${coinName(x)}</span></div><div class="lc-line"><span class="age">${ago(x.created)}</span>${flame(x, !phone.matches)}<span class="over">${linkIcons(x)}</span>${litmus(x)}</div><div class="lc-line stats">${stat('users', count(j.holders), false, 'Holders')}${stat('crown', num(j.top10) ? j.top10.toFixed(0) + '%' : DASH, j.top10 > 35, 'Held by the top 10')}${stat('chef', num(j.dev) ? j.dev.toFixed(j.dev < 10 ? 1 : 0) + '%' : DASH, j.dev > 10, 'Held by the creator')}</div></div><div class="lc-end"><b>${capOf(x)}</b><small>Vol ${money(w.vol)}</small>${x.stage === 'curve' ? html`<small>${x.curve ? (x.curve.progress * 100).toFixed(0) + '% sold' : 'On curve'}</small>` : html`<small class="${ptone(chg(x, 'h1'))}">${pct(chg(x, 'h1'))}</small>`}</div>${zap(x)}</article>`; };
region('trenches', ['trenches'], () => {
  const l = lists.trenches || {}, small = phone.matches;
  paint($('tr-bar'), html`<div class="page-head"><h1 class="desk">Trenches</h1>${small ? html`<div class="seg">${LANES.map(([v, n]) => html`<button data-a="lane" data-v="${v}" class="${L3.lane === v ? 'on' : ''}">${n}</button>`)}</div>` : html`<small class="mute inline">${Stream.on ? html`<i class="lamp"></i> New launches stream in live` : l.source ? (DEMO ? 'Updates live' : 'Refreshes every 30 seconds') : ''}</small>`}<span class="gap"></span>${small ? quickChip() : quickField()}${small ? html`<button class="btn" data-a="filter" data-v="${L3.lane}" aria-label="Filters">${icon('filter')}${filterCount(filterOf(L3.lane)) || ''}</button>` : ''}</div>`);
  paint($('tr-lanes'), LANES.filter(([v]) => !small || v === L3.lane).map(([v, n, about]) => { const rows = laneRows(v), f = filterCount(filterOf(v)); return html`<section class="lane" data-k="${v}" data-lane="${v}">${small ? '' : html`<header><h2>${n}</h2><small>${L3.frozen[v] ? 'Paused while you point here' : about}</small><span class="gap"></span><button class="ghost ${f ? 'on' : ''}" data-a="filter" data-v="${v}" aria-label="Filter ${n}">${icon('filter')}</button></header>`}<div class="lane-list">${rows.length ? rows.map(launchCard) : l.data ? nothing('Nothing here right now', f ? 'Your filters may be hiding coins.' : 'New coins will drop in as they appear.') : l.error ? nothing('Launch feeds are unavailable', l.error, html`<button class="btn small" data-a="again">Try again</button>`) : bones(7)}</div></section>`; }));
});
act.lane = el => { L3.lane = el.dataset.v; redraw('trenches'); scrollTo(0, 0); };
// Rows stop moving under the pointer, so you never buy the wrong coin.
$('tr-lanes').addEventListener('pointerover', e => { const n = e.pointerType === 'mouse' && e.target.closest('[data-lane]')?.dataset.lane; if (!n || L3.frozen[n]) return; const rows = laneRows(n); L3.frozen = rows.length ? { [n]: rows } : {}; redraw('trenches'); });
$('tr-lanes').addEventListener('pointerleave', () => { L3.frozen = {}; redraw('trenches'); });

/* ---------- live launches ---------- */
// PumpPortal's free stream announces every pump.fun launch and graduation as it happens.
const Stream = (() => {
  let ws = null, tries = 0, timer = null, births = false, mint = null; const st = { on: false };
  // The coin on screen, while it is still on a pump.fun curve: its trades are streamed one by one.
  const target = () => { const x = now.view === 'trade' && current(); return x?.stage === 'curve' && /^pump-?fun$/.test(x.dex || '') ? x.mint : null; };
  const wanted = () => prefs().stream && !DEMO && !document.hidden && typeof WebSocket !== 'undefined' && (now.view === 'trenches' || !!target());
  function born(m) {
    const vTok = Number(m.vTokensInBondingCurve), vSol = Number(m.vSolInBondingCurve); if (!Market.isAddr(m.mint) || !Market.isAddr(m.bondingCurveKey) || !(vTok > 0) || !(vSol > 0) || !num(sol.price)) return;
    const native = vSol / vTok, standard = Math.abs(vTok * vSol / Market.PUMP.k - 1) < .02, t = Date.now(), cap = Number(m.marketCapSol) * sol.price || (standard ? native * 1e9 * sol.price : null);
    const x = { pool: m.bondingCurveKey, mint: m.mint, symbol: String(m.symbol || '?').slice(0, 24), name: String(m.name || '').slice(0, 60), dex: 'pumpfun', stage: 'curve', quote: 'SOL', quoteMint: Market.WSOL, price: native * sol.price, priceNative: native, liq: null, cap, capType: 'FDV', supply: cap ? cap / (native * sol.price) : null, tf: {}, vol: null, created: t, links: [], icon: null, boosts: null, source: 'PumpPortal', curve: { vTok, progress: standard ? clamp((Market.PUMP.tokens - vTok) / Market.PUMP.forSale, 0, 1) : null, src: 'stream' } };
    x.at = t; ingest(x, t); L3.born.unshift(x); L3.born.length = Math.min(L3.born.length, 60); redraw('trenches');
  }
  async function moved(m) { if (!Market.isAddr(m.mint)) return; await wait(4000); try { const r = await Net.ask('pools', m.mint), x = r.data.find(p => p.stage === 'pool' && p.liq > 0); if (x) { x.at = r.at; ingest(x, r.at); L3.grads = [x, ...(L3.grads || [])].slice(0, 30); redraw('trenches'); enrichRows([x]); } } catch { /* it will arrive with the next list */ } }
  function traded(m) { const x = current(); if (x?.mint === m.mint && now.view === 'trade') Feed.told(x, m); }
  // Ask for exactly what the screen in front of you needs, and stop what it no longer does.
  function tune() {
    if (ws?.readyState !== 1) return; const send = (method, keys) => ws.send(JSON.stringify(keys ? { method, keys } : { method })), lists = now.view === 'trenches', m = target();
    if (lists !== births) { for (const what of ['NewToken', 'Migration']) send((lists ? 'subscribe' : 'unsubscribe') + what); births = lists; }
    if (m !== mint) { if (mint) send('unsubscribeTokenTrade', [mint]); if (m) send('subscribeTokenTrade', [m]); mint = m; }
  }
  function open() {
    if (ws || !wanted()) return; try { ws = new WebSocket('wss://pumpportal.fun/api/data'); } catch { return; } births = false; mint = null;
    ws.onopen = () => { tries = 0; st.on = true; tune(); redraw('trenches', 'status'); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.txType === 'create') born(m); else if (m.txType === 'migrate' || m.txType === 'migration') moved(m); else if (m.txType === 'buy' || m.txType === 'sell') traded(m); };
    ws.onclose = () => { ws = null; st.on = false; redraw('trenches', 'status'); if (wanted() && tries < 6) { clearTimeout(timer); timer = setTimeout(open, Math.min(60000, 2000 * 2 ** tries++)); } }; ws.onerror = () => {};
  }
  return Object.assign(st, { sync() { if (wanted()) { open(); tune(); } else if (ws) { ws.onclose = null; ws.close(); ws = null; st.on = false; } } });
})();

/* ---------- search ---------- */
const P5 = { q: '', hits: null, at: 0, busy: false, error: null, pick: 0 };
const COMMANDS = () => [['Go to Trenches', 'rocket', () => go('trenches')], ['Go to Discover', 'compass', () => go('discover')], ['Callouts: who is calling what', 'mega', () => act.callouts()], ['Go to Portfolio', 'pie', () => go('portfolio')], ['Go to Activity', 'receipt', () => go('activity')], ['Look up public activity', 'binoculars', () => go('trackers')], ['Preferences', 'tune', () => go('prefs')], ...(phone.matches ? [] : [[prefs().instant ? 'Put instant trade back in the side column' : 'Float instant trade over the chart', 'bolt', act.instant]]), ['Admin panel', 'tune', () => act.admin(), 'only when asked for'], [(prefs().exits.on ? 'Turn off' : 'Turn on') + ' auto TP/SL', 'shield', act['exits-flip']], ['How to read the trading screen', 'info', () => act.guide()], [(prefs().sound ? 'Mute' : 'Unmute') + ' sounds', 'sound', act.sound], ...(phone.matches ? [] : [['Keyboard shortcuts', 'keys', act.keys]]), ['Download a backup', 'save', () => act.backup()]];
const paletteRows = () => { const q = P5.q.trim().toLowerCase(); if (!q) return [...engine.S.recent.map(x => ({ coin: live(x) })), ...COMMANDS().slice(0, 4).map(c => ({ cmd: c }))]; return [...(P5.hits || []).slice(0, 24).map(x => ({ coin: live(x) })), ...COMMANDS().filter(c => c[0].toLowerCase().includes(q) && (!c[3] || q.length > 2)).map(c => ({ cmd: c }))]; };
act.find = () => { closeSheet(); Object.assign(P5, { q: '', hits: null, error: null, pick: 0 }); drawPalette(); const d = $('palette'); if (!d.open) d.showModal(); $('pal-q').value = ''; $('pal-q').focus(); };
const closePalette = () => { if ($('palette').open) $('palette').close(); };
$('palette').addEventListener('click', e => { if (e.target === $('palette')) closePalette(); });
region('palette', null, () => { if ($('palette').open) drawPalette(); });
function drawPalette() {
  const rows = paletteRows(); P5.pick = clamp(P5.pick, 0, Math.max(0, rows.length - 1)); let head = '';
  paint($('palette-in'), html`<div class="palette-top">${icon('search')}<input id="pal-q" data-i="find" class="${display.privacy && !P5.q.startsWith('#') ? 'private-search' : ''}" placeholder="${display.privacy ? 'Private ID, ticker or address' : 'Name, ticker or address'}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="Search coins" value="${P5.q}">${P5.busy ? raw('<span class="spin"></span>') : ''}<button class="ghost" data-a="find-close" aria-label="Close">${icon('x')}</button></div><div class="palette-list">${rows.map((r, i) => { const h = r.cmd ? 'Shortcuts' : P5.q.trim() ? 'Coins' : 'Recently opened', show = h !== head ? html`<p>${h}</p>` : ''; head = h; if (r.cmd) return html`${show}<button class="hit ${i === P5.pick ? 'on' : ''}" data-a="pick" data-n="${i}">${icon(r.cmd[1])}<div><b>${r.cmd[0]}</b></div></button>`; const x = r.coin; return html`${show}<button class="hit ${i === P5.pick ? 'on' : ''}" data-a="pick" data-n="${i}">${coinPic(x, 34)}<div><b>${ticker(x)}</b><small>${display.privacy ? venue(x) : coinName(x) + ' ' + cut(x.mint)}</small></div><div>${num(x.cap) ? html`<b>${capOf(x)}</b>` : ''}<small>${x.stage === 'curve' ? 'On launch curve' : num(x.liq) ? money(x.liq) + ' liquidity' : ''}</small></div></button>`; })}${P5.error ? nothing('Search failed', P5.error) : P5.q.trim() && P5.hits && !P5.hits.length && !P5.busy ? nothing('No Solana coin found', Market.isAddr(P5.q.trim()) ? 'DEX Screener has no pool for this address yet.' : 'Check the spelling, or paste the full address.') : ''}</div>`);
}
let findRun = 0; const runFind = debounce(async () => { const q = P5.q.trim(), me = ++findRun; if (!q) { P5.hits = null; P5.busy = false; return drawPalette(); } if (/…|\.\.\./.test(q)) { P5.error = 'That address is shortened. Paste the full one.'; P5.busy = false; return drawPalette(); } P5.busy = true; drawPalette(); try { const ids = display.privacy && q.startsWith('#') ? [...Q.values()].filter(x => alias(x).startsWith(q.toUpperCase())) : null;
    const r = ids ? {data:ids} : await Net.ask('search', q); if (me !== findRun) return; if (!ids) for (const x of r.data) { x.at = r.at; ingest(x, r.at); } const own = new Set(); P5.hits = r.data.filter(x => !own.has(x.mint) && own.add(x.mint)); P5.error = null; } catch (e) { if (me === findRun) { P5.error = e.message; P5.hits = null; } } if (me === findRun) { P5.busy = false; P5.pick = 0; drawPalette(); } }, 220);
inputs.find = el => { findRun++; P5.hits = null; P5.q = el.value; P5.error = null; P5.pick = 0; drawPalette(); runFind(); };
act.pick = el => { const r = paletteRows()[el.dataset.n]; closePalette(); if (r?.cmd) r.cmd[2](el); else if (r?.coin) openCoin(r.coin); }; act['find-close'] = closePalette;
$('palette').addEventListener('keydown', e => { const n = paletteRows().length; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); P5.pick = (P5.pick + (e.key === 'ArrowDown' ? 1 : n - 1)) % Math.max(1, n); drawPalette(); $('palette-in').querySelector('.hit.on')?.scrollIntoView({ block: 'nearest' }); } else if (e.key === 'Enter' && e.target.id === 'pal-q') { e.preventDefault(); $('palette-in').querySelector('.hit.on')?.click(); } });

/* ---------- press and hold, or right-click, on any row ---------- */
function rowMenu(pool, at) { const x = Q.get(pool) || engine.S.watch[pool]; if (!x) return; const p = engine.S.positions[pool]; openMenu([{ head: ticker(x) }, { text: 'Buy ' + payText(quickAmount()), icon: 'bolt', tone: 'buy', run: () => quickBuy(x) }, p && { text: 'Sell all', icon: 'minus', tone: 'sell', run: () => submit({ ...idOf(p), symbol: p.symbol, side: 'sell', pct: 100 }) }, { text: isWatched(x) ? 'Stop watching' : 'Watch', icon: 'star', run: () => act.watch({ dataset: { p: pool } }) }, { text: 'Set an alert', icon: 'bell', run: () => alertSheet(live(x)) }, { text: 'Copy address', icon: 'copy', run: () => copy(x.mint, 'Address copied') }, { text: 'Hide this coin', icon: 'hide', run: () => hideCoin(x) }].filter(Boolean), at); }
{ let t = null, from = null, held = false; const stop = () => { clearTimeout(t); t = null; };
  document.addEventListener('contextmenu', e => { const r = e.target.closest('[data-row]'); if (!r) return; e.preventDefault(); if (!held) rowMenu(r.dataset.row, { x: e.clientX, y: e.clientY }); });
  document.addEventListener('pointerdown', e => { held = false; const r = e.pointerType !== 'mouse' && e.target.closest('[data-row]'); if (!r) return; from = [e.clientX, e.clientY]; t = setTimeout(() => { held = true; buzz(14); rowMenu(r.dataset.row, { x: from[0], y: from[1] }); }, 460); });
  document.addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9) stop(); }); document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop);
  document.addEventListener('click', e => { if (held) { held = false; if (e.target.closest('[data-row]')) { e.preventDefault(); e.stopPropagation(); } } }, true); }
