/* Every price step of the open coin, oldest first: trades people made and quotes we were given.
 *
 * Demo market: read from the simulator several times a second, so each trade shows the moment it happens.
 * Live market: the provider's trade tape, PumpPortal's trade stream while a coin is on its launch curve, and a new
 * quote every couple of seconds. Nothing here is made up. If nobody traded, nothing moves. */

const Feed = (() => {
  const KEEP = DEMO ? 5000 : 1800, books = new Map(); // pool -> { steps, seen, last }
  function bookOf(pool) {
    let b = books.get(pool); if (b) return b;
    // Prices this page already saw for the coin, on a list for instance, are the start of its history.
    b = { steps: (samples.get(pool) || []).map(([t, p]) => ({ t, p, v: 0, q: true })), seen: new Set(), last: 0 }; b.last = b.steps.at(-1)?.t || 0;
    books.set(pool, b); if (books.size > 16) books.delete(books.keys().next().value); return b;
  }
  function trim(b) { if (b.steps.length <= KEEP) return; b.steps = b.steps.slice(-KEEP * .8); b.seen = new Set(b.steps.map(x => x.id).filter(Boolean)); }

  // Trades arrive in batches, sometimes older than what is already here, so they are filed by time.
  function trades(pool, list) {
    const b = bookOf(pool), from = b.steps.at(-1)?.t || 0; let late = false, added = 0;
    for (const x of list) { const id = (x.id || x.at) + x.side + Math.round(x.usd || 0); if (!(x.price > 0) || !num(x.at) || b.seen.has(id)) continue; b.seen.add(id); b.steps.push({ t: x.at, p: x.price, v: x.usd || 0, side: x.side, id }); added++; if (x.at < from) late = true; }
    if (added && (late || list.length > 1)) b.steps.sort((a, c) => a.t - c.t); trim(b); return { added, late };
  }
  // A quote says what the price is, not how much was traded to get there. That is estimated from the reported 5-minute
  // volume, and the chart uses it only for the seconds the trade tape has not reached yet.
  function quote(x) {
    const b = bookOf(x.pool), was = b.steps.at(-1); if (!(x.price > 0) || !num(x.at) || x.at <= b.last) return false;
    const five = DEMO ? 0 : x.tf?.m5?.vol, gap = x.at - b.last, more = five > 0 && b.last && gap < 30000 ? five * gap / 3e5 : 0; b.last = x.at;
    if (was && was.p === x.price && !more) return false; b.steps.push({ t: x.at, p: x.price, v: more, q: true }); if (was && was.t > x.at) b.steps.sort((a, c) => a.t - c.t); trim(b); return true;
  }
  function since(pool, ms) { const l = pool ? bookOf(pool).steps : []; let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].t < ms) lo = m + 1; else hi = m; } return lo ? l.slice(lo) : l; }

  /* ---------- demo ---------- */
  // On a phone the trades are below the chart, behind the buy buttons until you scroll down. Rows nobody can see are not drawn.
  const tapeSeen = () => {
    const r = $('dock-body').getBoundingClientRect(), bar = phone.matches && !$('trade-bar').hidden ? $('trade-bar').getBoundingClientRect() : null;
    return r.bottom > 0 && r.top < (bar && bar.width > innerWidth * .7 ? bar.top : innerHeight);
  };
  let ticker = null, drawn = 0; const sim = () => DEMO && window.SolisPractice, heard = new Map(); // pool -> time of the last trade read from the simulator
  const named = (pool, list) => list.map(x => ({ id: pool.slice(0, 5) + x.k, at: x.at, side: x.side, usd: x.usd, price: x.price, tokens: x.tokens, wallet: x.wallet, why: x.why }));
  function play() {
    const pool = now.pool; if (!sim() || !pool || document.hidden || now.view !== 'trade') return;
    const t = Date.now(), due = t - drawn > 320, seen = due && tapeSeen(), had = tapes.get(pool), fresh = named(pool, window.SolisPractice.trades(pool, Math.max(heard.get(pool) || 0, t - 6 * 60000))); if (!fresh.length && had) return;
    if (fresh.length) heard.set(pool, fresh.at(-1).at); trades(pool, fresh); Crowd.rise(fresh.filter(x => x.why && x.at > t - 1500)); tapes.set(pool, { data: stitch(fresh.reverse(), had?.data), at: t, error: null });
    const x = window.SolisPractice.quote(pool); if (x) { ingest(x, x.at); if (leader && engine.tick(pool)) { save(); redraw(); } }
    chartLive(); if (due) { drawn = t; redraw(...priced(), ...(seen ? ['dock'] : [])); }
  }
  // Called whenever the screen or the coin changes. A page opened straight on a coin gets here before the simulator has loaded, so then
  // it waits. It used to give up, and the chart stood still until another coin was opened.
  const stop = () => { clearInterval(ticker); ticker = null; };
  function sync() { if (DEMO && !sim()) return void practiceReady.then(ok => { if (ok && sim()) sync(); }); if (sim() && now.view === 'trade') { ticker = ticker || setInterval(play, 170); play(); } else if (ticker) stop(); }

  /* ---------- launch curve stream ---------- */
  // One real trade, the moment PumpPortal reports it. The reserves it carries are the exact price after the trade.
  function told(x, m) {
    const vTok = Number(m.vTokensInBondingCurve), vSol = Number(m.vSolInBondingCurve), side = m.txType, spent = Number(m.solAmount), tokens = Number(m.tokenAmount), t = Date.now(); if (!(vTok > 0) || !(vSol > 0) || !(sol.price > 0) || !['buy', 'sell'].includes(side)) return;
    const native = vSol / vTok, price = native * sol.price; if (x.price > 0 && Math.abs(Math.log(price / x.price)) > 1.5) return; // not the same coin, or not the same units
    const trade = { id: typeof m.signature === 'string' ? m.signature : null, at: t, side, usd: spent > 0 ? spent * sol.price : null, price, tokens: tokens > 0 ? tokens : null, wallet: Market.isAddr(m.traderPublicKey) ? m.traderPublicKey : null }, had = tapes.get(x.pool);
    streamed.set(x.pool, { price, native, at: t }); if (streamed.size > 60) streamed.delete(streamed.keys().next().value);
    trades(x.pool, [trade]); tapes.set(x.pool, { ...had, data: merge([trade], had?.data), at: t, error: null });
    ingest({ ...x, price, priceNative: native, cap: x.price && num(x.cap) ? x.cap * price / x.price : x.cap, source: 'PumpPortal' }, t); if (leader && engine.tick(x.pool)) { save(); redraw(); }
    chartLive(); redraw(...priced(), 'dock');
  }

  return { trades, quote, since, sync, stop, told, get running() { return !!ticker; } };
})();
