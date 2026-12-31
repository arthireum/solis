/* Price chart. There is one chart for every coin and every case: finished candles, each trade and quote since,
 * your own trades and what they did to the price, order lines you can drag, and bar replay. */

const SIZES = { ...Market.FAST, '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

// Candles as your own trades have left them. unit: dollars per one of what the candles are counted in.
function pressed(list, pool, seconds, unit = 1) {
  const mine = engine.pushes(pool); if (!mine.length) return list; const span = seconds * 1000, first = Math.floor(mine[0][0] / span) * span, end = Date.now(), at = t => engine.pushAt(pool, t);
  return list.map(b => {
    const from = b[0] * 1000; if (from < first) return b; const s0 = at(from - 1), s1 = at(Math.min(from + span - 1, end)), inside = mine.filter(e => e[0] >= from && e[0] < from + span); if (!inside.length && !s0) return b;
    // Nobody knows where inside the candle the real high and low fell, so they are moved as little as possible.
    const least = [s0, s1, ...inside.flatMap(e => [e[1], e[2]])].reduce((a, s) => Math.abs(s) < Math.abs(a) ? s : a), open = b[1] * Math.exp(s0), close = b[4] * Math.exp(s1), touched = inside.flatMap(e => { const p = clamp(e[4] / unit, b[3], b[2]); return [p * Math.exp(e[1]), p * Math.exp(e[2])]; });
    return [b[0], open, Math.max(open, close, b[2] * Math.exp(least), ...touched), Math.min(open, close, b[3] * Math.exp(least), ...touched), close, b[5] + inside.reduce((a, e) => a + e[6], 0), b[6], inside.length ? 1 : 0];
  });
}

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
    chart.subscribeCrosshairMove(e => { legend(e); hover(e); }); chart.subscribeClick(tapped); chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && r.from < 25) older(); });
    chart.timeScale().subscribeSizeChange(w => { if (unfit && w > 0) draw(true); });
    look(); wireDrag(box); return true;
  }
  function build() {
    const type = conf().type; if (!chart || mainType === type) return; mainType = type; lines.clear(); if (main) { main.detachPrimitive(rails); chart.removeSeries(main); }
    const up = css('--up'), down = css('--down'), v = css('--accent');
    main = type === 'candles' ? chart.addSeries(LC.CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false }) : chart.addSeries(LC.AreaSeries, { lineWidth: 2, lineColor: v, topColor: v + '55', bottomColor: v + '00', crosshairMarkerRadius: 4 });
    main.applyOptions({ priceLineWidth: 1, priceLineStyle: 2, lastValueVisible: true }); main.attachPrimitive(rails);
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
  const bend = list => R.on ? list : pressed(list, shown.pool, size(), perUnit());
  const point = (b, k) => { const time = local(b[0]); if (mainType !== 'candles') return { time, value: b[4] * k }; const x = { time, open: b[1] * k, high: b[2] * k, low: b[3] * k, close: b[4] * k }; if (b[6]) x.color = x.wickColor = hue('--line-2'); return x; };
  // Candles you traded in stand out, because your own volume is part of them.
  const volume = b => !b[5] ? { time: local(b[0]) } : ({ time: local(b[0]), value: b[5], color: hue(b[4] >= b[1] ? '--up' : '--down') + (b[7] ? 'e6' : '80') });

  // A page opened straight on a coin can draw before the chart is on screen. The zoom has to wait until there is a width to fill, or
  // hundreds of hair-thin candles would be squeezed in.
  let drawnK = 0, unfit = false;
  function draw(fit) {
    if (!chart || !shown.pool) return; build(); const k = drawnK = K(), c = conf(), was = tip; view = R.on ? bars.slice(0, R.i + 1) : bend(compose());
    const last = view.at(-1)?.[4] * k || 1; main.applyOptions({ priceFormat: { type: 'custom', formatter: label, minMove: 10 ** (Math.floor(Math.log10(last)) - (inCap() ? 3 : 5)) } });
    main.setData(view.map(b => point(b, k))); vol.setData(c.volume ? view.map(volume) : []);
    chart.priceScale('right').applyOptions({ mode: c.log ? 1 : 0 }); indicators(k); orderLines(); marks(); note(); legend();
    if (fit) unfit = !($('chart').clientWidth > 0);
    if (fit && !unfit && view.length) { const wide = $('chart').clientWidth - 64, most = phone.matches ? clamp(Math.floor(wide / 8.4), 28, 60) : clamp(Math.floor(wide / 8), 55, 140), n = clamp(view.length + 1, phone.matches ? 26 : 50, most); chart.timeScale().setVisibleLogicalRange({ from: view.length - n, to: view.length + room() }); chart.priceScale('right').applyOptions({ autoScale: true }); }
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
      for (const old of stage.querySelectorAll('.chart-pop')) old.remove(); const el = document.createElement('div'); el.className = 'chart-pop ' + t.side; el.textContent = (t.side === 'buy' ? 'Your buy ' : 'Your sell ') + pct(t.moved, Math.abs(t.moved) < 10 ? 1 : 0); stage.append(el); // says whose move it was, so nobody takes it for a profit
      const half = ts.options().barSpacing / 2 + 8, wide = el.offsetWidth, right = x + half + wide + 4 <= ts.width(), left = Math.max(4, right ? x + half : x - half - wide), top = left < board.words[2] ? board.words[3] : 4; el.classList.toggle('west', !right); el.style.left = left + 'px'; el.style.top = clamp(y + (t.side === 'buy' ? -27 : -1), top, stage.clientHeight - 60) + 'px';
      hush = b[0]; repaint(); setTimeout(() => { el.remove(); if (!stage.querySelector('.chart-pop')) { hush = null; repaint(); } }, 1900); }, still() ? 0 : 260);
  }

  // Other traders answering you. Each floats off the newest candle: buyers up, sellers down.
  function puff(list) {
    const b = view.at(-1); if (!b || !main || R.on || still() || document.hidden || now.view !== 'trade') return; const stage = $('chart-stage'), ts = chart.timeScale(), x = ts.timeToCoordinate(local(b[0])), y = main.priceToCoordinate((tip?.t === b[0] ? tip.c : b[4]) * drawnK); if (!num(x) || !num(y) || stage.querySelectorAll('.puff').length > 7) return;
    list.forEach(({ side, mark }, i) => { const el = document.createElement('i'); el.className = 'puff ' + side; el.innerHTML = show(mark); stage.append(el); if (!el.offsetWidth) return el.remove(); const at = Math.min(x + ts.options().barSpacing / 2 + 5 + Math.random() * 12, ts.width() - el.offsetWidth - 4); const top = clamp(y - 12, 40, stage.clientHeight - 80); el.style.left = at + 'px'; el.style.top = top + 'px'; el.style.setProperty('--go', Math.round(Math.min(74, side === 'buy' ? top - 6 : stage.clientHeight - top - 34)) + 'px'); el.style.setProperty('--sway', (Math.random() * 16 - 8).toFixed(0) + 'px'); el.style.animationDelay = i * 170 + 'ms'; el.addEventListener('animationend', () => el.remove());
      el.classList.add('go'); // Only now: an animation that already started keeps the distance it started with on screen.
    });
  }

  // Bars left free to the right of the newest candle.
  const room = () => phone.matches ? 4 : 7;
  // After a fill: if you were looking at the newest candle, make sure it has that room.
  function reveal() { const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r || r.to < view.length - 1) return; const to = view.length + room(); if (r.to < to) ts.setVisibleLogicalRange({ from: r.from + (to - r.to), to }); }

  /* ---------- indicators ---------- */
  function ema(view, n) { let e = null; const a = 2 / (n + 1); return view.map((b, i) => { e = e === null ? b[4] : b[4] * a + e * (1 - a); return i < Math.min(n, view.length / 4) ? null : [b[0], e]; }).filter(Boolean); }
  // Anchored to the start of each local day, like most trading terminals. The line stops there and starts afresh, instead of jumping.
  function vwap(view) { let day = '', pv = 0, v = 0, n = 0, last = null; return view.map(b => { const d = new Date(b[0] * 1000).toDateString(); if (d !== day) { if (last && n > 1) last[2] = true; day = d; pv = v = n = 0; } n++; pv += (b[2] + b[3] + b[4]) / 3 * b[5]; v += b[5]; return v ? last = [b[0], pv / v] : null; }).filter(Boolean); }
  function indicators(k) {
    const c = conf(); if (!c.ema1 && !c.ema2 && !c.vwap && !Object.keys(extra).length) return;
    const real = view.filter(b => !b[6]), want = real.length ? { ema1: c.ema1 && [ema(real, 9), '--blue'], ema2: c.ema2 && [ema(real, 21), '--amber'], vwap: c.vwap && [vwap(real), '--violet'] } : {};
    for (const name of ['ema1', 'ema2', 'vwap']) {
      if (!want[name]) { if (extra[name]) { chart.removeSeries(extra[name]); delete extra[name]; } continue; }
      extra[name] = extra[name] || chart.addSeries(LC.LineSeries, { lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); extra[name].applyOptions({ color: css(want[name][1]) }); extra[name].setData(want[name][0].map(([t, v, stop]) => ({ time: local(t), value: v * k, ...(stop && { color: 'transparent' }) })));
    }
  }

  /* ---------- trades on the chart ----------
   * Round B and S marks for your own fills. Small tags for the trades worth knowing about: the coin's creator, wallets you
   * watch, and the few largest orders by anyone else, so a sudden candle explains itself. They are painted on the chart's
   * own canvas and stay with their candle at any zoom. */
  const FONT = 'Archivo, system-ui, sans-serif';
  let horn = null; const mega = () => horn ??= new Path2D(document.querySelector('#i-mega path')?.getAttribute('d') || '');
  const dots = {
    items: [], known: new Set(), spots: [], fresh: null, reset() { this.items = []; this.known = new Set(); this.fresh = null; },
    set(items) {
      const first = !this.known.size; for (const m of items) if (m.own && !this.known.has(m.id + m.n)) { this.known.add(m.id + m.n); if (!first || Date.now() - m.time < 3000) this.fresh = { id: m.id, t: performance.now() }; }
      this.items = items; repaint();
    },
    paint(g, area) {
      this.spots = []; const placed = [...board.taken], mine = [], hits = (a, b, c, d) => placed.some(p => a < p[2] && c > p[0] && b < p[3] && d > p[1]); const scale = chart.timeScale(), gap = scale.options().barSpacing || 6, stack = new Map(), paper = hue('--bg'), more = this.fresh && performance.now() - this.fresh.t < 300; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const m of this.items) {
        const x = scale.timeToCoordinate(local(m.bar)), i = nearest(view, m.bar), bar = i === view.length - 1 && tip?.t === m.bar ? shape(view[i]) : view[i], y = bar && main.priceToCoordinate(bar[m.under ? 3 : 2] * drawnK); if (!num(y) || m.bar === hush && !m.own) continue; if (x === null || x < -20 || x > area.width + 20) continue;
        const key = m.bar + (m.under ? 'u' : 'o'), used = stack.get(key) || 6, dir = m.under ? 1 : -1;
        if (m.own) {
          let r = clamp(7 + Math.log10(Math.max(10, m.usd)) - 1 + (m.n > 1 ? 1.5 : 0), 7.5, 12); if (gap < 3) r = 7; let cy = y + dir * (used + r);
          for (let n = 0; n < 6 && mine.some(o => Math.hypot(o[0] - x, o[1] - cy) < o[2] + r + 1.5); n++) cy += dir * 5; // candles next to each other: step aside instead of covering the last mark
          cy = clamp(cy, r + 2, area.height - r - 2); const grow = more && this.fresh.id === m.id ? Math.min(1, (performance.now() - this.fresh.t) / 260) : 1, pr = r * (grow < 1 ? .3 + .7 * grow + .35 * Math.sin(grow * Math.PI) : 1), color = hue(m.side === 'buy' ? '--up' : '--down');
          if (Math.abs(cy - y) > used + r + 6) { g.strokeStyle = color; g.globalAlpha = .55; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + dir * 3); g.lineTo(x, cy - dir * r); g.stroke(); g.globalAlpha = 1; }
          g.beginPath(); g.arc(x, cy, pr + 2, 0, 7); g.fillStyle = paper; g.fill(); g.beginPath(); g.arc(x, cy, pr, 0, 7); g.fillStyle = color; g.fill();
          const word = (m.side === 'buy' ? 'B' : 'S') + (m.n > 1 ? m.n : ''); g.fillStyle = hue(m.side === 'buy' ? '--up-ink' : '--down-ink'); g.font = `750 ${(word.length > 2 ? r * .82 : word.length > 1 ? r * .95 : r * 1.2).toFixed(1)}px ${FONT}`; g.fillText(word, x, cy + .5);
          stack.set(key, Math.abs(cy - y) + r + 4); mine.push([x, cy, r]); placed.push([x - r - 2, cy - r - 2, x + r + 2, cy + r + 2]); this.spots.push({ x, y: cy, r: r + 8, m });
        } else if (m.call) {
          // A small round badge above the candle: the caller's initials, or a megaphone for one of yours.
          const c = m.list[0].call, r = 8.5, cy = Math.max(r + 2, y - used - r - 1), left = x - r, right = x + r + (m.n > 1 ? 11 : 0); if (gap < 2.2 && c.by !== 'me' || hits(left, cy - r, right, cy + r)) continue;
          g.beginPath(); g.arc(x, cy, r + 1.5, 0, 7); g.fillStyle = paper; g.fill(); g.beginPath(); g.arc(x, cy, r, 0, 7); g.fillStyle = c.by === 'me' ? hue('--accent') : Calls.hueOf(c.by); g.fill(); g.fillStyle = c.by === 'me' ? hue('--accent-ink') : '#10141e';
          if (c.by === 'me') { const k = 11.5 / 256; g.save(); g.translate(x - 5.75, cy - 5.75); g.scale(k, k); g.fill(mega()); g.restore(); } else { g.font = `750 8.5px ${FONT}`; g.fillText(Calls.initials(c.by), x, cy + .5); }
          if (m.n > 1) { g.textAlign = 'left'; g.font = `700 10px ${FONT}`; g.fillStyle = hue('--ink-2'); g.fillText('+' + (m.n - 1), x + r + 3, cy + .5); g.textAlign = 'center'; }
          stack.set(key, y - cy + r + 3); placed.push([left - 1, cy - r - 1, right + 1, cy + r + 1]); this.spots.push({ x, y: cy, r: r + 6, m });
        } else if (gap >= (m.who ? 2 : 3.5)) {
          const words = '$' + short(m.usd), who = m.who || ''; g.font = `700 10.5px ${FONT}`; const lead = who ? g.measureText(who).width + 5 : 0; g.font = `650 10.5px ${FONT}`; const w = g.measureText(words).width + 19 + lead, floor = area.height * (conf().volume ? .8 : .97) - 8, far = who ? 78 : 46;
          // Next to its candle and clear of every other one. If that takes it too far away it is left out, so the candles stay readable.
          const place = want => {
            const left = clamp(want, 2, Math.max(2, area.width - w - 2)), first = Math.max(0, i - Math.floor((x - left) / gap + .6)), last = Math.min(view.length - 1, i + Math.floor((left + w - x) / gap + .6)); let edge = y;
            for (let j = first; j <= last; j++) { const q = main.priceToCoordinate((j === i ? bar : view[j])[m.under ? 3 : 2] * drawnK); if (q !== null) edge = m.under ? Math.max(edge, q) : Math.min(edge, q); }
            let cy = edge + dir * (used + 7); for (let n = 0; n < (who ? 3 : 1) && hits(left, cy - 8, left + w, cy + 8); n++) cy += dir * 17; return Math.abs(cy - y) > far || cy < 10 || cy > floor || hits(left, cy - 8, left + w, cy + 8) ? null : [left, cy];
          };
          const spot = place(x - w / 2) || place(x - w + gap * .5) || (who && place(x - gap * .5)); if (!spot) continue; const [left, cy] = spot, up = m.side === 'buy', tx = left + 7.5 + lead;
          if (Math.abs(cy - y) > 20) { g.strokeStyle = hue('--line-2'); g.lineWidth = 1; g.beginPath(); g.moveTo(x, cy - dir * 8); g.lineTo(x, y + dir * (used > 6 ? used : 3)); g.stroke(); }
          g.globalAlpha = who ? 1 : .84; g.fillStyle = who ? hue('--raise') : paper; g.beginPath(); g.roundRect(left, cy - 8, w, 16, 5); g.fill(); g.globalAlpha = 1; g.fillStyle = hue(up ? '--up' : '--down'); g.beginPath(); g.moveTo(tx - 3.5, cy + (up ? 2.5 : -2.5)); g.lineTo(tx + 3.5, cy + (up ? 2.5 : -2.5)); g.lineTo(tx, cy + (up ? -3 : 3)); g.fill();
          g.textAlign = 'left'; if (who) { g.font = `700 10.5px ${FONT}`; g.fillStyle = hue(who === DEV ? '--amber' : '--blue'); g.fillText(who, left + 5, cy + .5); g.font = `650 10.5px ${FONT}`; } g.fillStyle = hue('--ink-2'); g.fillText(words, tx + 6.5, cy + .5); g.textAlign = 'center'; stack.set(key, used + 16); placed.push([left, cy - 8, left + w, cy + 8]); this.spots.push({ x: left + w / 2, y: cy, r: 16, m });
        }
      }
      if (more) requestAnimationFrame(repaint);
    }
  };
  function marks() {
    if (!main) return; if (!view.length) return dots.set([]); const x = current(), first = view[0][0] * 1000, by = new Map(), list = R.on ? R.fills : conf().fills ? engine.S.trades.filter(t => t.mint === x?.mint && t.time >= first && t.reason !== 'Written off') : [];
    const put = (t, o) => { const i = nearest(view, t.time / 1000); if (i < 0) return; const b = view[i], id = b[0] + t.side + (o.own ? '' : 'w' + (o.who || '')), had = by.get(id); if (had) { had.n++; had.usd += o.usd; had.list.push(t); return; } by.set(id, { id, bar: b[0], time: t.time, side: t.side, under: o.own === (t.side === 'buy'), n: 1, list: [t], ...o }); };
    for (const t of [...list].reverse()) put(t, { own: true, usd: t.usd || t.quantity * t.fill || 100 });
    if (!R.on && conf().calls && x?.pool === shown.pool) for (const c of Calls.on(shown.pool, first)) put({ time: c.at, side: 'buy', price: c.price, call: c }, { own: false, who: 'call', call: true, usd: 0, under: false });
    if (!R.on && x?.pool === shown.pool) {
      const names = people(x, first), told = new Set(names.map(w => w.at + w.side)); for (const w of names) put({ time: w.at, side: w.side, price: w.price }, { own: false, who: w.who, usd: w.usd });
      if (conf().whales) for (const w of whales(x, Math.max(first, bars.length && state === 'live' ? (bars.at(-1)[0] + size()) * 1000 : first))) if (!told.has(w.t + w.side)) put({ time: w.t, side: w.side, price: w.p }, { own: false, usd: w.v });
    }
    dots.set([...by.values()]);
  }
  // Trades big enough to bend the candle: at least 2% of what one side of the pool holds. The largest few are enough.
  function whales(x, from) { const deep = Market.depth(x)?.usd; if (!deep) return []; const least = Math.max(150, deep * .02); return Feed.since(shown.pool, from).filter(t => !t.q && t.v >= least).sort((a, b) => b.v - a.v).slice(0, phone.matches ? 5 : 9); }
  // Trades by the creator and by wallets you watch. The trade tape says who did what, and the simulator also remembers what its
  // creators did earlier.
  function people(x, from) {
    const c = conf(), dev = creatorOf(x), names = namesFor(x, { dev: c.dev, watched: c.watched }); if (!names.size) return [];
    const tape = tapes.get(shown.pool)?.data || [], old = c.dev && dev && sim() ? window.SolisPractice.creator(shown.pool, from).map(t => ({ ...t, wallet: dev })) : [], seen = new Set();
    return [...old, ...tape].filter(t => names.has(t.wallet) && t.at >= from && t.usd >= 1 && !seen.has(t.at + t.side) && seen.add(t.at + t.side)).sort((a, b) => b.at - a.at).slice(0, phone.matches ? 8 : 16).map(t => ({ ...t, who: names.get(t.wallet) }));
  }
  const said = p => num(supply()) && prefs().unit === 'cap' ? money(p * supply()) + ' MC' : priceText(p); // a price in the words the page is using right now
  // What a mark has to say when you point at it or tap it.
  function told(m) {
    if (m.call) return Calls.told(m.list); const t = m.list[0], when = clockText(t.time), buy = m.side === 'buy'; if (!m.own) return [(m.who === DEV ? 'The creator ' + (buy ? 'bought ' : 'sold ') : m.who ? m.who + (buy ? ' bought ' : ' sold ') : buy ? 'Large buy, ' : 'Large sale, ') + usd(m.usd) + (m.n > 1 ? ' in ' + m.n + ' trades' : ''), when + ' at ' + said(t.price)];
    if (R.on) return [(buy ? 'Bought ' : 'Sold ') + usd(m.usd)];
    const q = m.list.reduce((a, t) => a + t.quantity, 0), fill = m.list.reduce((a, t) => a + t.quantity * t.fill, 0) / q, pnl = m.list.reduce((a, t) => a + (t.pnl || 0), 0), moved = (m.list.reduce((a, t) => a * (1 + (t.moved || 0) / 100), 1) - 1) * 100, x = onScreen();
    return [(buy ? 'You bought ' : 'You sold ') + usd(m.usd) + (m.n > 1 ? ' in ' + m.n + ' trades' : ''), when + ' at ' + said(fill), Math.abs(moved) >= .05 && 'Moved the price ' + pct(moved), !buy ? 'Profit ' + gain(pnl) : x?.price && 'Since then ' + pct((x.price / fill - 1) * 100), Crowd.note(m.list)].filter(Boolean);
  }
  const markAt = (p, pad = 0) => dots.spots.map(s => ({ s, d: Math.hypot(s.x - p.x, s.y - p.y) })).filter(h => h.d < h.s.r + pad).sort((a, b) => a.d - b.d)[0]?.s;
  let picked = null; // set while the admin panel waits for a spot on the chart
  function tapped(e) {
    if (!e.point) return; if (picked) { const f = picked, v = main.coordinateToPrice(e.point.y); picked = null; return f(num(v) && v > 0 ? fromAxis(v) : null); } const p = e.point, box = $('chart').getBoundingClientRect(), beside = { x: box.left + p.x + 14, y: box.top + p.y }, cross = !R.on && crossAt(p); if (cross) return takeOff(cross.spec);
    const l = labelAt(p, 2); if (l?.spec.tell) { buzz(6); return openMenu(l.spec.tell().filter(Boolean), beside); } const s = markAt(p, 4); if (s && !R.on) { buzz(6); openMenu(told(s.m).map(head => ({ head })), beside); }
  }
  // With a mouse, pointing at a mark is enough.
  function hover(e) {
    const el = $('chart-tip'), s = e?.point && !drag && canHover.matches && !labelAt(e.point, 2) && markAt(e.point, -5); el.hidden = !s; if (!s) return; paint(el, told(s.m).map((t, i) => i ? html`<small>${t}</small>` : html`<b class="${s.m.side === 'buy' ? 'up' : 'down'}">${t}</b>`));
    const w = el.offsetWidth, h = el.offsetHeight, wide = chart.timeScale().width(), deep = $('chart').clientHeight; el.style.left = clamp(s.x + s.r + 4 + w > wide ? s.x - s.r - 4 - w : s.x + s.r + 4, 4, Math.max(4, wide - w)) + 'px'; el.style.top = clamp(s.y - h / 2, 4, deep - h - 4) + 'px';
  }

  /* ---------- lines ----------
   * Your average entry and exit, targets, stops, orders and alerts. The chart library writes each price on the axis. The lines
   * and their labels are painted here: a label can then say how you are doing, be dragged or crossed out, and never sits on
   * the newest candle. */
  let order = []; const board = { taken: [], words: [0, 0, 0, 0] };
  const repaint = () => rails.host?.requestUpdate();
  const ride = () => { const x = current(); return x && x.pool === now.pool ? engine.ride(x.pool, x.mint) : null; };
  // The highest price the coin ever had. Only known when its whole life is loaded, or in the simulator, which remembers.
  let high = { pool: null, at: 0, p: null };
  function peakOf(x) {
    if (high.pool === shown.pool && Date.now() - high.at < 4000) return high.p; const whole = sim() || (state === 'candles' && x?.created && bars.length && (ended || bars[0][0] * 1000 <= x.created + size() * 2000)), unit = perUnit(); let p = sim() ? window.SolisPractice.peak(shown.pool) || 0 : 0;
    if (whole) for (const b of view) if (!b[6] && b[2] * unit > p) p = b[2] * unit; high = { pool: shown.pool, at: Date.now(), p: whole && p > 0 ? p : null }; return high.p;
  }
  function wanted() {
    const small = phone.matches, c = conf(), out = [], cash = v => small || prefs().hideAmounts ? '' : gain(v) + ' ', times = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
    if (R.on) {
      const p = bars[R.i]?.[4] || 0; if (R.qty > 0 && c.entry) { const e = R.cost / R.qty, g = (p / e - 1) * 100; out.push({ id: 'entry', price: e, color: '--accent', ink: '--accent-ink', name: 'Avg entry', value: pct(g), tone: ptone(g), near: .9, pin: true, from: R.since, tell: () => [{ head: 'Average entry in this replay' }] }); }
      if (R.gone > 0 && c.exit) { const g = (R.back / R.basis - 1) * 100; out.push({ id: 'exit', price: R.back / R.gone, color: '--ink-2', ink: '--bg', name: 'Avg exit', value: pct(g), tone: ptone(g), near: .9, past: !(R.qty > 0), pin: true, from: R.since, to: R.until, tell: () => [{ head: 'Average exit in this replay' }] }); } return out;
    }
    if (state === 'loading' || state === 'idle') return out; const S = engine.S, p = S.positions[now.pool], real = current(), seen = onScreen()?.price, r = ride(), first = view.length ? view[0][0] * 1000 : Infinity;
    if (r && (r.open || r.to >= first)) {
      const old = !r.open, when = { from: r.from, to: r.to, past: old, pin: true, near: .9 };
      if (c.entry) out.push({ id: 'entry', price: r.entry, color: '--accent', ink: '--accent-ink', name: 'Avg entry', value: old ? said(r.entry).replace(' MC', '') : r.p.dead ? 'No liquidity' : cash(r.up) + pct(r.upPct), tone: old ? '' : ptone(r.upPct), ...when, tell: () => [{ head: 'Average entry ' + said(r.entry) }, { head: 'What you paid per coin on average, fees included' + (r.buys ? '. ' + times(r.buys, 'buy') + ', ' + hide(usd(r.bought)) : '') + '.' }, { head: old ? 'This trade is finished.' : 'Above this line you are up, below it you are down.' }, r.open && { text: 'Take profit and stop loss', icon: 'target', run: () => act['exits-pos']({ dataset: { p: now.pool } }) }] });
      if (c.exit && r.exit) out.push({ id: 'exit', price: r.exit, color: '--ink-2', ink: '--bg', name: 'Avg exit', value: old ? said(r.exit).replace(' MC', '') + ' ' + pct(r.madePct) : cash(r.made) + pct(r.madePct), tone: ptone(r.madePct), ...when, from: r.trip?.firstOut || r.from, tell: () => [{ head: 'Average exit ' + said(r.exit) }, { head: 'What you got per coin on average, after fees' + (r.sells ? '. ' + times(r.sells, 'sell') + ', ' + hide(usd(r.sold)) : '') + '.' }, { head: (r.made >= 0 ? 'Profit' : 'Loss') + ' on what you sold: ' + (prefs().hideAmounts ? '' : gain(r.made) + ', ') + pct(r.madePct) }] });
    }
    if (c.lines && p) for (const rule of p.exits || []) if (!rule.done) {
      const sl = rule.type === 'sl', trail = rule.type === 'trail', head = sl ? 'SL ' : trail ? 'Trail ' : 'TP ', full = sl ? 'Stop loss' : trail ? 'Trailing stop' : 'Take profit', part = rule.sell < 100 ? 'Sell ' + rule.sell + '%' : small ? '' : 'Sell all', price = trail ? (rule.high || p.entry) * (1 - rule.at / 100) : p.entry * (1 + (sl ? -1 : 1) * rule.at / 100), rest = () => p.exits.filter(e => !e.done && e.id !== rule.id), waits = !sl && !trail && seen >= price && real?.price < price;
      out.push({ id: 'x' + rule.id, price, color: sl ? '--down' : trail ? '--amber' : '--up', ink: sl ? '--down-ink' : trail ? '--bg' : '--up-ink', name: head + (rule.type === 'tp' ? '+' : MINUS) + +rule.at.toFixed(1) + '%', value: part, near: .55, edge: true,
        moved: trail ? null : q => head + pct((q / p.entry - 1) * 100), set: trail ? null : q => { const move = (q / p.entry - 1) * 100; if (sl ? move >= 0 || move <= -100 : move <= 0) throw Error(sl ? 'A stop loss has to sit below your average entry.' : 'A take profit has to sit above your average entry.'); rule.at = Math.max(.1, +Math.abs(move).toFixed(1)); engine.setExits(p.pool, p.exits.filter(e => !e.done)); return full + ' moved to ' + pct(move); },
        cut: () => { const was = p.exits.map(e => ({ ...e })); engine.setExits(p.pool, rest()); return { text: full + ' removed', undo: () => { if (S.positions[p.pool]) S.positions[p.pool].exits = was; } }; },
        tell: () => [{ head: full + ' at ' + said(price) }, { head: 'Sells ' + (rule.sell < 100 ? rule.sell + '%' : 'everything') + (sl || trail ? ' if the price falls here.' : ' when the price gets here.') + (trail ? ' It follows the price up and never moves down.' : ' Drag it to move it.') }, waits && { head: 'Only your own buy has pushed the price past it. It waits for other people to get there.' }, { text: 'Edit', icon: 'edit', run: () => act['exits-pos']({ dataset: { p: p.pool } }) }] });
    }
    if (c.lines) for (const o of S.limits) if (o.pool === now.pool && o.status === 'Working') {
      const buy = o.side === 'buy', kind = buy ? (o.when === 'gte' ? 'Buy stop' : 'Buy limit') : o.when === 'lte' ? 'Sell stop' : 'Sell limit', much = buy ? hide(usd(o.amount)) : o.pct ? o.pct + '%' : ''; out.push({ id: 'o' + o.id, price: o.limit, color: '--blue', ink: '--bg', name: small ? (buy ? 'Buy' : 'Sell') : kind, value: much, near: .4, edge: true,
        set: q => { o.limit = q; const x = current(); if (x?.price) o.when = q <= engine.paper(x).price ? 'lte' : 'gte'; return 'Order moved to ' + said(q); }, cut: () => { engine.cancel(o.id); return { text: 'Order canceled', undo: () => { o.status = 'Working'; delete o.lastError; } }; },
        tell: () => [{ head: kind + ' at ' + said(o.limit) }, { head: (buy ? 'Buys ' : 'Sells ') + much + (o.when === 'lte' ? ' if the price falls here.' : ' when the price gets here.') + ' Drag it to move it.' }] });
    }
    if (c.lines) for (const a of S.alerts) if (a.pool === now.pool && !a.hit) { const s = supply(), price = a.metric === 'cap' ? a.value / s : a.value; if (num(price)) out.push({ id: 'a' + a.id, price, color: '--ink-3', ink: '--bg', name: 'Alert', near: .25, dots: true, set: q => { a.value = a.metric === 'cap' ? q * s : q; const x = current(); if (x?.price) a.when = q <= x.price ? 'lte' : 'gte'; return 'Alert moved to ' + said(q); }, cut: () => { const at = S.alerts.indexOf(a); S.alerts.splice(at, 1); return { text: 'Alert removed', undo: () => S.alerts.splice(at, 0, a) }; }, tell: () => [{ head: 'Alert at ' + said(price) }, { head: 'You hear about it when the price gets here. Drag it to move it.' }] }); }
    if (!DEMO && real?.price && Math.abs(engine.pushAt(now.pool)) >= .01) out.push({ id: 'real', price: real.price, color: '--ink-3', ink: '--bg', name: small ? 'Real' : 'Real price', dots: true, near: .9, tell: () => [{ head: 'The real market is at ' + said(real.price) }, { head: modeText('The rest of the move is your own paper trade. It fades as real trades come in.', 'Your price impact fades as other trades come in.') }] }); // so your own spike is never mistaken for the market
    const aim = Admin.goal(); if (aim) out.push({ id: 'goal', price: aim.price, color: '--ink-3', ink: '--bg', name: aim.name, value: said(aim.price).replace(' MC', ''), dots: true, near: .9, pin: true, tell: () => [{ head: 'On its way to ' + said(aim.price) }] });
    const top = c.peak && seen && peakOf(real); if (top > seen * 1.01) out.push({ id: 'peak', price: top, color: '--ink-3', ink: '--bg', name: 'ATH', value: pct((seen / top - 1) * 100, 0), dots: true, quiet: true, tell: () => [{ head: 'All-time high ' + said(top) }, { head: 'The highest this coin has traded. The price is ' + pct((seen / top - 1) * 100, 0) + ' from it now.' }] });
    return out;
  }
  function orderLines() {
    if (!main || drag) return; const want = wanted(), ids = new Set(want.map(w => w.id)); for (const [id, l] of lines) if (!ids.has(id)) { main.removePriceLine(l.line); lines.delete(id); }
    order = want.map(w => { const o = { price: toAxis(w.price), color: hue(w.color), lineVisible: false, axisLabelVisible: !w.past && !w.quiet, title: '' }, had = lines.get(w.id); if (had) { const was = had.line.options(); if (was.price !== o.price || was.color !== o.color || was.axisLabelVisible !== o.axisLabelVisible) had.line.applyOptions(o); had.spec = w; } else lines.set(w.id, { line: main.createPriceLine(o), spec: w }); return lines.get(w.id); }); repaint();
  }
  // Where everything goes this frame. A label sits at the left edge, on its own line. If another one is in the way it steps just
  // over or under it, in the order of the lines, and a short stroke leads to its line. Failing that it moves right, then further off.
  // Your average prices and your orders are never out of sight: past the top or the bottom, the label waits there with an arrow.
  function plan(g, area) {
    const tall = phone.matches ? 20 : 19, last = area.width * (phone.matches ? .8 : .6), hit = (a, b, c, d) => board.taken.find(p => a < p[2] && c > p[0] && b < p[3] && d > p[1]); board.taken = [board.words, [0, area.height - 32, 48, area.height], ...(Crowd.covers ? [Crowd.covers] : [])];
    for (const l of order) {
      const s = l.spec, moving = drag?.spec.id === s.id && drag.at, y = main.priceToCoordinate(toAxis(moving || s.price)); l.y = y; l.box = l.cross = null; if (!num(y)) continue; l.off = y < 0 ? -1 : y > area.height ? 1 : 0; if (l.off && !s.pin && !s.edge) continue;
      l.name = moving && s.moved ? s.moved(moving) : s.name; l.value = moving && s.moved ? '' : (l.off ? (l.off < 0 ? '↑ ' : '↓ ') : '') + (s.value || ''); g.font = `700 10.5px ${FONT}`; l.w1 = g.measureText(l.name).width + 12; g.font = `650 10.5px ${FONT}`; l.w2 = l.value.trim() ? g.measureText(l.value).width + 12 : 0; l.w3 = s.cut && !R.on ? (phone.matches ? 22 : 18) : 0;
      const w = l.w1 + l.w2 + l.w3, half = tall / 2, low = half + 1, deep = area.height - low, on = clamp(y, low, deep), at = (x, q) => hit(x, q - half, x + w, q + half), fits = (x, q) => q >= low && q <= deep && x + w <= last && !at(x, q); let x = 6, cy = on; const first = at(x, on);
      if (first) {
        const step = dir => { let q = on; for (let n = 0, b; n < 4 && (b = at(6, q)); n++) { q = dir < 0 ? b[1] - half : b[3] + half; if (Math.abs(q - on) > tall + 7) return null; } return fits(6, q) ? q : null; }, over = on <= (first[1] + first[3]) / 2 ? -1 : 1, near = step(over) ?? step(-over);
        if (near !== null) cy = near; else { for (let n = 0, b; n < 9 && (b = at(x, cy)); n++) x = b[2] + 4; if (!fits(x, cy)) { x = 6; let far = null; for (let d = 2; d < 90 && far === null; d += 3) far = [on - d, on + d].find(q => fits(6, q)) ?? null; if (far === null) continue; cy = far; } }
      }
      l.box = [x, cy - tall / 2, x + w, cy + tall / 2]; if (l.w3) l.cross = [x + w - l.w3, cy - tall / 2, x + w, cy + tall / 2]; board.taken.push([x - 2, cy - tall / 2 - 2, x + w + 2, cy + tall / 2 + 2]);
    }
  }
  const spanOf = s => { const sc = chart.timeScale(), half = (sc.options().barSpacing || 6) / 2, i = t => nearest(view, t / 1000), a = s.from ? i(s.from) : -1, b = s.to ? i(s.to) : null; return [a < 0 ? 0 : (sc.logicalToCoordinate(a) ?? 0) - half, b === null ? Infinity : (sc.logicalToCoordinate(b) ?? 0) + half]; };
  // The space between your average entry and the price, or your average exit: green while you are up, red while you are down.
  function zone(g, area) {
    const e = lines.get('entry')?.spec; if (!e || !conf().zone || R.on && !(R.qty > 0)) return; const out = lines.get('exit')?.spec, b = view.at(-1), to = e.past ? out && toAxis(out.price) : (tip && b && tip.t === b[0] ? tip.c : b?.[4]) * drawnK, y0 = main.priceToCoordinate(toAxis(e.price)), y1 = to > 0 ? main.priceToCoordinate(to) : null; if (!num(y0) || !num(y1) || Math.abs(y0 - y1) < 1) return;
    let [x0, x1] = spanOf(e); x0 = clamp(x0, 0, area.width); x1 = clamp(Math.max(x1, x0 + 6), 0, area.width); if (x1 <= x0) return; const c = hue(y1 < y0 ? '--up' : '--down'), fill = g.createLinearGradient(0, y1, 0, y0); fill.addColorStop(0, c + (e.past ? '24' : '33')); fill.addColorStop(1, c + (e.past ? '14' : '0a')); g.fillStyle = fill; g.fillRect(x0, Math.min(y0, y1), x1 - x0, Math.abs(y1 - y0));
  }
  function rules(g, area) {
    for (const l of order) {
      const s = l.spec; if (!num(l.y) || l.off) continue; const y = Math.round(l.y) + .5, line = (a, b) => { g.lineDashOffset = a % 9; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); }; g.strokeStyle = hue(s.color); g.lineWidth = 1; g.setLineDash(s.dots ? [1.5, 3] : [5, 4]);
      if (!s.pin) { g.globalAlpha = s.quiet ? .7 : .9; line(0, area.width); continue; }
      // Bright while you were in the trade, faint before and after.
      const [a, b] = spanOf(s).map(v => clamp(v, 0, area.width)); g.globalAlpha = .34; line(0, a); if (b < area.width) line(b, area.width); g.globalAlpha = 1; g.lineWidth = s.past ? 1.5 : 1.4; if (s.past) g.setLineDash([]); if (b > a) line(a, b);
    }
    g.globalAlpha = 1;
  }
  function labels(g) {
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.setLineDash([]); g.lineWidth = 1;
    for (const l of order) { if (!l.box || l.off) continue; const [, top, right, low] = l.box, cy = (top + low) / 2 + .5; if (Math.abs(clamp(l.y, 0, 1e5) - cy) > 4) { g.strokeStyle = hue(l.spec.color); g.beginPath(); g.moveTo(right, cy); g.lineTo(right + 7, l.y); g.stroke(); } } // under the labels, so no line runs through words
    for (const l of order) {
      if (!l.box) continue; const s = l.spec, [x, top, right, low] = l.box, h = low - top, cy = top + h / 2 + .5, c = hue(s.color), pill = (a, w, r) => { g.beginPath(); g.roundRect(a, top, w, h, r); }; g.lineWidth = 1;
      pill(x, right - x, 5); g.fillStyle = hue('--surface'); g.fill(); g.globalAlpha = s.quiet || s.past ? .6 : 1; g.strokeStyle = c; g.stroke(); g.globalAlpha = 1;
      if (!s.quiet) { pill(x, l.w1, l.w2 || l.w3 ? [5, 0, 0, 5] : 5); g.fillStyle = c; g.fill(); } g.font = `700 10.5px ${FONT}`; g.fillStyle = s.quiet ? c : hue(s.ink); g.fillText(l.name, x + 6, cy);
      if (l.w2) { g.font = `650 10.5px ${FONT}`; g.fillStyle = s.tone ? hue('--' + s.tone) : hue('--ink-2'); g.fillText(l.value, x + l.w1 + 6, cy); }
      if (l.cross) { const m = (l.cross[0] + l.cross[2]) / 2, k = 3; g.strokeStyle = hue('--ink-3'); g.lineWidth = 1.4; g.beginPath(); g.moveTo(m - k, cy - k); g.lineTo(m + k, cy + k); g.moveTo(m + k, cy - k); g.lineTo(m - k, cy + k); g.stroke(); }
    }
  }
  // Everything this page paints on the chart: the shaded part under the candles, lines over them, marks and labels on top.
  const layer = (z, run) => ({ zOrder: () => z, renderer: () => ({ draw: t => t.useMediaCoordinateSpace(s => { s.context.save(); run(s.context, s.mediaSize); s.context.restore(); }) }) });
  // Time left in the candle that is still open, under the price on the scale. Pointless on candles of a few seconds.
  const timeLeft = () => { const b = view.at(-1); return b && size() >= 15 && !R.on && conf().timer && (state === 'candles' || state === 'live') ? Math.ceil(b[0] + size() - Date.now() / 1000) : 0; };
  const clock = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, '0'); return (h ? h + ':' + two(m) : m) + ':' + two(s % 60); };
  // As wide as the price above it, or the numbers of the scale would show beside it, and close enough to it that no other label gets in between.
  const pen = document.createElement('canvas').getContext('2d'), HAIR = '\u200a';
  const asWide = (text, like) => { pen.font = `${phone.matches ? 11 : 12}px ${FONT}`; const w = s => pen.measureText(s).width, side = HAIR.repeat(Math.max(0, Math.round((w(like) - w(text)) / 2 / (w(HAIR) || 1)))); return side + text + side; };
  const shownPrice = () => { const d = main.lastValueData(false); return d.noData ? null : d.price; };
  const timer = { coordinate: () => { const p = shownPrice(), y = p && main.priceToCoordinate(p); return num(y) ? y + .01 : -40; }, text: () => asWide(clock(timeLeft()), label(shownPrice() || 0)), textColor: () => hue('--ink-2'), backColor: () => hue('--raise'), visible: () => timeLeft() > 0, tickVisible: () => false };
  const rails = {
    host: null, attached(p) { this.host = p; }, detached() { this.host = null; }, updateAllViews() {}, priceAxisViews() { return this.scale ||= [timer]; },
    paneViews() { return this.views ||= [layer('bottom', (g, a) => { plan(g, a); zone(g, a); }), layer('normal', rules), layer('top', (g, a) => { dots.paint(g, a); labels(g); })]; },
    // Lines close to the candles are kept in view. One that is far off must not squash the chart, so only its label stays, at the edge.
    autoscaleInfo(from, to) {
      const a = Math.max(0, Math.floor(from)), b = Math.min(view.length - 1, Math.ceil(to)); if (b < a || !order.length) return null; let lo = Infinity, hi = 0; for (let i = a; i <= b; i++) { if (view[i][3] < lo) lo = view[i][3]; if (view[i][2] > hi) hi = view[i][2]; } lo *= drawnK; hi *= drawnK; const span = hi - lo || hi * .02; let min = lo, max = hi;
      for (const l of order) { const s = l.spec, v = toAxis(s.price), most = span * (s.near || 0) * (l.kept ? 1.3 : 1); l.kept = !!s.near && v >= lo - most && v <= hi + most; if (l.kept) { min = Math.min(min, v); max = Math.max(max, v); } } return min < lo || max > hi ? { priceRange: { minValue: min, maxValue: max } } : null;
    }
  };
  const within = (p, b, pad) => b && p.x >= b[0] - pad && p.x <= b[2] + pad && p.y >= b[1] - pad && p.y <= b[3] + pad;
  const labelAt = (p, pad) => order.find(l => within(p, l.box, pad)), crossAt = p => order.find(l => within(p, l.cross, canHover.matches ? 1 : 7));
  // The cross on a label. It is easy to hit by accident on a phone, so it can be put back.
  function takeOff(s) { const back = s.cut(), after = () => { save(); redraw(); orderLines(); }; buzz(10); after(); const id = toast(back.text, { icon: 'x', do: ['put-back', 'Undo'], ms: 6000 }); act['put-back'] = () => { back.undo(); dropToast(id); after(); }; }
  function wireDrag(box) {
    const spot = e => { const b = box.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    // With a mouse the whole line can be picked up. A finger has to start on the label, so scrolling past a stop never moves it.
    const near = e => { const p = spot(e), mouse = e.pointerType === 'mouse'; if (R.on || p.x > chart.timeScale().width() || crossAt(p)) return null; const l = labelAt(p, mouse ? 1 : 6); if (l || !mouse) return l?.spec.set ? l : null; let best = null, d = 6; for (const l of order) if (l.spec.set && num(l.y) && Math.abs(l.y - p.y) < d) { d = Math.abs(l.y - p.y); best = l; } return best; };
    const priceAt = e => { const v = main.coordinateToPrice(spot(e).y); return v > 0 ? fromAxis(v) : null; };
    let press = null;
    box.addEventListener('pointerdown', e => {
      if (e.button || R.on) return; const hit = near(e);
      if (hit) { drag = { ...hit, at: null, y: e.clientY }; $('chart-tip').hidden = true; chart.applyOptions({ handleScroll: false, handleScale: false, crosshair: { mode: 2 }, trackingMode: { exitMode: 0 } }); box.setPointerCapture(e.pointerId); e.stopPropagation(); buzz(8); return; }
      if (e.pointerType !== 'mouse') press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; buzz(14); menuAt(priceAt(e), e); }, 520) };
    }, true);
    box.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.t); press = null; } if (drag) { const move = e.clientY - drag.y, p = (drag.off ? -drag.off * move > 8 : drag.at || Math.abs(move) > 3) && priceAt(e); if (p || drag.at) { drag.at = p || null; drag.line.applyOptions({ price: toAxis(p || drag.spec.price) }); repaint(); } e.stopPropagation(); } else if (e.pointerType === 'mouse') { const p = spot(e); box.style.cursor = crossAt(p) ? 'pointer' : near(e) ? 'ns-resize' : labelAt(p, 1) || markAt(p, -5) ? 'pointer' : ''; } }, true);
    box.addEventListener('touchmove', e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false }); // the page must not scroll along
    const end = () => { if (press) { clearTimeout(press.t); press = null; } if (!drag) return; const d = drag; drag = null; chart.applyOptions(reach());
      setTimeout(() => { if (drag || !chart) return; chart.applyOptions({ crosshair: { mode: 0 }, trackingMode: { exitMode: 1 } }); if (!canHover.matches) chart.clearCrosshairPosition(); }, 60); // after the chart has seen the finger go, or its crosshair stays behind
      if (d.at) try { toast(d.spec.set(d.at), { icon: 'target' }); save(); } catch (e) { oops(e); } orderLines(); redraw(); };
    box.addEventListener('pointerup', end, true); box.addEventListener('pointercancel', end, true); box.addEventListener('pointerleave', () => { $('chart-tip').hidden = true; });
    box.addEventListener('contextmenu', e => { e.preventDefault(); if (!R.on && e.pointerType !== 'touch') menuAt(priceAt(e), e); });
  }
  // Right-click, or press and hold on a phone, to act on the price under the cursor.
  function menuAt(p, e) {
    const x = engine.paper(current()); if (!p || !x?.price) return; chart.applyOptions({ trackingMode: { exitMode: 0 } }); const pos = engine.S.positions[x.pool], below = p < x.price, move = pos ? (p / pos.entry - 1) * 100 : 0;
    const rule = r => { engine.setExits(x.pool, [...pos.exits.filter(e => !e.done && (r.type === 'tp' || e.type !== 'sl')), r]); save(); toast((r.type === 'sl' ? 'Stop loss' : 'Take profit') + ' set at ' + pct(move), { icon: 'target' }); redraw(); orderLines(); };
    openMenu([{ head: said(p) + ' (' + pct((p / x.price - 1) * 100) + ')' }, { text: (below ? 'Buy the dip' : 'Buy the breakout') + ' here', icon: 'plus', tone: 'buy', run: () => orderFromChart('buy', p) },
      pos && { text: below ? 'Sell if it falls here' : 'Sell when it gets here', icon: 'minus', tone: 'sell', run: () => orderFromChart('sell', p) },
      pos && move < 0 && { text: 'Set my stop loss here', icon: 'target', run: () => rule({ type: 'sl', at: Math.max(.1, +Math.min(99, -move).toFixed(1)), sell: 100 }) }, pos && move > 0 && !below && { text: 'Set my take profit here', icon: 'target', run: () => rule({ type: 'tp', at: Math.max(.1, +move.toFixed(1)), sell: 100 }) },
      { text: 'Alert me here', icon: 'bell', run: () => { const c = current(), cap = byCap(c); addAlert(c, cap ? 'cap' : 'price', cap ? p * supplyOf(c) : p); } }].filter(Boolean), { x: e.clientX, y: e.clientY, done: () => { chart.applyOptions({ trackingMode: { exitMode: 1 } }); chart.clearCrosshairPosition(); } });
  }

  /* ---------- words on the chart ---------- */
  function legend(e) {
    const el = $('chart-legend'), mine = R.on ? 0 : engine.pushAt(now.pool); if (!view.length || state === 'loading') { board.words = [0, 0, 0, 0]; return paint(el, ''); } const t = e?.time, b = t ? view.find(b => local(b[0]) === t) || view.at(-1) : view.at(-1), k = K(), move = (b[4] / b[1] - 1) * 100, full = !phone.matches || !!t, x = $('chart-box').classList.contains('full') && onScreen();
    paint(el, html`${x ? html`<span class="legend-coin"><b>${ticker(x)}</b> <b class="${ptone(x.tf?.h1?.change)}">${headline(x)}</b></span>` : ''}${full ? html`<span>O <b>${label(b[1] * k)}</b></span><span>H <b>${label(b[2] * k)}</b></span><span>L <b>${label(b[3] * k)}</b></span><span>C <b class="${tone(move)}">${label(b[4] * k)}</b></span>` : ''}<span class="${tone(move)}">${pct(move, 2)}</span>${b[5] ? html`<span>Vol <b>${money(b[5])}</b></span>` : ''}${x && Math.abs(mine) >= .0025 ? html`<span class="you">${pct(Math.expm1(mine) * 100)} from you</span>` : ''}`);
    board.words = [0, 0, el.offsetLeft + el.offsetWidth + 6, el.offsetTop + el.offsetHeight + 1];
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
    Object.assign(R, { on: true, i: from, from, cash: 1000, qty: 0, cost: 0, back: 0, gone: 0, basis: 0, fills: [], playing: false, speed: R.speed || 2, done: false }); dots.reset(); draw(true); redraw();
  }
  function stopReplay() { clearInterval(R.timer); R.on = false; dots.reset(); draw(true); load(true); redraw(); }
  function step() { if (!R.on || R.i >= bars.length - 1) { clearInterval(R.timer); R.playing = false; R.done = true; redraw('replay'); return; } R.i++; const k = K(), b = bars[R.i]; main.update(point(b, k)); if (conf().volume) vol.update(volume(b)); view = bars.slice(0, R.i + 1); indicators(k); orderLines(); legend(); redraw('replay'); }
  function run() { clearInterval(R.timer); if (R.playing) R.timer = setInterval(step, 1000 / R.speed); }
  const last = () => bars[R.i]?.[4] || 0, worth = () => R.cash + R.qty * last();
  Object.assign(act, {
    'replay': () => { closeSheet(); if (R.on) stopReplay(); else startReplay(); },
    'replay-play': () => { if (R.done) return startReplay(); R.playing = !R.playing; run(); redraw('replay'); }, 'replay-step': () => { R.playing = false; run(); step(); },
    'replay-speed': el => { R.speed = Number(el.dataset.v); run(); redraw('replay'); },
    'replay-buy': el => { const spend = R.cash * Number(el.dataset.v) / 100; if (spend < 1) return; const c = COST(); if (!R.qty) { R.back = R.gone = R.basis = 0; R.since = bars[R.i][0] * 1000; R.until = null; } R.qty += spend * (1 - c) / last(); R.cost += spend; R.cash -= spend; R.fills.push({ side: 'buy', time: bars[R.i][0] * 1000, usd: spend }); chime.buy(); marks(); orderLines(); redraw('replay'); },
    'replay-sell': el => { const q = R.qty * Number(el.dataset.v) / 100; if (!q) return; const back = q * last() * (1 - COST()), basis = R.cost * q / R.qty; R.cash += back; R.back += back; R.gone += q; R.basis += basis; R.cost -= basis; R.qty -= q; if (R.qty < 1e-12) { R.qty = 0; R.cost = 0; R.until = bars[R.i][0] * 1000; } R.fills.push({ side: 'sell', time: bars[R.i][0] * 1000, usd: back }); back > basis ? chime.win() : chime.loss(); marks(); orderLines(); redraw('replay'); }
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
  return { load, live, puff, pick: f => { picked = f; }, tick: () => { if (chart && timeLeft()) repaint(); }, look, wake, draw, retry, heard, touch, marks: () => { marks(); orderLines(); }, lines: orderLines, refit: () => draw(true), fitted: () => { chart?.applyOptions(reach()); requestAnimationFrame(() => draw(true)); }, get state() { return state; }, get replaying() { return R.on; }, stopReplay, get at() { return at; }, get source() { return DEMO ? modeText(source, 'Solis candles') : source; }, get view() { return view; } };
})();
const chartLive = () => Chart.live();
