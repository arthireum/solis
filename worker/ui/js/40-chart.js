/* Price chart. There is one chart for every coin and every case: finished candles, each trade and quote since,
 * your own trades and what they did to the price, order lines you can drag, and bar replay. */

const SIZES = { ...Market.FAST, '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

const Chart = (() => {
  let LC = null, chart = null, main = null, mainType = '', vol = null, extra = {}, bars = [], view = [], shown = { pool: null, frame: null, currency: null };
  // idle, loading, candles (history from the provider or the simulator), live (built here from observed trades and quotes)
  let state = 'idle', why = '', source = '', at = 0, gen = 0, ended = false, fetching = false, busy = false, retryAt = 0, lines = new Map(), drag = null;
  const savedCharts = new Map();
  const R = { on: false }; // replay session

  // Colours are looked up once per theme. A busy coin repaints many times a second.
  let hues = {}; const hue = name => hues[name] ||= css(name);
  // The chart draws in UTC, so times are shifted to read as this device's local time.
  const local = t => t - new Date(t * 1000).getTimezoneOffset() * 60;
  const conf = () => prefs().chart, sim = () => DEMO && window.SolisPractice, still = () => calm.matches || prefs().reducedMotion;
  // Supply is worked out from two rounded numbers, so it wobbles a little on every quote. Hold it steady until it really changes.
  let held = { pool: null, n: null };
  function supply() { const x = current(), n = x?.cap && x?.price ? x.cap / x.price : x?.supply || engine.S.positions[now.pool]?.supply || null; if (held.pool !== now.pool || !held.n || !n || Math.abs(n / held.n - 1) > .004) held = { pool: now.pool, n }; return held.n; }
  const inCap = () => prefs().unit === 'cap' && !!supply();
  const perUnit = () => { const x = current(); return conf().currency === 'token' && x?.price && x?.priceNative ? x.price / x.priceNative : 1; };
  const K = () => inCap() ? supply() : 1;                    // candle value to axis value
  const toAxis = p => p * K() / perUnit(), fromAxis = v => v / K() * perUnit(); // dollars per coin to axis and back
  const axisSign = () => conf().currency !== 'token' ? '$' : (current()?.quote || 'SOL') === 'SOL' ? '◎' : ''; // what the axis is counted in
  const label = v => !(v > 0) ? '' : inCap() ? capText(v).replace('$', axisSign()) : priceText(v).replace('$', '');
  // Axis ticks are round numbers, so they carry only the decimals that tell them apart: $90K, $100K, $1.05M.
  const UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K'], [1, '']];
  function ticks(list) {
    const cap = inCap(), good = list.filter(v => v > 0), gap = good.length > 1 ? Math.min(...good.slice(1).map((v, i) => Math.abs(v - good[i]))) : (good[0] || 1) / 10, unit = v => cap && UNITS.find(u => v >= u[0] * .99995) || UNITS[4], need = new Map(), tiny = !cap && Math.max(...good) < 1e-4;
    for (const v of good) { const u = unit(v), n = v / u[0]; let d = need.get(u) || 0; while (d < (cap ? 3 : 12) && Math.abs(n - Number(n.toFixed(d))) > gap / u[0] * .03) d++; need.set(u, d); }
    return list.map(v => { if (!(v > 0)) return ''; const u = unit(v); return cap ? axisSign() + (v / u[0]).toFixed(need.get(u)) + u[1] : tiny ? priceText(v).slice(1) : v.toFixed(need.get(u)); });
  }
  const size = () => SIZES[shown.frame] || 300;
  const nearest = (list, t) => { let lo = 0, hi = list.length - 1, best = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m][0] <= t) { best = m; lo = m + 1; } else hi = m - 1; } return best; };

  /* ---------- set up ---------- */
  // On a phone a finger moving up or down scrolls the page, and only a sideways one moves the chart.
  const reach = () => ({ handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: $('chart-box').classList.contains('full') }, handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true } });
  function look() {
    hues = {}; if (!chart) return; const grid = css('--line');
    chart.applyOptions({ layout: { background: { type: 'solid', color: 'transparent' }, textColor: css('--ink-3'), fontFamily: 'Archivo, system-ui, sans-serif', fontSize: phone.matches ? 11 : 12 }, rightPriceScale: { tickMarkDensity: phone.matches ? 3.6 : 3 }, grid: { vertLines: { color: grid, style: 4 }, horzLines: { color: grid, style: 4 } }, crosshair: { vertLine: { color: css('--ink-3'), labelBackgroundColor: css('--press') }, horzLine: { color: css('--ink-3'), labelBackgroundColor: css('--press') } }, ...reach() });
    mainType = ''; build(); draw();
  }
  function ensure() {
    LC = window.LightweightCharts; if (chart || !LC) return !!chart; const box = $('chart');
    $('watermark').innerHTML = $('logo').innerHTML.replace(/<defs>.*?<\/defs>/s, ''); // the logo in one colour, behind the candles
    chart = LC.createChart(box, { autoSize: true, layout: { attributionLogo: true }, rightPriceScale: { borderVisible: false, entireTextOnly: true, scaleMargins: { top: .13, bottom: .25 } }, timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 5, minBarSpacing: 1.2 }, crosshair: { mode: 0 }, localization: { priceFormatter: label, tickmarksPriceFormatter: ticks }, kineticScroll: { touch: true, mouse: false } });
    vol = chart.addSeries(LC.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false }); chart.priceScale('vol').applyOptions({ scaleMargins: { top: .82, bottom: 0 } });
    chart.subscribeCrosshairMove(legend); chart.subscribeClick(tapped); chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && r.from < 25) older(); });
    look(); wireDrag(box); return true;
  }
  function build() {
    const type = conf().type; if (!chart || mainType === type) return; mainType = type; lines.clear(); if (main) { main.detachPrimitive(dots); chart.removeSeries(main); }
    const up = css('--up'), down = css('--down'), v = css('--accent');
    main = type === 'candles' ? chart.addSeries(LC.CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false }) : chart.addSeries(LC.AreaSeries, { lineWidth: 2, lineColor: v, topColor: v + '55', bottomColor: v + '00', crosshairMarkerRadius: 4 });
    main.applyOptions({ priceLineWidth: 1, priceLineStyle: 2, lastValueVisible: true }); main.attachPrimitive(dots);
  }

  /* ---------- history ---------- */
  const keyOfChart = () => [shown.pool, shown.frame, shown.currency].join('/');
  function keep() { savedCharts.set(keyOfChart(), { at, source, rows: bars.slice(-400) }); if (savedCharts.size > 40) savedCharts.delete(savedCharts.keys().next().value); }
  function fromSim(before) { const rows = window.SolisPractice.candles(shown.pool, size(), 300, before); return shown.currency === 'token' ? rows.map(b => { const s = window.SolisPractice.solPrice(b[0] * 1000); return [b[0], b[1] / s, b[2] / s, b[3] / s, b[4] / s, b[5]]; }) : rows; }
  // Volume is always shown in dollars. When prices come in SOL the provider's volume may too, and the coin's own reported volume tells which.
  let volumeIn = 1;
  function measure(rows) { const x = current(), unit = perUnit(), [k, sec] = size() <= 900 ? ['h1', 3600] : ['h24', 86400], from = Date.now() / 1000 - sec, sum = rows.reduce((a, b) => b[0] >= from ? a + b[5] : a, 0); volumeIn = unit > 1 && sum > 0 && x?.tf?.[k]?.vol / sum > Math.sqrt(unit) ? unit : 1; }
  const inDollars = rows => volumeIn === 1 ? rows : rows.map(b => [b[0], b[1], b[2], b[3], b[4], b[5] * volumeIn]);
  async function load(soft) {
    if (!ensure() || !now.pool || R.on) return; const pool = now.pool, frame = frameNow(), currency = conf().currency, same = shown.pool === pool && shown.frame === frame && shown.currency === currency;
    if (soft && (busy || (!same && state === 'loading'))) return; const g = ++gen, fast = !!Market.FAST[frame];
    if (!same) {
      shown = { pool, frame, currency }; ended = false; why = ''; retryAt = 0; tip = null; dots.reset(); chart.applyOptions({ timeScale: { secondsVisible: size() < 60 } });
      const cached = savedCharts.get(keyOfChart()); bars = cached ? cached.rows : []; at = cached?.at || 0; source = cached?.source || ''; state = cached ? 'candles' : 'loading';
      if (!cached && !sim()) setTimeout(() => { if (g === gen && state === 'loading') improvise(); }, 900); // show what is known while the provider thinks about it
      if (!sim()) draw(!!cached); if (cached && !sim() && Date.now() - cached.at < 30000) return;
    }
    if (sim()) { const fit = !same || state !== 'candles'; bars = fromSim(); state = 'candles'; at = Date.now(); source = 'Practice candles'; why = ''; keep(); draw(fit); return; }
    busy = true;
    try {
      // Seconds candles come from single trades. The minute candles only supply the outline that leads up to them.
      const r = await Net.ask('chart', pool, fast ? '1m' : frame, { currency }); if (g !== gen) return; if (!r.data.length) throw Error('No candles have been published for this coin yet');
      at = r.at; why = ''; retryAt = 0; if (!fast && currency === 'usd') saveTrend(pool, r.data);
      if (fast) { savedCharts.set([pool, '1m', currency].join('/'), { at, source: r.source, rows: r.data.slice(-400) }); improvise(); return; }
      measure(r.data); const fit = state !== 'candles', from = r.data[0][0]; bars = [...bars.filter(b => b[0] < from && !b[6]), ...inDollars(r.data)]; state = 'candles'; source = r.source; keep(); draw(fit); redraw('rail');
    } catch (e) { if (g !== gen) return; why = e.message; retryAt = Math.max(Date.now() + 12000, (Net.cool['api.geckoterminal.com'] || 0) + 500); if (state === 'candles') note(); else improvise(); }
    finally { if (g === gen) busy = false; }
  }
  async function older() {
    if (fetching || ended || state !== 'candles' || bars.length < 40 || R.on) return; fetching = true; const { pool, frame, currency } = shown, g = gen, first = bars[0][0];
    try { const add = (sim() ? fromSim(first) : inDollars((await Net.ask('chart', pool, frame, { currency, before: first })).data)).filter(b => b[0] < first); if (g !== gen || shown.pool !== pool || shown.frame !== frame || shown.currency !== currency) return; if (add.length < 5) ended = true; if (add.length) { bars = [...add, ...bars]; draw(); } }
    catch { ended = g === gen; } finally { fetching = false; }
  }
  // No candles from the provider, or a frame it does not have: build them from the trades and quotes this page has seen.
  function improvise() { const fresh = state !== 'live'; state = 'live'; source = 'Trades and quotes seen by this page'; bars = outline(); draw(fresh || view.length < 30); }
  // The provider's quote still reports how far the price moved over 5 minutes, 1, 6 and 24 hours. That is five known prices,
  // enough for a grey outline behind the real candles. It is drawn differently and labelled, because it is an estimate.
  function outline() {
    const x = current(), s = size(), unit = perUnit(), first = Feed.since(shown.pool, 0)[0], end = first ? first.t : x?.at || Date.now(), last = first ? first.p : x?.price; if (!(last > 0)) return [];
    const known = [[end, last / unit]]; for (const [k, ms] of [['m5', 3e5], ['h1', 36e5], ['h6', 216e5], ['h24', 864e5]]) { const c = x?.tf?.[k]?.change; if (num(c) && c > -99.9 && x.price) known.push([Math.max(x.created || 0, x.at - ms), x.price / unit / (1 + c / 100)]); }
    for (const [key, c] of savedCharts) if (key.startsWith(shown.pool + '/') && key.endsWith('/' + shown.currency)) { const step = SIZES[key.split('/')[1]]; if (step >= s) for (const b of c.rows) known.push([(b[0] + step) * 1000, b[4]]); }
    const pts = known.filter(p => p[0] <= end && p[1] > 0).sort((a, b) => a[0] - b[0]); if (pts.length < 2) return [];
    const price = t => { let i = 1; while (i < pts.length - 1 && pts[i][0] < t) i++; const [a, b] = [pts[i - 1], pts[i]], f = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 1; return Math.exp(Math.log(a[1]) * (1 - f) + Math.log(b[1]) * f); };
    const out = [], stop = Math.floor(end / 1000 / s) * s; for (let t = stop - s * (phone.matches ? 60 : 130); t < stop; t += s) { if (t * 1000 < pts[0][0]) continue; const o = price(t * 1000), c = price((t + s) * 1000); out.push([t, o, Math.max(o, c), Math.min(o, c), c, 0, 1]); }
    return out;
  }
  // Called every second or so: the moment the provider is allowed to answer again, ask it.
  function retry() { if (retryAt && !busy && Date.now() > retryAt) { retryAt = 0; load(true); } else if (retryAt && now.view === 'trade') note(); }

  /* ---------- from history to what is drawn ---------- */
  // Finished candles, carried forward by every trade and quote since, so the newest one is always current.
  function compose() {
    const s = size(), unit = perUnit(), out = bars.slice(), seam = out.length ? out.at(-1)[0] : 0, grown = new Set(), tape = tapes.get(shown.pool), reached = tape?.data?.length ? Math.max(tape.data[0].at, (tape.at || 0) - 20000) : 0; // reached: how far the trade tape is known
    // Your own fills open the candle they belong to even if no quote has landed in it yet.
    const mine = engine.pushes(shown.pool).filter(e => e[0] >= seam * 1000).map(e => ({ t: e[0], p: e[4], v: 0, q: true })), seen = Feed.since(shown.pool, seam * 1000), steps = mine.length ? [...seen, ...mine].sort((a, b) => a.t - b.t) : seen;
    for (const x of steps) {
      const t = Math.floor(x.t / 1000 / s) * s, p = x.p / unit; let b = out.at(-1);
      if (!b || t > b[0]) { const o = b ? b[4] : p; out.push(b = [t, o, Math.max(o, p), Math.min(o, p), p, 0]); } else if (t < b[0]) continue; else if (t === seam && !grown.has(t)) out[out.length - 1] = b = b.slice(0, 6);
      grown.add(t); b[2] = Math.max(b[2], p); b[3] = Math.min(b[3], p); b[4] = p; if ((t > seam || x.t > at) && (!x.q || x.t > reached)) b[5] += x.v;
    }
    // Open the next candle on time even when the price has not moved.
    const x = current(), due = Math.floor(Date.now() / 1000 / s) * s, b = out.at(-1); if (s >= 60 && b && due > b[0] && x?.pool === shown.pool && Date.now() - x.at < Ledger.FRESH_MS) out.push([due, b[4], b[4], b[4], b[4], 0]);
    return out;
  }
  // Your own fills, laid over the real candles. Each one jumps the price, then fades as real trading absorbs it (see the ledger).
  function bend(list) {
    const mine = R.on ? [] : engine.pushes(shown.pool); if (!mine.length) return list;
    const span = size() * 1000, first = Math.floor(mine[0][0] / span) * span, end = Date.now(), unit = perUnit(), at = t => engine.pushAt(shown.pool, t);
    return list.map(b => {
      const from = b[0] * 1000; if (from < first) return b; const s0 = at(from - 1), s1 = at(Math.min(from + span - 1, end)), inside = mine.filter(e => e[0] >= from && e[0] < from + span); if (!inside.length && !s0) return b;
      // Nobody knows where inside the candle the real high and low fell, so they are moved as little as possible.
      const least = [s0, s1, ...inside.flatMap(e => [e[1], e[2]])].reduce((a, s) => Math.abs(s) < Math.abs(a) ? s : a), open = b[1] * Math.exp(s0), close = b[4] * Math.exp(s1), touched = inside.flatMap(e => { const p = clamp(e[4] / unit, b[3], b[2]); return [p * Math.exp(e[1]), p * Math.exp(e[2])]; });
      return [b[0], open, Math.max(open, close, b[2] * Math.exp(least), ...touched), Math.min(open, close, b[3] * Math.exp(least), ...touched), close, b[5] + inside.reduce((a, e) => a + e[6], 0), b[6], inside.length ? 1 : 0];
    });
  }
  const point = (b, k) => { const time = local(b[0]); if (mainType !== 'candles') return { time, value: b[4] * k }; const x = { time, open: b[1] * k, high: b[2] * k, low: b[3] * k, close: b[4] * k }; if (b[6]) x.color = x.wickColor = hue('--line-2'); return x; };
  // Candles you traded in stand out, because your own volume is part of them.
  const volume = b => !b[5] ? { time: local(b[0]) } : ({ time: local(b[0]), value: b[5], color: hue(b[4] >= b[1] ? '--up' : '--down') + (b[7] ? 'e6' : '80') });

  let drawnK = 0;
  function draw(fit) {
    if (!chart || !shown.pool) return; build(); const k = drawnK = K(), c = conf(), was = tip; view = R.on ? bars.slice(0, R.i + 1) : bend(compose());
    const last = view.at(-1)?.[4] * k || 1; main.applyOptions({ priceFormat: { type: 'custom', formatter: label, minMove: 10 ** (Math.floor(Math.log10(last)) - (inCap() ? 3 : 5)) } });
    main.setData(view.map(b => point(b, k))); vol.setData(c.volume ? view.map(volume) : []);
    chart.priceScale('right').applyOptions({ mode: c.log ? 1 : 0 }); indicators(k); orderLines(); marks(); note(); legend();
    if (fit && view.length) { const wide = $('chart').clientWidth - 64, most = phone.matches ? clamp(Math.floor(wide / 8.4), 28, 60) : clamp(Math.floor(wide / 8), 55, 140), n = clamp(view.length + 1, phone.matches ? 26 : 50, most); chart.timeScale().setVisibleLogicalRange({ from: view.length - n, to: view.length + room(n) }); chart.priceScale('right').applyOptions({ autoScale: true }); }
    tip = !fit && was && was.t === view.at(-1)?.[0] ? was : null; if (tip) glide(); // keep moving from where the candle was, so a fill is seen to push it
  }
  // The newest prices, without rebuilding the chart.
  function live() {
    if (R.on || !chart || now.view !== 'trade' || shown.pool !== now.pool || state === 'loading' || state === 'idle') return;
    const k = K(), was = view, next = bend(compose()), n = was.length; if (state === 'live' && !bars.length) return draw(n < 30);
    if (k !== drawnK || n < 2 || next.length < n || next.length > n + 4 || next[n - 2][0] !== was[n - 2][0]) return draw();
    view = next; for (let i = n - 1; i < next.length - 1; i++) { main.update(point(next[i], k)); if (conf().volume) vol.update(volume(next[i])); }
    if (next.length > n) marks(); glide(); indicators(k); orderLines(); legend();
  }

  /* ---------- motion ---------- */
  // The newest candle glides to each new price instead of jumping there. The label always ends on the exact price.
  let tip = null, frameAt = 0, running = false;
  function glide() {
    const b = view.at(-1); if (!b || !main) return; if (conf().volume) vol.update(volume(b));
    if (still() || document.hidden) { tip = { t: b[0], c: b[4], h: b[2], l: b[3] }; main.update(point(b, drawnK)); return; }
    if (!tip || tip.t !== b[0]) tip = { t: b[0], c: b[1], h: b[1], l: b[1] }; if (!running) { running = true; frameAt = performance.now(); requestAnimationFrame(slide); } main.update(point(shape(b), drawnK));
  }
  const shape = b => [b[0], b[1], Math.max(tip.h, tip.c, b[1]), Math.min(tip.l, tip.c, b[1]), tip.c, b[5], b[6], b[7]];
  function slide(t) {
    const b = view.at(-1); if (!tip || !b || tip.t !== b[0] || R.on || now.view !== 'trade') { running = false; return; }
    const f = 1 - Math.exp(-Math.min(60, t - frameAt) / (DEMO ? 85 : 210)); frameAt = t; tip.c += (b[4] - tip.c) * f; tip.h += (b[2] - tip.h) * f; tip.l += (b[3] - tip.l) * f;
    if (Math.abs(tip.c / b[4] - 1) < 2e-5 && Math.abs(tip.h / b[2] - 1) < 5e-5 && Math.abs(tip.l / b[3] - 1) < 5e-5) { tip = { t: b[0], c: b[4], h: b[2], l: b[3] }; running = false; } else requestAnimationFrame(slide);
    main.update(point(shape(b), drawnK));
  }
  // The size of the move you just made, shown beside the candle that made it. Other people's tags on that candle wait for it.
  let hush = null;
  function pop(t) {
    if (!t || Math.abs(t.moved || 0) < .05 || !view.length) return; const stage = $('chart-stage');
    setTimeout(() => { const b = view.at(-1), ts = chart.timeScale(), x = b && ts.timeToCoordinate(local(b[0])), y = b && main.priceToCoordinate(b[4] * drawnK); if (!num(x) || !num(y) || now.pool !== t.pool || now.view !== 'trade') return;
      for (const old of stage.querySelectorAll('.chart-pop')) old.remove(); const el = document.createElement('div'); el.className = 'chart-pop ' + t.side; el.textContent = pct(t.moved, Math.abs(t.moved) < 10 ? 1 : 0); const left = Math.max(4, Math.min(x + ts.options().barSpacing / 2 + 8, ts.width() - 58)), box = stage.getBoundingClientRect(), words = $('chart-legend').getBoundingClientRect(), top = left < words.right - box.left + 6 ? words.bottom - box.top + 1 : 4; el.style.left = left + 'px'; el.style.top = clamp(y + (t.side === 'buy' ? -27 : -1), top, stage.clientHeight - 60) + 'px'; stage.append(el); // clear of the average-cost label, which sits on the other side
      hush = b[0]; dots.host?.requestUpdate(); setTimeout(() => { el.remove(); if (!stage.querySelector('.chart-pop')) { hush = null; dots.host?.requestUpdate(); } }, 1900); }, still() ? 0 : 260);
  }

  // Room to the right of the newest candle, in bars, so the labels on your lines never cover it.
  function room(shownBars, least = 0) { const long = Math.max(0, ...[...lines.values()].map(l => l.spec.title?.length || 0)), wide = chart.timeScale().width() || 600, px = Math.max(least, long && Math.min(long * 6 + 18, wide * .34)); return Math.max(phone.matches ? 3 : 6, px ? px * shownBars / (wide - px) + 1 : 0); }
  // After a fill: if you were looking at the newest candle, keep it clear of the new labels.
  function reveal() { const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r || r.to < view.length - 1) return; const to = view.length + room(view.length - r.from, 66); if (r.to < to) ts.setVisibleLogicalRange({ from: r.from + (to - r.to), to }); }

  /* ---------- indicators ---------- */
  function ema(view, n) { let e = null; const a = 2 / (n + 1); return view.map((b, i) => { e = e === null ? b[4] : b[4] * a + e * (1 - a); return i < Math.min(n, view.length / 4) ? null : [b[0], e]; }).filter(Boolean); }
  // Anchored to the start of each local day, like most trading terminals.
  function vwap(view) { let day = '', pv = 0, v = 0; return view.map(b => { const d = new Date(b[0] * 1000).toDateString(); if (d !== day) { day = d; pv = v = 0; } pv += (b[2] + b[3] + b[4]) / 3 * b[5]; v += b[5]; return v ? [b[0], pv / v] : null; }).filter(Boolean); }
  function indicators(k) {
    const c = conf(); if (!c.ema1 && !c.ema2 && !c.vwap && !Object.keys(extra).length) return;
    const real = view.filter(b => !b[6]), want = real.length ? { ema1: c.ema1 && [ema(real, 9), '--blue'], ema2: c.ema2 && [ema(real, 21), '--amber'], vwap: c.vwap && [vwap(real), '--accent'] } : {};
    for (const name of ['ema1', 'ema2', 'vwap']) {
      if (!want[name]) { if (extra[name]) { chart.removeSeries(extra[name]); delete extra[name]; } continue; }
      extra[name] = extra[name] || chart.addSeries(LC.LineSeries, { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); extra[name].applyOptions({ color: css(want[name][1]) }); extra[name].setData(want[name][0].map(([t, v]) => ({ time: local(t), value: v * k })));
    }
  }

  /* ---------- trades on the chart ----------
   * Round B and S marks for your own fills, and a small tag on the few largest trades by anyone else, so a sudden
   * candle explains itself. They are painted on the chart's own canvas and stay with their candle at any zoom. */
  const dots = {
    items: [], known: new Set(), spots: [], fresh: null, host: null,
    attached(p) { this.host = p; }, detached() { this.host = null; }, updateAllViews() {}, reset() { this.items = []; this.known = new Set(); this.fresh = null; },
    paneViews() { return [this.layer ||= { zOrder: () => 'top', renderer: () => ({ draw: target => target.useMediaCoordinateSpace(s => this.paint(s.context, s.mediaSize)) }) }]; },
    set(items) {
      const first = !this.known.size; for (const m of items) if (m.own && !this.known.has(m.id + m.n)) { this.known.add(m.id + m.n); if (!first || Date.now() - m.time < 3000) this.fresh = { id: m.id, t: performance.now() }; }
      this.items = items; this.host?.requestUpdate();
    },
    paint(g, area) {
      this.spots = []; const placed = [], hits = (a, b, c, d) => placed.some(p => a < p[2] && c > p[0] && b < p[3] && d > p[1]); const scale = chart.timeScale(), gap = scale.options().barSpacing || 6, stack = new Map(), paper = hue('--chart') || hue('--bg'), more = this.fresh && performance.now() - this.fresh.t < 300; g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const m of this.items) {
        const x = scale.timeToCoordinate(local(m.bar)), i = nearest(view, m.bar), bar = i === view.length - 1 && tip?.t === m.bar ? shape(view[i]) : view[i], y = bar && main.priceToCoordinate(bar[m.under ? 3 : 2] * drawnK); if (!num(y) || m.bar === hush && !m.own) continue; if (x === null || x < -20 || x > area.width + 20) continue;
        const key = m.bar + (m.under ? 'u' : 'o'), used = stack.get(key) || 6, dir = m.under ? 1 : -1;
        if (m.own) {
          let r = clamp(7 + Math.log10(Math.max(10, m.usd)) - 1 + (m.n > 1 ? 1.5 : 0), 7.5, 12); if (gap < 3) r = 7; const cy = clamp(y + dir * (used + r), r + 2, area.height - r - 2), grow = more && this.fresh.id === m.id ? Math.min(1, (performance.now() - this.fresh.t) / 260) : 1, pr = r * (grow < 1 ? .3 + .7 * grow + .35 * Math.sin(grow * Math.PI) : 1);
          g.beginPath(); g.arc(x, cy, pr + 2, 0, 7); g.fillStyle = paper; g.fill(); g.beginPath(); g.arc(x, cy, pr, 0, 7); g.fillStyle = hue(m.side === 'buy' ? '--up' : '--down'); g.fill();
          const word = (m.side === 'buy' ? 'B' : 'S') + (m.n > 1 ? m.n : ''); g.fillStyle = hue(m.side === 'buy' ? '--up-ink' : '--down-ink'); g.font = `750 ${(word.length > 2 ? r * .82 : word.length > 1 ? r * .95 : r * 1.2).toFixed(1)}px Archivo, system-ui, sans-serif`; g.fillText(word, x, cy + .5);
          stack.set(key, used + r * 2 + 4); placed.push([x - r - 2, cy - r - 2, x + r + 2, cy + r + 2]); this.spots.push({ x, y: cy, r: r + 8, m });
        } else if (gap >= 3.5) {
          const words = '$' + short(m.usd); g.font = '650 10.5px Archivo, system-ui, sans-serif'; const w = g.measureText(words).width + 19, floor = area.height * (conf().volume ? .8 : .97) - 8;
          // Next to its candle and clear of every other one. If that takes it too far away it is left out, so the candles stay readable.
          const place = want => {
            const left = clamp(want, 2, Math.max(2, area.width - w - 2)), first = Math.max(0, i - Math.floor((x - left) / gap + .6)), last = Math.min(view.length - 1, i + Math.floor((left + w - x) / gap + .6)); let edge = y;
            for (let j = first; j <= last; j++) { const q = main.priceToCoordinate((j === i ? bar : view[j])[m.under ? 3 : 2] * drawnK); if (q !== null) edge = m.under ? Math.max(edge, q) : Math.min(edge, q); }
            let cy = edge + dir * (used + 7); if (hits(left, cy - 8, left + w, cy + 8)) cy += dir * 17; return Math.abs(cy - y) > 46 || cy < 30 || cy > floor || hits(left, cy - 8, left + w, cy + 8) ? null : [left, cy];
          };
          const spot = place(x - w / 2) || place(x - w + gap * .5); if (!spot) continue; const [left, cy] = spot;
          if (Math.abs(cy - y) > 20) { g.strokeStyle = hue('--line-2'); g.lineWidth = 1; g.beginPath(); g.moveTo(x, cy - dir * 8); g.lineTo(x, y + dir * (used > 6 ? used : 3)); g.stroke(); }
          g.globalAlpha = .84; g.fillStyle = paper; g.beginPath(); g.roundRect(left, cy - 8, w, 16, 5); g.fill(); g.globalAlpha = 1; g.fillStyle = hue(m.side === 'buy' ? '--up' : '--down'); g.beginPath(); const up = m.side === 'buy', tx = left + 7.5; g.moveTo(tx - 3.5, cy + (up ? 2.5 : -2.5)); g.lineTo(tx + 3.5, cy + (up ? 2.5 : -2.5)); g.lineTo(tx, cy + (up ? -3 : 3)); g.fill();
          g.fillStyle = hue('--ink-2'); g.textAlign = 'left'; g.fillText(words, left + 14, cy + .5); g.textAlign = 'center'; stack.set(key, used + 16); placed.push([left, cy - 8, left + w, cy + 8]); this.spots.push({ x: left + w / 2, y: cy, r: 16, m });
        }
      }
      g.restore(); if (more) requestAnimationFrame(() => this.host?.requestUpdate());
    }
  };
  function marks() {
    if (!main) return; if (!view.length) return dots.set([]); const x = current(), first = view[0][0] * 1000, by = new Map(), list = R.on ? R.fills : conf().fills ? engine.S.trades.filter(t => t.mint === x?.mint && t.time >= first && t.reason !== 'Written off') : [];
    const put = (t, o) => { const i = nearest(view, t.time / 1000); if (i < 0) return; const b = view[i], id = b[0] + t.side + (o.own ? '' : 'w'), had = by.get(id); if (had) { had.n++; had.usd += o.usd; had.list.push(t); return; } by.set(id, { id, bar: b[0], time: t.time, side: t.side, under: o.own === (t.side === 'buy'), n: 1, list: [t], ...o }); };
    for (const t of [...list].reverse()) put(t, { own: true, usd: t.usd || t.quantity * t.fill || 100 });
    if (!R.on && conf().whales && x?.pool === shown.pool) for (const w of whales(x, Math.max(first, bars.length && state === 'live' ? (bars.at(-1)[0] + size()) * 1000 : first))) put({ time: w.t, side: w.side, price: w.p }, { own: false, usd: w.v });
    dots.set([...by.values()]);
  }
  // Trades big enough to bend the candle: at least 2% of what one side of the pool holds. The largest few are enough.
  function whales(x, from) { const deep = Market.depth(x)?.usd; if (!deep) return []; const least = Math.max(150, deep * .02); return Feed.since(shown.pool, from).filter(t => !t.q && t.v >= least).sort((a, b) => b.v - a.v).slice(0, phone.matches ? 5 : 9); }
  // Tap a mark to read it.
  function tapped(e) {
    if (!e.point || R.on) return; const hit = dots.spots.map(s => ({ s, d: Math.hypot(s.x - e.point.x, s.y - e.point.y) })).filter(h => h.d < h.s.r + 4).sort((a, b) => a.d - b.d)[0]; if (!hit) return;
    const m = hit.s.m, t = m.list[0], s = supply(), box = $('chart').getBoundingClientRect(), when = clockText(t.time), at = p => num(s) && prefs().unit === 'cap' ? money(p * s) + ' MC' : priceText(p); buzz(6);
    if (!m.own) return openMenu([{ head: (m.side === 'buy' ? 'Large buy' : 'Large sale') + ' · ' + usd(m.usd) + (m.n > 1 ? ' in ' + m.n + ' trades' : '') }, { head: when + ' at ' + at(t.price) }], { x: box.left + e.point.x + 14, y: box.top + e.point.y });
    const q = m.list.reduce((a, t) => a + t.quantity, 0), fill = m.list.reduce((a, t) => a + t.quantity * t.fill, 0) / q, pnl = m.list.reduce((a, t) => a + (t.pnl || 0), 0), moved = (m.list.reduce((a, t) => a * (1 + (t.moved || 0) / 100), 1) - 1) * 100, x = onScreen();
    openMenu([{ head: (m.side === 'buy' ? 'You bought ' : 'You sold ') + usd(m.usd) + (m.n > 1 ? ' in ' + m.n + ' fills' : '') }, { head: when + ' at ' + at(fill) }, Math.abs(moved) >= .05 && { head: 'Moved the price ' + pct(moved) }, m.side === 'sell' ? { head: 'Profit ' + gain(pnl) } : x?.price && { head: 'Since then ' + pct((x.price / fill - 1) * 100) }].filter(Boolean), { x: box.left + e.point.x + 14, y: box.top + e.point.y });
  }

  /* ---------- lines ---------- */
  function wanted() {
    if (R.on) return R.qty > 0 ? [{ id: 'avg', price: R.cost / R.qty, color: '--accent', title: 'Avg' }] : [];
    const out = [], S = engine.S, p = S.positions[now.pool], real = current(), small = phone.matches; if (state === 'loading') return out;
    if (!DEMO && real?.price && Math.abs(engine.pushAt(now.pool)) >= .01) out.push({ id: 'real', price: real.price, color: '--ink-3', title: small ? 'Real' : 'Real market', style: 1 }); // so your own spike is never mistaken for the market
    if (!conf().lines) return out;
    if (p) {
      out.push({ id: 'avg', price: p.entry, color: '--accent', title: small ? 'Avg' : 'Avg cost' }); // the profit is in the panel, where your own spike is left out of it
      for (const r of p.exits || []) if (!r.done) { const sl = r.type === 'sl', trail = r.type === 'trail', tag = (sl ? 'Stop ' : trail ? 'Trail ' : small ? '' : 'Target ') + (r.type === 'tp' ? '+' : MINUS) + (+r.at.toFixed(1)) + '%'; out.push({ id: 'x' + r.id, price: trail ? (r.high || p.entry) * (1 - r.at / 100) : p.entry * (1 + (sl ? -1 : 1) * r.at / 100), color: sl ? '--down' : trail ? '--amber' : '--up', title: tag, name: q => trail ? tag : (sl ? 'Stop ' : 'Target ') + pct((q / p.entry - 1) * 100), set: trail ? null : q => { const move = (q / p.entry - 1) * 100; if (sl ? move >= 0 || move <= -100 : move <= 0) throw Error(sl ? 'A stop has to sit below your average cost.' : 'A target has to sit above your average cost.'); r.at = +Math.abs(move).toFixed(2); engine.setExits(p.pool, p.exits.filter(e => !e.done)); return (sl ? 'Stop' : 'Target') + ' moved to ' + pct(move); } }); }
    }
    for (const o of S.limits) if (o.pool === now.pool && o.status === 'Working') out.push({ id: 'o' + o.id, price: o.limit, color: '--blue', title: o.side === 'buy' ? 'Buy ' + usd(o.amount) : 'Sell ' + (o.pct ? o.pct + '%' : ''), set: q => { o.limit = q; const x = current(); if (x?.price) o.when = q <= engine.paper(x).price ? 'lte' : 'gte'; return 'Order moved to ' + (num(supply()) ? money(q * supply()) : priceText(q)); } });
    for (const a of S.alerts) if (a.pool === now.pool && !a.hit) { const s = supply(), price = a.metric === 'cap' ? a.value / s : a.value; if (num(price)) out.push({ id: 'a' + a.id, price, color: '--ink-3', title: 'Alert', style: 1, set: q => { a.value = a.metric === 'cap' ? q * s : q; const x = current(); if (x?.price) a.when = q <= x.price ? 'lte' : 'gte'; return 'Alert moved to ' + (a.metric === 'cap' ? money(a.value) : priceText(q)); } }); }
    return out;
  }
  function orderLines() {
    if (!main || drag) return; const want = wanted(), ids = new Set(want.map(w => w.id)); for (const [id, l] of lines) if (!ids.has(id)) { main.removePriceLine(l.line); lines.delete(id); }
    for (const w of want) { const o = { price: toAxis(w.price), color: hue(w.color), lineWidth: 1, lineStyle: w.style ?? 2, axisLabelVisible: true, title: w.title }, had = lines.get(w.id); if (had) { const was = had.line.options(); if (was.price !== o.price || was.title !== o.title || was.color !== o.color) had.line.applyOptions(o); had.spec = w; } else lines.set(w.id, { line: main.createPriceLine(o), spec: w }); }
  }
  function wireDrag(box) {
    const near = (e, reach) => { let best = null, d = reach; const y = e.clientY - box.getBoundingClientRect().top; for (const l of lines.values()) { if (!l.spec.set) continue; const c = main.priceToCoordinate(l.line.options().price); if (c !== null && Math.abs(c - y) < d) { d = Math.abs(c - y); best = l; } } return best; };
    const priceAt = e => { const v = main.coordinateToPrice(e.clientY - box.getBoundingClientRect().top); return v > 0 ? fromAxis(v) : null; };
    let press = null;
    box.addEventListener('pointerdown', e => {
      if (e.button || R.on) return; const hit = near(e, e.pointerType === 'mouse' ? 6 : 14);
      if (hit) { drag = { ...hit, at: null }; chart.applyOptions({ handleScroll: false, handleScale: false }); box.setPointerCapture(e.pointerId); e.stopPropagation(); buzz(8); return; }
      if (e.pointerType !== 'mouse') press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; buzz(14); menuAt(priceAt(e), e); }, 520) };
    }, true);
    box.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.t); press = null; } if (drag) { const p = priceAt(e); if (p) { drag.at = p; drag.line.applyOptions({ price: toAxis(p), title: drag.spec.name ? drag.spec.name(p) : drag.spec.title }); } e.stopPropagation(); } else if (e.pointerType === 'mouse') box.style.cursor = near(e, 6) ? 'ns-resize' : ''; }, true);
    const end = () => { if (press) { clearTimeout(press.t); press = null; } if (!drag) return; const d = drag; drag = null; chart.applyOptions(reach()); if (d.at) try { toast(d.spec.set(d.at), { icon: 'target' }); save(); } catch (e) { oops(e); } orderLines(); redraw(); };
    box.addEventListener('pointerup', end, true); box.addEventListener('pointercancel', end, true);
    box.addEventListener('contextmenu', e => { e.preventDefault(); if (!R.on && e.pointerType !== 'touch') menuAt(priceAt(e), e); });
  }
  // Right-click, or press and hold on a phone, to act on the price under the cursor.
  function menuAt(p, e) {
    const x = engine.paper(current()); if (!p || !x?.price) return; chart.applyOptions({ trackingMode: { exitMode: 0 } }); const s = supply(), at = num(s) && prefs().unit === 'cap' ? money(p * s) : priceText(p), pos = engine.S.positions[x.pool], below = p < x.price, move = pos ? (p / pos.entry - 1) * 100 : 0;
    openMenu([{ head: at + ' (' + pct((p / x.price - 1) * 100) + ')' }, { text: (below ? 'Buy the dip' : 'Buy the breakout') + ' here', icon: 'plus', tone: 'buy', run: () => orderFromChart('buy', p) },
      pos && { text: below ? 'Sell if it falls here' : 'Sell when it gets here', icon: 'minus', tone: 'sell', run: () => orderFromChart('sell', p) },
      pos && move < 0 && { text: 'Set my stop here', icon: 'target', run: () => { engine.setExits(x.pool, [...pos.exits.filter(r => !r.done && r.type !== 'sl'), { type: 'sl', at: +Math.min(99, -move).toFixed(2), sell: 100 }]); save(); toast('Stop set at ' + pct(move)); redraw(); orderLines(); } },
      { text: 'Alert me here', icon: 'bell', run: () => { addAlert(current(), 'price', p); } }].filter(Boolean), { x: e.clientX, y: e.clientY, done: () => { chart.applyOptions({ trackingMode: { exitMode: 1 } }); chart.clearCrosshairPosition(); } });
  }

  /* ---------- words on the chart ---------- */
  function legend(e) {
    const el = $('chart-legend'), mine = R.on ? 0 : engine.pushAt(now.pool); if (!view.length || state === 'loading') return paint(el, ''); const t = e?.time, b = t ? view.find(b => local(b[0]) === t) || view.at(-1) : view.at(-1), k = K(), move = (b[4] / b[1] - 1) * 100, full = !phone.matches || !!t, x = $('chart-box').classList.contains('full') && onScreen();
    paint(el, html`${x ? html`<span class="legend-coin"><b>${x.symbol}</b> <b class="${ptone(x.tf?.h1?.change)}">${headline(x)}</b></span>` : ''}${full ? html`<span>O <b>${label(b[1] * k)}</b></span><span>H <b>${label(b[2] * k)}</b></span><span>L <b>${label(b[3] * k)}</b></span><span>C <b class="${tone(move)}">${label(b[4] * k)}</b></span>` : ''}<span class="${tone(move)}">${pct(move, 2)}</span>${b[5] ? html`<span>Vol <b>${money(b[5])}</b></span>` : ''}${Math.abs(mine) >= .0025 ? html`<span class="you">Your impact ${pct(Math.expm1(mine) * 100)}</span>` : ''}`);
  }
  function note() {
    const el = $('chart-note'), rough = state === 'live' && !Market.FAST[shown.frame], wait = Math.ceil((retryAt - Date.now()) / 1000); el.hidden = !(state === 'loading' || rough || (state === 'live' && view.length < 2) || (why && state === 'candles' && Date.now() - at > 90000)); if (el.hidden) return; el.className = 'chart-note' + (state === 'loading' || view.length < 2 ? '' : ' corner');
    paint(el, state === 'loading' ? html`<span class="spin"></span>Loading candles` : view.length < 2 ? html`<span class="spin"></span>Waiting for the first trades` : state === 'live' ? html`<small>${view[0][6] ? 'Grey is an estimate from reported changes. ' : 'Built from live trades. '}${retryAt ? 'Full history in ' + Math.max(1, wait) + 's' : 'Fetching full history'}</small>` : html`<small>${why}. Last candles from ${ago(at)} ago.</small>`);
  }

  /* ---------- replay ---------- */
  // Steps through real past candles with its own practice cash. The main portfolio is never touched.
  const COST = () => (Math.max(engine.S.fee, 0) + 0.5) / 100;
  function startReplay() {
    if (state !== 'candles' || bars.length < 60) return oops(Error('Replay needs at least 60 candles. Try a shorter interval.')); const from = Math.max(30, Math.floor(bars.length * .3));
    Object.assign(R, { on: true, i: from, from, cash: 1000, qty: 0, cost: 0, fills: [], playing: false, speed: R.speed || 2, done: false }); dots.reset(); draw(true); redraw();
  }
  function stopReplay() { clearInterval(R.timer); R.on = false; dots.reset(); draw(true); load(true); redraw(); }
  function step() { if (!R.on || R.i >= bars.length - 1) { clearInterval(R.timer); R.playing = false; R.done = true; redraw('replay'); return; } R.i++; const k = K(), b = bars[R.i]; main.update(point(b, k)); if (conf().volume) vol.update(volume(b)); view = bars.slice(0, R.i + 1); indicators(k); legend(); redraw('replay'); }
  function run() { clearInterval(R.timer); if (R.playing) R.timer = setInterval(step, 1000 / R.speed); }
  const last = () => bars[R.i]?.[4] || 0, worth = () => R.cash + R.qty * last();
  Object.assign(act, {
    'replay': () => R.on ? stopReplay() : startReplay(),
    'replay-play': () => { if (R.done) return startReplay(); R.playing = !R.playing; run(); redraw('replay'); }, 'replay-step': () => { R.playing = false; run(); step(); },
    'replay-speed': el => { R.speed = Number(el.dataset.v); run(); redraw('replay'); },
    'replay-buy': el => { const spend = R.cash * Number(el.dataset.v) / 100; if (spend < 1) return; const c = COST(); R.qty += spend * (1 - c) / last(); R.cost += spend; R.cash -= spend; R.fills.push({ side: 'buy', time: bars[R.i][0] * 1000, usd: spend }); chime.buy(); marks(); orderLines(); redraw('replay'); },
    'replay-sell': el => { const q = R.qty * Number(el.dataset.v) / 100; if (!q) return; const back = q * last() * (1 - COST()), basis = R.cost * q / R.qty; R.cash += back; R.cost -= basis; R.qty -= q; if (R.qty < 1e-12) { R.qty = 0; R.cost = 0; } R.fills.push({ side: 'sell', time: bars[R.i][0] * 1000, usd: back }); back > basis ? chime.win() : chime.loss(); marks(); orderLines(); redraw('replay'); }
  });
  region('replay', ['trade'], () => {
    const el = $('replay'); el.hidden = !R.on; if (!R.on) return; const v = worth(), g = (v / 1000 - 1) * 100, still = bars[R.from]?.[4] ? (last() / bars[R.from][4] - 1) * 100 : 0;
    paint(el, html`<div class="replay-row"><button class="ghost" data-a="replay-play" aria-label="${R.playing ? 'Pause' : 'Play'}">${icon(R.playing ? 'pause' : R.done ? 'replay' : 'play')}</button><button class="ghost" data-a="replay-step" aria-label="Next candle">${icon('step')}</button><div class="seg tight">${[1, 2, 5, 12].map(s => html`<button data-a="replay-speed" data-v="${s}" class="${R.speed === s ? 'on' : ''}">${s}×</button>`)}</div><small>${R.done ? 'End of the recording' : 'Candle ' + (R.i - R.from) + ' of ' + (bars.length - 1 - R.from)}</small></div>
      <div class="replay-row"><div class="four">${[25, 50, 100].map(p => html`<button class="b" data-a="replay-buy" data-v="${p}" ${R.cash < 1 ? raw('disabled') : ''}>Buy ${p}%</button>`)}</div><div class="four">${[50, 100].map(p => html`<button class="s" data-a="replay-sell" data-v="${p}" ${R.qty ? '' : raw('disabled')}>Sell ${p}%</button>`)}</div></div>
      <div class="replay-row score"><span>You <b class="${tone(g)}">${usd(v)} ${pct(g)}</b></span><span>Just holding <b class="${tone(still)}">${pct(still)}</b></span><button class="btn small" data-a="replay">${phone.matches ? 'Leave' : 'Leave replay'}</button></div>`);
  });

  /* ---------- for the rest of the page ---------- */
  function wake() { if (now.view !== 'trade') return; requestAnimationFrame(() => { if (!ensure()) return; if (shown.pool !== now.pool || shown.frame !== frameNow()) load(); else draw(); }); }
  // One of your own trades just filled: push the candle, drop the mark, float the size of the move.
  function touch(t) { if (shown.pool !== now.pool || R.on || now.view !== 'trade' || !chart || !view.length) return; if (!tip) { const b = view.at(-1); tip = { t: b[0], c: b[4], h: b[2], l: b[3] }; } draw(); reveal(); if (t?.pool === shown.pool) pop(t); }
  // New trades turned up. If they belong to candles already on screen, those are rebuilt.
  function heard(late) { if (R.on || shown.pool !== now.pool || !chart) return; if (state === 'live' && bars.length) bars = outline(); if (late || state === 'live') draw(); else live(); }
  return { load, live, look, wake, draw, retry, heard, touch, marks: () => { marks(); orderLines(); }, lines: orderLines, refit: () => draw(true), fitted: () => { chart?.applyOptions(reach()); requestAnimationFrame(() => draw(true)); }, get state() { return state; }, get replaying() { return R.on; }, stopReplay, get at() { return at; }, get source() { return source; }, get view() { return view; } };
})();
const chartLive = () => Chart.live();
