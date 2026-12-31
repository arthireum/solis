/* Start-up: header, status line, keyboard, refresh jobs. */

const marketButton = () => html`<button class="market-mode ${DEMO ? 'sim' : ''}" data-a="market-mode" aria-label="Choose market data" title="Choose market data">
  ${DEMO ? icon(modeText('prompt', 'chartbars')) : html`<i class="lamp ${feedState()[0]}"></i>`}${DEMO ? modeText('Demo market', 'Markets') : 'Live market'}${icon('down')}</button>`;
act['market-mode'] = () => openSheet('market-mode', () => sheetFrame('Market data', html`
  <p>${modeText('All orders use paper funds. ', '')}Each market keeps a separate portfolio on this device.</p>
  <div class="list-menu">
  ${DEMO_ONLY ? html`<p class="mute">Open the hosted terminal to access live markets.</p>` : html`<button data-a="use-live">${icon('pulse')}<b>Live market ${!DEMO ? '· selected' : ''}</b><small>Real Solana prices. Trading pauses while a price is out of date.</small></button>`}
  <button data-a="use-practice">${icon(modeText('prompt','chartbars'))}<b>${modeText('Demo market', 'Solis market')} ${DEMO ? '· selected' : ''}</b><small>${modeText('Simulated tokens, trades and prices. Works offline.', 'Local price feed. Works offline.')}</small></button>
  <button data-a="feeds">${icon('plug')}<b>Data sources</b><small>Check availability and refresh quotes.</small></button>
  </div>${displayOptions()}`));
act['use-live'] = () => DEMO ? switchMarket('live') : (closeSheet(),act.again());
act['use-practice'] = () => DEMO ? closeSheet() : switchMarket('practice');
region('top', null, () => {
  const m = engine.metrics(), n = unread();
  paint($('top-end'), html`${marketButton()}
    <button class="ghost phone-only" data-a="find" aria-label="Search coins">${icon('search')}</button>
    <button class="ghost desk-only" data-a="sound" aria-label="Sound" aria-pressed="${String(prefs().sound)}" title="${prefs().sound ? 'Mute sounds' : 'Enable sounds'}">${icon(prefs().sound ? 'sound' : 'mute')}</button>
    <button class="ghost dot" data-a="bell" ${n ? html`data-n="${Math.min(99, n)}"` : ''} aria-label="Alerts and events" title="Alerts and events">${icon(n ? 'bell-on' : 'bell')}</button>
    <a class="ghost desk-only" href="#prefs" aria-label="Preferences" title="Preferences">${icon('gear')}</a>
    <button class="purse" data-a="purse" aria-label="${modeText('Paper portfolio', 'Portfolio')}" title="${modeText('Paper portfolio', 'Portfolio')}">${icon('wallet')}<b>${hide(usd(m.equity))}</b>${icon('down')}</button>`);
});
function feedState() {
  if (DEMO) return ['sim', modeText('Simulated data', 'Solis feed')];
  if (!navigator.onLine) return ['bad','Offline'];
  const x = current();
  if (now.view === 'trade' && x?.at && Date.now() - x.at > Ledger.FRESH_MS) return ['bad', 'Quote ' + ago(x.at) + ' old'];
  if (now.view === 'trade' && !x?.price) return lists.trending?.error ? ['bad', 'Feed unavailable'] : ['idle', 'Connecting'];
  if (now.view === 'trade' && x?.at) return ['', 'Live · ' + ago(x.at) + ' ago'];
  const healthy = [...Q.values()].some(q => q.price && Date.now() - q.at <= Ledger.FRESH_MS);
  return healthy ? ['', 'Live quotes'] : ['idle', 'Check feeds'];
}
region('status', null, () => {
  if (phone.matches) return; const p = prefs(), [lamp, words] = feedState();
  paint($('status'), html`<button data-a="feeds" title="Data sources"><i class="lamp ${lamp}"></i>${words}</button>
    <span class="sol-price">${icon('sol')} SOL <b>${solReady() ? usd(sol.price) : DASH}</b><span class="${tone(solReady() ? sol.change : null)}">${solReady() ? pct(sol.change) : ''}</span></span>
    ${DEMO && !DEMO_ONLY && !display.april ? html`<button data-a="use-live" class="retry-mode">${icon('refresh')}${mode === 'offline' ? 'Retry live feed' : 'Use live feed'}</button>` : ''}
    <span class="gap"></span>
    <button data-a="instant" class="${p.instant ? 'on' : ''}" title="Float instant trade over the chart (I)">${icon('bolt')}Instant trade</button>
    <button data-a="exits-flip" class="${p.exits.on ? 'on' : ''}" title="Adds your take profit and stop loss to every new buy">${icon('shield')}Auto TP/SL ${p.exits.on ? 'on' : 'off'}</button>
    ${now.view === 'trade' ? html`<button data-a="rail-flip" class="rail-btn" aria-label="Toggle markets" title="Show or hide markets">${icon('rail')}</button>` : ''}
    <button data-a="guide" title="What every line, mark and number means">${icon('info')}Guide</button>
    <button data-a="keys" title="Keyboard shortcuts (?)">${icon('keys')}Shortcuts</button>
    <span class="clock-readout">${clockText(Date.now())}</span>`);
});
act.feeds = () => openSheet('feeds', () => sheetFrame('Data sources', html`<p class="mute">${DEMO ? modeText('You are using simulated coins and prices. This portfolio is separate from the live market.', 'Solis generates prices on this device. Your live market portfolio is separate.') : 'Quotes expire after 35 seconds. Orders wait for a fresh price and known liquidity.'}</p><div>${Object.entries(Net.health).map(([n, h]) => html`<div class="kv feed"><span><i class="lamp ${h.ok ? '' : 'bad'}"></i>${n === 'Practice market' ? modeText(n, 'Solis feed') : n}</span><span>${h.ok ? (num(h.ms) ? h.ms + ' ms, ' : '') + ago(h.at) + ' ago' : html`<span class="down">${h.why}</span>`}</span></div>`)}${DEMO ? '' : html`<div class="kv feed"><span><i class="lamp ${Stream.on ? '' : 'idle'}"></i>PumpPortal launch stream</span><span>${Stream.on ? 'Connected' : now.view === 'trenches' && prefs().stream ? 'Connecting' : 'Runs on Trenches'}</span></div>`}</div>`, html`<button class="btn" data-a="again">${icon('refresh')}Refresh everything now</button>`));

/* ---------- banner ---------- */
region('banner', null, () => {
  const el = $('banner');
  const failed = !DEMO && ((!navigator.onLine) || (now.view === 'trade' && !current()?.price && lists.trending?.error));
  el.hidden = !failed;
  if (failed) paint(el, html`<span>Live prices unavailable. Trading needs a fresh price.</span><button class="link" data-a="again">Retry</button><button class="link" data-a="use-practice">${modeText('Demo market', 'Solis market')}</button>`);
});
addEventListener('online', () => { for (const t of tasks) t.next = 0; redraw(); beat(); }); addEventListener('offline', () => redraw());

/* ---------- keyboard ---------- */
const KEYS = [['/', 'Search for a coin'], ['1 to 7', 'Switch screens'], ['B or S', 'Buy or sell side of the ticket'], ['J and K', 'Next or previous coin in the list'], ['[ and ]', 'Shorter or longer candles'], ['L', 'Watch this coin'], ['M', 'Market cap or price'], ['F', 'Full screen chart'], ['P', 'Next order preset'], ['I', 'Float instant trade over the chart'], ['U', 'Admin panel'], ['Q W E R', 'Instant buy, amounts 1 to 4', 1], ['A S D F', 'Instant sell, amounts 1 to 4', 1], ['Z', 'Sell initials: get back what you put in', 1], ['?', 'Show this list']];
act.keys = () => openSheet('keys', () => sheetFrame('Keyboard shortcuts', html`<div class="keys">${KEYS.map(([k, d, armed]) => html`<div class="kv"><span>${d}${armed ? html`<small>Only while instant trade floats over the chart</small>` : ''}</span><span>${k.split(' ').map(w => /^(to|or|and)$/.test(w) ? w + ' ' : html`<kbd>${w}</kbd> `)}</span></div>`)}</div>${prefs().hotkeys ? '' : html`<p class="why">Shortcuts are switched off in Preferences.</p>`}`));
addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return act.find(); }
  if (e.key === 'Escape') { if (!$('menu').hidden) return closeMenu(); if (document.querySelector('dialog[open]')) return; if (Admin.picking) return act['admin-unpick'](); if ($('chart-box').classList.contains('full')) return act['chart-full'](); if (Admin.open) act.admin(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !prefs().hotkeys || phone.matches || document.querySelector('dialog[open]') || e.target.closest('input,textarea,select,[contenteditable]')) return;
  const k = e.key.toLowerCase(), trade = now.view === 'trade', x = trade && current(), run = f => { e.preventDefault(); f(); };
  if (k === '/') return run(act.find); if (k === '?') return run(act.keys); const n = Number(k); if (n >= 1 && n <= 7) return run(() => go(VIEWS[n - 1]));
  if (trade && x && prefs().instant && !Chart.replaying) { const b = 'qwer'.indexOf(k), s = 'asdf'.indexOf(k); if (b >= 0) return run(() => act['instant-buy']({ dataset: { v: amounts()[b] } })); if (s >= 0) return run(() => act['instant-sell']({ dataset: { v: prefs().sells[s] } })); if (k === 'z') return run(() => act.initials({ dataset: { p: x.pool } })); }
  if (k === 'i') return run(act.instant); if (k === 'u') return run(act.admin); if (k === 'p') return run(() => act.preset({ dataset: { v: (prefs().preset + 1) % 3 } })); if (!trade) return;
  if (k === 'b' || k === 's') return run(() => { act.side({ dataset: { v: k === 'b' ? 'buy' : 'sell' } }); setTimeout(() => $('t-amount')?.select(), 20); }); if (k === 'l' && x) return run(() => act.watch({ dataset: { p: x.pool } })); if (k === 'm') return run(act.unit); if (k === 'f') return run(act['chart-full']);
  if (k === '[' || k === ']') return run(() => { const f = Object.keys(SIZES), i = f.indexOf(frameNow()) + (k === ']' ? 1 : -1); if (f[i]) act.frame({ dataset: { v: f[i] } }); });
  if (k === 'j' || k === 'k') return run(() => { const l = railRows(), i = l.findIndex(r => r.pool === now.pool), t = l[(i + (k === 'j' ? 1 : -1) + l.length) % l.length]; if (t) { openCoin(t); $('rail-list').querySelector(`[data-k="${t.pool}"]`)?.scrollIntoView({ block: 'nearest' }); } });
});

/* ---------- pull down to refresh, on phones ---------- */
{ let y0 = null, by = 0; const dot = document.createElement('div'); dot.className = 'pull'; dot.innerHTML = show(icon('refresh')); document.body.append(dot);
  addEventListener('touchstart', e => { y0 = phone.matches && scrollY <= 0 && !document.querySelector('dialog[open]') && !e.target.closest('.chart-stage,.pf-chart,.seg,.scroll') ? e.touches[0].clientY : null; by = 0; }, { passive: true });
  addEventListener('touchmove', e => { if (y0 === null) return; by = Math.max(0, e.touches[0].clientY - y0); if (scrollY > 0) { y0 = null; by = 0; } dot.style.transform = `translate(-50%, ${Math.min(74, by * .45)}px) rotate(${by * 1.6}deg)`; dot.classList.toggle('ready', by > 120); }, { passive: true });
  addEventListener('touchend', () => { if (y0 === null) return; y0 = null; if (by > 120) { buzz(10); dot.classList.add('go'); for (const t of tasks) t.next = 0; beat(); setTimeout(() => { dot.classList.remove('go', 'ready'); dot.style.transform = ''; }, 900); } else { dot.classList.remove('ready'); dot.style.transform = ''; } }); }

/* ---------- install ---------- */
let installer = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
{ const base = act.more; act.more = el => { base(el); if (installed) return; const was = sheet.view; sheet.view = () => { const s = was(); return raw(s.s.replace('</div></div>', '</div>' + show(html`<button class="btn" data-a="install">${icon('save')}Add Solis to your Home Screen</button>`) + '</div>')); }; drawSheet(); }; }
act.install = async () => { if (installer) { installer.prompt(); installer = null; return; } const ios = /iphone|ipad|ipod/i.test(navigator.userAgent); openSheet('install', () => sheetFrame('Add to your Home Screen', html`<p>${ios ? 'In Safari, tap the Share button, then "Add to Home Screen". Solis opens full screen, like an app.' : 'Open your browser menu and choose "Install app" or "Add to Home screen". Solis opens full screen, like an app.'}</p>`)); };

/* ---------- refresh jobs ---------- */
const view = (...v) => v.includes(now.view), jobs = (seconds, views, when, run) => Object.assign(every(seconds, () => view(...views) && when(), run), { view: true });
const rowsOnScreen = () => (view('trade') && !phone.matches ? railRows() : view('discover') ? discoverRows().rows : view('trenches') ? LANES.flatMap(l => laneRows(l[0]).slice(0, 22)) : view('portfolio') && phone.matches ? (lists.trending?.data || []).slice(0, 6) : []).slice(0, 60);
every(DEMO ? 1 : 4, () => mustWatch().length > 0, () => DEMO ? readDemo(mustWatch()) : refreshQuotes(mustWatch()), true);
jobs(DEMO ? 4 : 2, ['trade'], () => !!now.pool, () => refreshQuotes([{ pool: now.pool, mint: current()?.mint }], false, 'pulse')); // the coin on screen, as often as its provider allows
every(DEMO ? 1.5 : 9, () => rowsOnScreen().length + Object.keys(engine.S.watch).length > 0, () => (DEMO ? readDemo : refreshQuotes)([...(phone.matches ? [] : Object.values(engine.S.watch)), ...rowsOnScreen()].map(idOf)));
every(30, () => true, async () => { const r = await Net.ask('sol'); Object.assign(sol, r.data, { at: r.at }); redraw(); });
// A list never reshuffles under the pointer.
const aimed = () => canHover.matches && !!document.querySelector('#rail-list:hover, #dc-list:hover');
jobs(DEMO ? 15 : 48, ['trade', 'discover', 'portfolio'], () => !(DEMO && aimed()) && (view('discover') ? D.mode === 'trending' && !D.meta : true), loadTrending);
jobs(DEMO ? 8 : 20, ['trade', 'discover'], () => !(DEMO && aimed()) && (view('trade') ? prefs().railTab === 'new' : D.mode === 'new' && !D.meta), loadFresh);
jobs(DEMO ? 15 : 40, ['discover'], () => !(DEMO && aimed()) && (!!D.meta || D.mode === 'top' || D.mode === 'boosted'), loadDiscover);
jobs(150, ['discover'], () => true, () => loadList('metas', () => Net.ask('metas')));
jobs(DEMO ? 6 : 30, ['trenches'], () => true, loadTrenches);
jobs(3, ['trade'], () => !!now.pool, loadTape);
jobs(1, ['trade'], () => !!now.pool, () => { Chart.retry(); Chart.live(); Chart.tick(); if (Math.abs(engine.pushAt(now.pool)) >= .001) redraw(...priced()); }); // opens the next candle on time, and your own push fades a little every second
jobs(50, ['trade'], () => !!now.pool, () => Chart.load(true));
jobs(180, ['trade'], () => !!current()?.mint, () => loadFacts(current()));
jobs(60, ['trackers'], () => !!WT.open, () => loadWallet(WT.open, true));
jobs(1e9, ['trackers'], () => true, () => { for (const w of engine.S.wallets.slice(0, 6)) if (!purses.has(w.address)) loadWallet(w.address); });
jobs(1e9, ['research'], () => true, loadAI);
// Exact launch-curve readings from the chain, when the RPC allows it. Estimates fill the gap when it does not.
let curveFails = 0; every(12, () => curveFails < 3 && view('trade', 'trenches', 'discover', 'portfolio'), async () => { const pools = [...new Set([current(), ...mustWatch().map(i => Q.get(i.pool)), ...rowsOnScreen()].filter(x => x?.stage === 'curve' && /^pump/.test(x.dex)).map(x => x.pool))].slice(0, 100); if (!pools.length) return; try { const r = await Net.server('/api/curves?pools=' + pools.join(',')); for (const [p, c] of Object.entries(r.data)) { chainCurves.set(p, { ...c, at: r.at }); const x = Q.get(p); if (x) x.curve = chainCurves.get(p); } curveFails = 0; if (chainCurves.size > 500) chainCurves.clear(); redraw(); } catch { curveFails++; setTimeout(() => { curveFails = 0; }, 300000); } });
every(60, () => leader, () => { if (engine.snapshot()) save(); redraw('portfolio'); }, true);
every(1, () => true, () => { redraw('status'); if (!DEMO && current()?.at && Date.now() - current().at >= Ledger.FRESH_MS) redraw('head','top','ticket','sheet'); });
every(5, () => true, () => { Stream.sync(); setTitle(); redraw(); });
every(1, () => DEMO, Crowd.tick, true); every(3, () => true, Calls.listen, true); every(2, () => leader, Crowd.moments, true);

/* ---------- while you were away ---------- */
// Orders cannot run while the page is closed. On return, past candles show whether a level was touched, so it is never a surprise.
async function whileAway() {
  const S = engine.S, since = S.lastSeen || 0, gap = Date.now() - since; S.lastSeen = Date.now(); if (!since || gap < 180000) return;
  const levels = []; for (const p of Object.values(S.positions)) for (const r of p.exits || []) if (!r.done && r.type !== 'trail') levels.push({ x: p, price: p.entry * (1 + (r.type === 'sl' ? -1 : 1) * r.at / 100), dir: r.type === 'sl' ? 'lte' : 'gte', what: r.type === 'sl' ? 'your stop' : 'your target' });
  for (const o of S.limits) if (o.status === 'Working') levels.push({ x: o, price: o.limit, dir: engine.direction(o), what: 'your ' + o.side + ' order' }); for (const a of S.alerts) if (!a.hit && a.metric === 'price') levels.push({ x: a, price: a.value, dir: a.when, what: 'your alert' });
  const frame = gap < 4 * 36e5 ? '1m' : gap < 20 * 36e5 ? '5m' : gap < 60 * 36e5 ? '15m' : '1h', hits = [];
  for (const pool of [...new Set(levels.map(l => l.x.pool))].slice(0, 8)) { try { const r = await Net.ask('chart', pool, frame); for (const l of levels.filter(l => l.x.pool === pool)) { const b = r.data.find(b => b[0] * 1000 >= since && (l.dir === 'lte' ? b[3] <= l.price : b[2] >= l.price)); if (b) { hits.push(l); addLog('away', l.x.symbol + ' touched ' + l.what + ' at ' + dateText(b[0] * 1000) + ', while Solis was closed', l.x); } } } catch { /* no history, nothing to say */ } }
  if (hits.length) { save(); redraw(); toast(hits.length === 1 ? ticker(hits[0].x) + ' touched ' + hits[0].what + ' while you were away' : hits.length + ' of your levels were touched while you were away', { detail: 'Nothing was filled, because orders run only while Solis is open.', kind: 'warn', do: ['bell', 'See log'], ms: 14000 }); }
}
every(20, () => leader && !!sol.price, async () => { if (!now.checked) { now.checked = true; await whileAway(); } engine.S.lastSeen = Date.now(); save(); }, true);
addEventListener('pagehide', () => { engine.S.lastSeen = Date.now(); save(); flush(); });

/* ---------- go ---------- */
applyLook(); firstLead(); route(); startClock();
if (mode === 'offline') toast('Live feed unavailable', {detail: modeText('Using a separate demo with simulated prices.', 'Switched to the local price feed.'), kind: 'warn', ms:4800, do:['use-live','Retry']});
if (firstVisit) setTimeout(offerPractice, 8500);
document.addEventListener('visibilitychange', () => Stream.sync());
if ('serviceWorker' in navigator && location.protocol === 'https:') { navigator.serviceWorker.register('sw.js').then(r => { worker = r; }).catch(() => {}); navigator.serviceWorker.addEventListener('message', e => { if (/^#t-\w+$/.test(e.data?.go || '')) location.hash = e.data.go; }); }
