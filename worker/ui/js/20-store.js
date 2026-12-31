/* State, saving, live data and the refresh clock. */

const requestedMarket = new URLSearchParams(location.search).get('market');
const mode = requestedMarket === 'local' ? 'practice' : requestedMarket;
// A neutral URL still selects the exact same local feed on a refresh.
const marketParam = value => value === 'practice' && display.april ? 'local' : value;
function syncMarketLabel() {
  if (mode !== 'practice' || !/^https?:$/.test(location.protocol)) return;
  const url = new URL(location.href);
  if (url.searchParams.get('market') === marketParam(mode)) return;
  url.searchParams.set('market', marketParam(mode));
  try { history.replaceState(history.state, '', url.href); } catch { /* embedded page */ }
}
syncMarketLabel();
const DEMO_ONLY = document.documentElement.hasAttribute('data-demo');
const DEMO = DEMO_ONLY || ['practice', 'offline'].includes(mode);
const KEY = DEMO ? 'memelab-practice-v3' : 'memelab-v1';
const practiceReady = !DEMO || window.SolisPractice ? Promise.resolve(true) : new Promise(done => {
  const tag = document.createElement('script');
  tag.src = '{{practice}}';
  tag.onload = () => done(!!window.SolisPractice);
  tag.onerror = () => done(false);
  document.head.append(tag);
});
document.documentElement.toggleAttribute('data-demo', DEMO);
function switchMarket(next) {
  if (sending.size) return toast('Wait for the current trade to finish', {kind: 'warn'});
  flush();
  const dest = new URL(location.href); dest.searchParams.set('market', marketParam(next)); dest.hash = 'trade';
  if (next === 'offline') location.replace(dest.href);
  else location.assign(dest.href);
}
// Never leave an existing live account, deep link, or explicitly selected feed on failure.
const firstVisit = !location.hash && !mode && !DEMO && !readLive();
function readLive() { try { return !!localStorage.getItem(KEY); } catch { return false; } }
function offerPractice() {
  if (firstVisit && !now.pool && !engine.S.trades.length && !mustWatch().length &&
      !location.hash && !document.querySelector('dialog[open]') && !lists.trending?.data?.length)
    switchMarket('offline');
}
const Q = new Map();          // pool -> latest quote, with the time it was observed in .at
const samples = new Map();    // pool -> [[time, price]] seen by this page
const streamed = new Map();   // pool -> the last price from the launch curve's own trade stream
const facts = new Map();      // mint -> full evidence for an opened coin
const brief = new Map();      // mint -> short evidence used in lists
const chainCurves = new Map();// pool -> launch curve reserves read from the chain
const sol = { price: null, change: null, at: 0 };
const now = { view: null, pool: null };  // what is on screen
const lists = {};             // name -> { data, at, source, error, busy }

const engine = Ledger.create({ quote: p => Q.get(p), emit: (type, x) => onEngine(type, x), sendFee: side => networkCost(side) });
const prefs = () => engine.S.prefs;

/* ---------- saving ---------- */
let saveTimer = null, storageOk = true, leader = true;
const readSaved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
engine.S = Ledger.load(readSaved());

function save() { if (!leader) return; engine.S.rev = (engine.S.rev || 0) + 1; if (!saveTimer) saveTimer = setTimeout(flush, 250); }
function flush() {
  if (!saveTimer) return; clearTimeout(saveTimer); saveTimer = null;
  try { localStorage.setItem(KEY, JSON.stringify(engine.S)); storageOk = true; }
  catch { if (storageOk) toast('This browser is not saving your portfolio', { detail: 'Download a backup from Preferences to keep it.', kind: 'warn' }); storageOk = false; }
}
addEventListener('pagehide', flush);

// Two open tabs must not both run your stops or overwrite each other. The tab you are using takes the lead.
let hold = 0; const LOCK = KEY + '-engine', forever = () => new Promise(() => {});
function catchUp() { const saved = readSaved(); if (saved && (saved.rev || 0) > (engine.S.rev || 0)) { engine.S = Ledger.load(saved); redraw(); } }
// Only a stolen lock means another tab took over. Locks can also be refused outright, inside a sandboxed frame for
// example: asking again would loop forever, so this tab simply leads.
const lostLead = mine => e => { if (mine !== hold) return; if (e?.name !== 'AbortError') { leader = true; return; } hold = 0; flush(); leader = false; followOn(); };
function takeLead() {
  if (!navigator.locks?.request || (leader && hold)) return; const mine = ++hold; leader = true; catchUp();
  navigator.locks.request(LOCK, { steal: true }, forever).catch(lostLead(mine));
}
function followOn() { const mine = ++hold; navigator.locks.request(LOCK, () => { if (mine !== hold) return; leader = true; catchUp(); return forever(); }).catch(lostLead(mine)); }
addEventListener('storage', e => { if (e.key !== KEY || !e.newValue) return; let next; try { next = JSON.parse(e.newValue); } catch { return; } if (!leader || (next.rev || 0) > (engine.S.rev || 0)) { engine.S = Ledger.load(next); applyLook(); redraw(); } });
// A tab opened in the background waits for its turn, so the one you are looking at keeps the lead. Whatever you touch leads.
function firstLead() { if (document.hidden && navigator.locks?.request) { leader = false; followOn(); } else takeLead(); }
addEventListener('focus', takeLead); for (const n of ['pointerdown', 'keydown']) addEventListener(n, takeLead, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else { takeLead(); for (const t of tasks) t.next = 0; redraw(); } });

/* ---------- drawing ---------- */
const regions = []; let dirty = new Set(), queued = false;
// views: the screens this region belongs to, or null for always.
const region = (name, views, draw) => regions.push({ name, views, draw });
function redraw(...names) {
  if (!names.length) names = regions.map(r => r.name); for (const n of names) dirty.add(n);
  if (!queued) { queued = true; requestAnimationFrame(drawNow); }
}
// What shows the coin's price or your result. It is always drawn together, so two numbers on one screen never disagree.
const priced = () => ['top', 'ribbon', 'rail', 'head', 'hold', 'tradebar', 'instant', 'admin', 'ticket', ...(ui.dock === 'positions' ? ['dock'] : []), ...(sheet?.name === 'admin' ? ['sheet'] : [])];
function drawNow() {
  queued = false; const todo = dirty; dirty = new Set();
  for (const r of regions) if (todo.has(r.name) && (!r.views || r.views.includes(now.view))) { try { r.draw(); } catch (e) { console.error('Could not draw ' + r.name, e); } }
}

/* ---------- requests ---------- */
// The standalone site has no server behind it. Its build carries the same routes as LocalApi and runs them on this page.
const STANDALONE = typeof LocalApi !== 'undefined';
// Off when the person says so, and in the offline demo, where real providers must never be mixed with simulated coins.
const askDirect = () => (STANDALONE || prefs().direct) && !DEMO;
const Net = (() => {
  const health = {}, cool = {}, hits = {}, cache = new Map(), flying = new Map();
  const BUDGET = { 'api.geckoterminal.com': 27, 'api.jup.ag': 27, 'api.rugcheck.xyz': 12, 'api.dexscreener.com': 150 }; // calls a minute from this browser
  const mark = (name, ok, ms, why) => { const h = health[name] || (health[name] = { fails: 0 }); Object.assign(h, { ok, at: Date.now(), ms: ok ? Math.round(ms) : h.ms, why: ok ? null : why, fails: ok ? 0 : h.fails + 1 }); redraw('status'); };

  // Straight from this browser to a public provider, inside that provider's published limits.
  async function pull(url, ttl = 30) {
    const hit = cache.get(url); if (ttl > 0 && hit && Date.now() - hit.at < ttl * 1000) return hit; if (ttl > 0 && flying.has(url)) return flying.get(url);
    const host = new URL(url).host, name = Market.providerName(url), t = Date.now(), log = hits[host] = (hits[host] || []).filter(x => t - x < 60000), limit = BUDGET[host] || 60;
    const spare = /\/ohlcv\//.test(url) ? 0 : host === 'api.geckoterminal.com' ? Math.ceil(limit * .35) : 4; // a third of the calls is kept for candles, so they still load while someone flips through coins
    if (t < (cool[host] || 0)) throw Error(name + ' is cooling down'); if (log.length >= limit - spare) throw Error(name + ' request budget is used up for this minute');
    log.push(t); const t0 = performance.now();
    const job = (async () => {
      let r; try { r = await fetch(url, { cache: ttl === 0 ? 'no-store' : 'default', headers: { Accept: 'application/json' }, referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) }); }
      catch { mark(name, false, 0, 'No answer'); if (health[name].fails >= 2) cool[host] = Date.now() + 120000; throw Error(name + ' did not answer'); }
      if (r.status === 429) { cool[host] = Date.now() + 60000; if (log.length > 6) BUDGET[host] = Math.max(8, Math.min(BUDGET[host] || 60, log.length - 1)); mark(name, false, 0, 'Rate limit'); throw Error(name + ' rate limit reached'); }
      if (!r.ok) { if (r.status !== 404) mark(name, false, 0, 'HTTP ' + r.status); throw Error(name + ' is unavailable (' + r.status + ')'); }
      const x = { data: await r.json(), at: Date.now() }; mark(name, true, performance.now() - t0); cache.set(url, x); if (cache.size > 200) cache.delete(cache.keys().next().value); return x;
    })().finally(() => flying.delete(url));
    flying.set(url, job); return job;
  }
  const direct = Market.create({ get: pull });

  async function server(path, opts) {
    const t0 = performance.now(), who = DEMO ? 'Practice market' : !STANDALONE ? 'Solis server' : path.startsWith('/api/ai') ? '' : 'Solana RPC'; let r, x;
    if (DEMO && !await practiceReady) throw Error(modeText('Practice feed failed to load. Refresh to retry.', 'Market feed unavailable. Refresh to retry.'));
    try { r = DEMO ? await window.SolisPractice.request(path, opts) : STANDALONE ? await LocalApi.fetch(new Request('https://standalone.invalid' + path, opts), { SOLIS_STANDALONE: '1' }) : await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(20000), ...opts }); x = await r.json(); } catch (e) { if (who) mark(who, false, 0, 'No answer'); throw Error((who || 'This site') + ' did not answer'); }
    if (who) mark(who, r.ok && !x.error, performance.now() - t0, x.error || 'Request failed'); if (!r.ok || x.error) throw Error(x.error || 'HTTP ' + r.status); return inOurTime(x, Number(r.headers.get('x-now')));
  }
  // Server timestamps are moved onto this device's clock. Without this, a clock that runs a minute fast would block every order.
  function inOurTime(x, serverNow) { const skew = serverNow ? serverNow - Date.now() : 0; if (Math.abs(skew) < 1500) return x; const fix = o => { if (o && num(o.at)) o.at = Math.min(Date.now(), o.at - skew); }; fix(x); if (Array.isArray(x.data)) x.data.forEach(fix); else if (x.data?.fresh && x.data?.stretch && x.data?.migrated) Object.values(x.data).flat().forEach(fix); Object.values(x.moved || {}).forEach(fix); return x; }

  // Each request has two routes. GeckoTerminal limits by address, so those go out from the browser first.
  const ids = l => l.map(i => i.pool + (i.mint ? ':' + i.mint : '')).join(',');
  const PLAN = {
    discover: ['direct', (m, w) => `/api/discover?mode=${m}&window=${w}`, (m, w) => direct.discover(m, w)],
    trenches: ['direct', () => '/api/trenches', () => direct.trenches()],
    chart: ['direct', (p, f, o = {}) => `/api/chart?pool=${p}&frame=${f}` + (o.before ? '&before=' + o.before : '') + (o.currency ? '&currency=' + o.currency : ''), (p, f, o) => direct.chart(p, f, o)],
    trades: ['direct', p => '/api/trades?pool=' + p, p => direct.trades(p)],
    quotes: ['server', (l, force) => `/api/quotes?ids=${ids(l)}${force ? '&refresh=1' : ''}`, (l, force) => direct.quotes(l, force)],
    pulse: ['direct', l => `/api/quotes?ids=${ids(l)}`, l => direct.quotes(l, true)],
    search: ['server', q => '/api/search?q=' + enc(q), q => direct.search(q)],
    pools: ['server', m => '/api/pools?mint=' + m, m => direct.pools(m)],
    sol: ['server', () => '/api/sol', () => direct.sol()],
    metas: ['server', () => '/api/metas', () => direct.metas()],
    meta: ['server', s => '/api/meta?slug=' + enc(s), s => direct.meta(s)],
    enrich: ['direct', m => '/api/enrich?mints=' + m.join(','), async m => ({ data: await direct.parts.jup(m), at: Date.now() })],
    facts: ['server', m => '/api/facts?mint=' + m, m => direct.facts(m)]
  };
  // A route that just failed goes to the back of the line for a while.
  const failed = {};
  async function ask(name, ...args) {
    const [first, path, run] = PLAN[name], order = !askDirect() ? ['server'] : STANDALONE ? ['direct'] : (first === 'direct' ? ['direct', 'server'] : ['server', 'direct']).sort((a, b) => (failed[name + a] > Date.now() ? 1 : 0) - (failed[name + b] > Date.now() ? 1 : 0)); let why;
    for (const side of order) { const t0 = performance.now(); try { const r = side === 'server' ? await server(path(...args)) : await run(...args); return { ...r, via: side, ms: performance.now() - t0 }; } catch (e) { failed[name + side] = Date.now() + 25000; why = why || e; } }
    throw why;
  }
  return { ask, server, direct, health, cool };
})();

/* ---------- quotes ---------- */
const STICKY = ['icon', 'links', 'name', 'symbol', 'created', 'supply', 'facts', 'boosts', 'quoteMint'];
function ingest(x, at = x?.at) {
  if (!Market.isAddr(x?.pool) || !Market.isAddr(x?.mint) || !num(at)) return null;
  const old = Q.get(x.pool); if (old && old.at > at) return old; // never step back in time
  // Price, liquidity and volume always come from the newest answer. Names, logos and links carry over.
  const y = { ...x, at, ...(DEMO ? { source: 'Practice simulator' } : {}) }; if (old) for (const k of STICKY) if (y[k] === null || y[k] === undefined || (Array.isArray(y[k]) && !y[k].length)) y[k] = old[k];
  if (y.stage === 'curve') { const c = chainCurves.get(y.pool); if (c && Date.now() - c.at < 45000) y.curve = c; else if (!y.curve && old?.curve) y.curve = old.curve; }
  // A launch curve's own trade stream is ahead of every quote service, so its price stands for a few seconds.
  const told = streamed.get(y.pool); if (told && y.source !== 'PumpPortal' && Date.now() - told.at < 12000 && y.price > 0) { y.cap = num(y.cap) ? y.cap * told.price / y.price : y.cap; y.price = told.price; y.priceNative = told.native; }
  Q.set(y.pool, y); if (Q.size > 900) for (const k of Q.keys()) { if (Q.size <= 700) break; if (k !== now.pool && !engine.S.positions[k]) { Q.delete(k); samples.delete(k); } }
  if (num(y.price)) { const list = samples.get(y.pool) || []; if (!list.length || at > list.at(-1)[0]) list.push([at, y.price]); if (list.length > 600) list.shift(); samples.set(y.pool, list); }
  if (y.pool === now.pool) Feed.quote(y);
  if (now.pool === y.pool && now.view === 'trade' && old?.price > 0 && y.price > 0 && old.at < at && old.price !== y.price)
    requestAnimationFrame(() => { if (now.pool === y.pool && now.view === 'trade' && Q.get(y.pool) === y) quotePulse(y.price > old.price); });
  engine.mark(y); return y;
}
// The newest known version of a list row.
const live = x => { const q = Q.get(x.pool); return q && q.at >= (x.at || 0) ? { ...x, ...q, facts: q.facts || x.facts } : x; };
const current = () => now.pool ? Q.get(now.pool) || null : null;
const factsOf = x => facts.get(x.mint) || (brief.has(x.mint) ? { jup: brief.get(x.mint) } : x.facts ? { jup: x.facts } : {});
const creatorOf = x => x?.mint && factsOf(x).jup?.creator || null; // the wallet that launched the coin, when Jupiter reports it
// Wallets that go by a name on this coin: its creator, and the ones you watch.
const DEV = 'DEV';
function namesFor(x, { dev = true, watched = true } = {}) { const by = new Map(watched ? engine.S.wallets.map(w => [w.address, (w.label || w.address.slice(0, 4)).slice(0, 12)]) : []), creator = dev && creatorOf(x); if (creator) by.set(creator, DEV); return by; }

async function refreshQuotes(ids, force = false, route = 'quotes') {
  const want = [...new Map(ids.filter(i => Market.isAddr(i.pool)).map(i => [i.pool, i])).values()].slice(0, 120); if (!want.length) return;
  const groups = []; for (let i = 0; i < want.length; i += 45) groups.push(want.slice(i, i + 45)); // keeps each request address short
  const got = await Promise.allSettled(groups.map(g => Net.ask(route, g, force))), good = got.filter(g => g.status === 'fulfilled').map(g => g.value); if (!good.length) throw got[0].reason;
  for (const x of good.flatMap(g => g.data)) ingest(x, x.at); let changed = false;
  for (const [from, x] of good.flatMap(g => Object.entries(g.moved || {}))) { const y = ingest(x, x.at); if (y) onMoved(from, y); }
  if (leader) for (const i of want) changed = engine.tick(i.pool) || changed;
  if (changed || want.some(i => engine.S.positions[i.pool])) save();
  redraw(); chartLive();
  return new Set(good.flatMap(g => g.data.map(x => x.pool)));
}
function onMoved(from, x) {
  const held = !!engine.S.positions[from], moved = leader && engine.movePool(from, x);
  if (moved) { save(); addLog('move', x.symbol + ' moved to ' + venue(x), x); if (held) toast(ticker(x) + ' moved to ' + venue(x), { detail: 'Your position and orders moved with it.', icon: 'grad', go: x.pool }); }
  if (now.pool === from) { if (!held) toast(ticker(x) + ' now trades on ' + venue(x), { icon: 'grad' }); openCoin(x, true); }
}
// The demo market is right here on the page, so its coins can be read every second without asking a server.
function readDemo(ids) {
  const S = window.SolisPractice; if (!S) return; let changed = false, mine = false;
  for (const pool of new Set(ids.map(i => i.pool))) { const x = S.quote(pool); if (!x) continue; ingest(x, x.at); if (engine.S.positions[pool]) mine = true; if (leader) changed = engine.tick(pool) || changed; }
  if (changed || mine) save(); redraw();
}
const idOf = x => ({ pool: x.pool, mint: x.mint });
const mustWatch = () => [...Object.values(engine.S.positions), ...engine.S.limits.filter(o => o.status === 'Working'), ...engine.S.alerts.filter(a => !a.hit), ...(DEMO ? [] : engine.S.calls.filter(c => Date.now() - c.at < 864e5))].map(idOf);

/* ---------- evidence ---------- */
async function loadFacts(x, force) {
  const f = facts.get(x.mint) || { errors: {}, at: 0 }; if (f.busy || (!force && Date.now() - f.at < 150000)) return;
  f.busy = true; facts.set(x.mint, f); if (!f.jup && (brief.get(x.mint) || x.facts)) f.jup = brief.get(x.mint) || x.facts; redraw('evidence', 'dock');
  const [all, chain] = await Promise.allSettled([Net.ask('facts', x.mint), Net.server('/api/holders?mint=' + x.mint + '&pool=' + x.pool)]);
  if (all.status === 'fulfilled') { for (const k of ['jup', 'rug', 'gecko', 'paid']) if (all.value.data[k]) { f[k] = all.value.data[k]; delete f.errors[k]; } else if (all.value.errors?.[k]) f.errors[k] = all.value.errors[k]; }
  if (askDirect() && !STANDALONE) await Promise.allSettled(['jup', 'rug', 'gecko', 'paid'].filter(k => !f[k]).map(async k => { const r = await Net.direct.parts[k](x.mint), v = k === 'jup' ? r[x.mint] : r; if (v) { f[k] = v; delete f.errors[k]; } }));
  if (chain.status === 'fulfilled') { const c = chain.value.data; f.rpc = { mint: c.mintAuthority, freeze: c.freezeAuthority, top10: c.top10, top10Wallets: c.top10Wallets }; f.list = c.list; f.listAt = chain.value.at; f.errors.rpc = c.errors?.length ? c.errors.join(', ') : null; } else f.errors.rpc = chain.reason?.message;
  if (f.jup) brief.set(x.mint, f.jup); const q = Q.get(x.pool); if (q && f.jup) { if (!q.icon && f.jup.icon) q.icon = f.jup.icon; if (!q.links?.length && f.jup.links) q.links = f.jup.links; }
  f.at = Date.now(); f.busy = false; if (facts.size > 60) facts.delete(facts.keys().next().value); redraw();
}
const asked = new Map();
async function enrichRows(list) {
  const t = Date.now(), need = list.map(x => x.mint).filter(m => t - (asked.get(m) || 0) > 90000 && !(brief.get(m) && t - (brief.get(m).at || 0) < 90000)).slice(0, 100); if (!need.length) return;
  for (const m of need) asked.set(m, t); if (asked.size > 3000) asked.clear();
  try { const r = await Net.ask('enrich', need); for (const [m, f] of Object.entries(r.data || {})) brief.set(m, f); if (brief.size > 1500) for (const k of brief.keys()) { if (brief.size <= 1200) break; brief.delete(k); } redraw(); } catch { /* rows keep showing "unknown" */ }
}

/* ---------- lists ---------- */
async function loadList(name, run) {
  const l = lists[name] || (lists[name] = { data: null, at: 0 }); if (l.busy) return l; l.busy = true; const ticket = l.ticket = {}; redraw();
  try { const r = await run(); if (l.ticket !== ticket) return l; const at = r.at; for (const x of Array.isArray(r.data) ? r.data : Object.values(r.data).flat()) { x.at = num(x.at) ? Math.min(x.at, at) : at; ingest(x, x.at); } Object.assign(l, { data: r.data, at, source: DEMO ? 'Practice market' : r.source, skipped: r.skipped, sources: r.sources, error: null, name: r.name }); }
  catch (e) { l.error = e.message; } finally { l.busy = false; redraw(); }
  if (l.data && !l.error) enrichRows(Array.isArray(l.data) ? l.data : Object.values(l.data).flat()); return l;
}

/* ---------- the clock ---------- */
// One heartbeat runs every timed job. A worker keeps it steady when the tab is in the background,
// so stops and alerts still fire while you look at something else.
const tasks = [];
const every = (seconds, when, run, hidden = false) => { const t = { every: seconds * 1000, when, run, hidden, next: 0, busy: false }; tasks.push(t); return t; };
function beat() {
  const t = Date.now(), away = document.hidden;
  for (const k of tasks) { if (k.busy || t < k.next || (away && !k.hidden) || !k.when()) continue; k.busy = true; Promise.resolve().then(k.run).catch(() => {}).finally(() => { k.busy = false; k.next = Date.now() + (away ? Math.max(k.every, 12000) : k.every); }); }
}
function startClock() {
  try { const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000)'], { type: 'text/javascript' })), w = new Worker(u); w.onmessage = beat; w.onerror = () => setInterval(beat, 1000); }
  catch { setInterval(beat, 1000); }
  beat();
}
const soon = t => { t.next = 0; beat(); };
