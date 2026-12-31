/* Trade replay. One of your own trades, drawn again from just before the first buy to just after the last sale: candles build up, your
 * buys and sells land on them and the result counts along. At the end it turns into the result card. Everything in a frame follows from
 * the second it shows, so it can be played, dragged to any point or recorded as a video, and always looks the same. */

const Reel = (() => {
  const W = 1080, H = 1350, BOX = { left: 44, right: 876, top: 462, bottom: 1064 }, INTRO = 1.2, HOLD = 1.5, CARD = 2.6, FPS = 30;
  const STEPS = [1, 2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400], NAMES = { 60: '1m', 300: '5m', 900: '15m', 3600: '1h', 14400: '4h', 86400: '1d' }, MOST = 64;
  const mix = (a, b, x) => a + (b - a) * clamp(x, 0, 1), ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, spring = x => x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(9 * x);

  /* ---------- the film ---------- */
  async function shoot(mint, closedAt) {
    const S = engine.S, all = Ledger.trips(S.trades), trip = closedAt ? all.closed.find(c => c.mint === mint && c.closed === Number(closedAt)) : all.open.find(c => c.mint === mint) || all.closed.find(c => c.mint === mint);
    if (!trip) throw Error('There is no trade to replay for this coin yet.');
    const ids = new Set(trip.ids), fills = S.trades.filter(t => ids.has(t.id)).reverse(), today = Date.now(), open = !trip.closed, to = open ? today : trip.closed, held = Math.max(1000, to - trip.opened), sim = DEMO && window.SolisPractice, pool = trip.pool;
    // The finest candles that still fit, with some of what came before and after.
    const after = open ? 0 : .1, step = STEPS.find(s => (sim || NAMES[s]) && held * (1.2 + after) / s / 1000 <= MOST) || 86400, slot = t => Math.floor(t / 1000 / step) * step;
    const inside = (slot(to) - slot(trip.opened)) / step + 1, lead = Math.max(5, Math.ceil(inside * .2), 32 - inside), first = slot(trip.opened) - lead * step, last = Math.min(slot(today), slot(to) + (open ? 0 : Math.max(2, Math.ceil(inside * after))) * step), whole = last + step <= today / 1000;
    let rows = []; try { rows = sim ? sim.candles(pool, step, (last - first) / step + 2, whole ? last + step : null) : (await Net.ask('chart', pool, NAMES[step], { currency: 'usd', ...(whole ? { before: last + step } : {}) })).data; } catch { /* the trades themselves are known */ }
    const got = new Map(rows.filter(b => b[0] >= first && b[0] <= last).map(b => [b[0], b])), drawn = got.size;
    // What a trade remembers is the market without your earlier orders. This is the price that was on your chart when it came in.
    const came = f => f.quote * Math.exp(engine.pushAt(pool, f.time - 1));
    // What this page knows by itself: your own fills, and the trades and quotes it has seen since. It fills the gaps.
    const p = open && S.positions[pool], seen = [...fills.filter(f => f.quote > 0).map(f => [f.time, f.quote]), ...(sim ? [] : Feed.since(pool, first * 1000).map(x => [x.t, x.p])), ...(p?.mark > 0 ? [[today, p.mark]] : [])].sort((a, b) => a[0] - b[0]);
    let list = [], before = got.size ? null : seen[0]?.[1] || null;
    for (let t = first; t <= last; t += step) {
      const b = got.get(t); if (b) { list.push(b.slice(0, 6)); before = b[4]; continue; } if (!before) continue;
      const l = drawn && t < slot(trip.opened) ? [] : seen.filter(x => x[0] >= t * 1000 && x[0] < (t + step) * 1000).map(x => x[1]), c = l.at(-1) ?? before; list.push([t, before, Math.max(before, ...l), Math.min(before, ...l), c, 0]); before = c;
    }
    if (list.length < 2) throw Error('There are no prices left to replay this trade.');
    list = pressed(list, pool, step);
    if (p?.mark > 0) { const b = list.at(-1), at = p.mark * Math.exp(engine.pushAt(pool)); b[4] = at; b[2] = Math.max(b[2], at); b[3] = Math.min(b[3], at); }
    /* How the price travels inside each candle: past your own orders at the price they really had. Nobody knows when the high and the low
     * were. Around your biggest order in it the low comes before a buy and after a sale, unless your order made that high or low itself. */
    const stop = Math.min(today, (last + step) * 1000), landed = new Map(), paths = list.map(b => {
      const [t, o, h, l, c] = b, size = Math.min(step, stop / 1000 - t), k = [[0, o], [1, c]]; let big = null;
      for (const f of fills) if (slot(f.time) === t && f.quote > 0) { const at = clamp((f.time / 1000 - t) / size, 0, 1), jump = Math.min(.01, (1 - at) / 2), from = clamp(came(f), l, h), after = clamp(came(f) * (1 + (f.moved || 0) / 100), l, h); k.push([at, from], [at + jump, after]); landed.set(f.id, { after, till: (t + (at + jump) * size) * 1000 }); if (!big || Math.abs(after - from) > Math.abs(big[2] - big[1])) big = [at, from, after]; }
      const up = big ? big[2] >= big[1] : c >= o, spots = big ? [big[0] / 2, (1 + big[0]) / 2] : [.3, .7], known = k.slice(2);
      [up ? l : h, up ? h : l].forEach((v, i) => { if (!known.some(q => Math.abs(q[1] - v) <= (h - l) * .03 || Math.abs(q[0] - spots[i]) < .04)) k.push([spots[i], v]); });
      return k.sort((a, b) => a[0] - b[0]);
    });
    const f = { trip, fills, open, step, list, paths, stop, start: list[0][0] * 1000, rough: !drawn, symbol: ticker(trip), result: resultFor(mint, closedAt), top: Math.max(...list.filter(b => b[0] >= slot(trip.opened) && b[0] <= slot(to)).map(b => b[2])) };
    const x = Q.get(pool), paid = fills.findLast(t => t.cap > 0 && t.fill > 0); f.supply = prefs().unit === 'cap' ? supplyOf(x) || (paid ? paid.cap / paid.fill : null) : null; f.say = v => f.supply ? money(v * f.supply) : priceText(v);
    f.busiest = Math.max(1, ...list.map(b => b[5]));
    /* The clock. Seconds of the film to moments of the market: a quick look at what came before, then the trade itself, with a short stop
     * at every fill so you can see what it did: the price jumps by what your order did to it, then stands still. */
    const groups = []; for (const t of fills) { const g = groups.at(-1); if (!g || t.time - g.time > held / 40) groups.push(t); }
    const play = clamp(4 + .45 * groups.length + inside / 24, 4.5, 10), rest = Math.min(.6, 4 / groups.length), beats = [[0, f.start], [INTRO, trip.opened]]; let s = INTRO, m = trip.opened;
    for (const [i, g] of groups.entries()) { s += (g.time - m) / held * play; beats.push([s, g.time]); m = clamp(landed.get(g.id)?.till || 0, g.time, groups[i + 1]?.time ?? Math.max(g.time, stop)); beats.push([s + rest * .4, m]); s += rest; beats.push([s, m]); }
    if (to > m) { s += (to - m) / held * play; m = to; beats.push([s, m]); } if (stop > m) { s += .9; beats.push([s, stop]); }
    const when = time => { const i = beats.findIndex(b => b[1] >= time), b = beats[i], a = beats[i - 1]; return i < 0 ? s : a && b[1] > a[1] ? mix(a[0], b[0], (time - a[1]) / (b[1] - a[1])) : b[0]; };
    Object.assign(f, { beats, end: s, length: s + HOLD + CARD, marks: fills.map(t => ({ t, s: when(t.time), ...landed.get(t.id) })) });
    frameUp(f); f.stage = await backdrop(f); return f;
  }
  const lerp = (table, x) => { let i = 1; while (i < table.length - 1 && table[i][0] < x) i++; const [a, b] = [table[i - 1], table[i]]; return b[0] > a[0] ? mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])) : b[1]; };
  const moment = (f, s) => lerp(f.beats, Math.min(s, f.end));
  function spot0(f, m) { const i = clamp(Math.floor((m - f.start) / 1000 / f.step), 0, f.list.length - 1), from = f.start + i * f.step * 1000, size = Math.min(f.step * 1000, f.stop - from), u = size > 0 ? clamp((m - from) / size, 0, 1) : 1; return { i, u, price: lerp(f.paths[i], u) }; }
  // What a coin of yours is worth. From the moment an order lands that is the price after it, while the candle is still on its way there.
  function worth(f, m, s) { const k = f.marks.findLast(x => x.s <= s); return k && m < k.till ? k.after : spot0(f, m).price; }
  // The money at one moment, worked out from your fills. The last word is the real result.
  function purse(f, m, s) {
    if (s >= f.end) { const r = f.result, pnl = r.back - r.spent; return { spent: r.spent, pnl, pct: r.roi, qty: f.open ? 1 : 0, exit: f.trip.exit || null, buys: f.fills.filter(t => t.side === 'buy').length }; }
    let spent = 0, back = 0, qty = 0, sold = 0, buys = 0; for (const { t, s: at } of f.marks) { if (at > s) break; if (t.side === 'buy') { spent += t.quantity * t.fill + t.fee + (t.network || 0); qty += t.quantity; buys++; } else { back += t.quantity * t.fill - t.fee - (t.network || 0); qty -= t.quantity; sold += t.quantity; } }
    if (!spent) return null; if (qty < f.trip.peak * 1e-7) qty = 0; const pnl = back + qty * worth(f, m, s) - spent; return { spent, pnl, pct: pnl / spent * 100, qty, exit: sold ? back / sold : null, buys };
  }
  const entryAt = (f, s) => { let paid = 0, n = 0; for (const { t, s: at } of f.marks) { if (at > s) break; if (t.side === 'buy') { paid += t.quantity * t.fill + t.fee + (t.network || 0); n += t.quantity; } } return n ? paid / n : null; };
  // How far the picture reaches at every step, worked out ahead. The camera starts to back off a moment before a spike, so whatever the
  // price has touched is always inside. Averaging the widest reach of a stretch over that same stretch never cuts anything off.
  function frameUp(f) {
    const need = [], LOOK = 9; let lo = Infinity, hi = -Infinity, done = 0;
    for (let i = 0; i <= Math.ceil(f.end * FPS); i++) {
      const s = i / FPS, at = spot0(f, moment(f, s)), entry = entryAt(f, s); while (done < at.i) { hi = Math.max(hi, f.list[done][2]); lo = Math.min(lo, f.list[done][3]); done++; }
      let a = Math.min(lo, at.price), b = Math.max(hi, at.price); for (const [u, p] of f.paths[at.i]) if (u <= at.u) { a = Math.min(a, p); b = Math.max(b, p); } if (entry) { a = Math.min(a, entry); b = Math.max(b, entry); }
      const room = Math.max(b - a, b * .02); need.push([a - room * .13, b + room * .15]);
    }
    const near = (l, i) => l.slice(Math.max(0, i - LOOK), i + LOOK + 1), wide = need.map((_, i) => near(need, i).reduce((x, y) => [Math.min(x[0], y[0]), Math.max(x[1], y[1])]));
    f.range = wide.map((_, i) => { const l = near(wide, i); return [0, 1].map(k => l.reduce((n, x) => n + x[k], 0) / l.length); });
  }

  /* ---------- drawing ---------- */
  const inks = () => { const safe = prefs().colors === 'safe'; return { up: safe ? '#5ab4ff' : '#36e3a2', down: safe ? '#ff9a4d' : '#ff4a70', upInk: '#041e15', downInk: '#29060f', white: '#f2f4f8', mute: '#949db0', you: safe ? '#eef1f6' : '#ff921c', youInk: '#1f0e00', line: '#1c2333', bg: '#0a0d15' }; };
  const face = (g, s, w = 700, stretch = 'normal') => { g.font = `${w} ${s}px Archivo, system-ui, sans-serif`; if ('fontStretch' in g) g.fontStretch = stretch; };
  // What stays the same in every frame.
  async function backdrop(f) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), c = inks(); cv.width = W; cv.height = H; try { await document.fonts.load('700 40px Archivo'); } catch { /* system font is fine */ }
    g.fillStyle = c.bg; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,.05)'; for (let y = 27; y < H; y += 36) for (let x = 36; x < W; x += 36) { g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.fill(); }
    const pic = await coinImage(f.result); if (pic) { g.save(); g.beginPath(); g.arc(118, 112, 50, 0, 7); g.clip(); g.drawImage(pic, 68, 62, 100, 100); g.restore(); }
    g.textBaseline = 'alphabetic'; g.fillStyle = c.white; face(g, 58, 750, 'expanded'); g.fillText(fitText(g, f.symbol, 470), 192, 106); brandMark(g, W - 72 - 544 * .46, 70, .46);
    ['Invested', 'Avg entry', f.open ? 'Price' : 'Avg exit', 'Held'].forEach((k, i) => { g.fillStyle = c.mute; face(g, 31, 500); g.fillText(k, 72 + i * 240, 1152); });
    g.fillStyle = '#262e3f'; g.fillRect(72, 1240, W - 144, 2); g.fillStyle = c.mute; face(g, 30, 550); g.fillText(display.april ? 'April Fools · Virtual funds' : (DEMO ? 'Paper trade · Simulated prices' : 'Paper trade · Live market data') + (f.rough ? ' · Outline only' : ''), 72, 1298); return cv;
  }
  const roundTag = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
  function gridAt(lo, hi) { const raw0 = (hi - lo) / 4, unit = 10 ** Math.floor(Math.log10(raw0)), step = [1, 2, 2.5, 5, 10].map(n => n * unit).find(n => n >= raw0) || raw0, out = []; for (let v = Math.ceil(lo / step) * step; v < hi; v += step) out.push(v); return out; }
  function draw(g, f, s) {
    const c = inks(), m = moment(f, s), here = spot0(f, m), k = g.canvas.width / W, amounts = f.amounts !== false; g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.drawImage(f.stage, 0, 0, W, H); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const [lo, hi] = f.range[Math.min(f.range.length - 1, Math.round(Math.min(s, f.end) * FPS))], ms = f.step * 1000, span = Math.max(20 * ms, (m - f.start) / .9 + ms), wide = BOX.right - BOX.left, X = t => BOX.left + (t - f.start) / span * wide, Y = v => BOX.bottom - 70 - (v - lo) / (hi - lo) * (BOX.bottom - 70 - BOX.top), slot = ms / span * wide, body = Math.max(3, slot * .66);
    // The grid, in round numbers.
    const nowY = Y(here.price), entry = entryAt(f, s), entryY = entry && Y(entry), rising = worth(f, m, s) >= (entry ?? f.list[0][1]), tint = rising ? c.up : c.down; g.lineWidth = 2; face(g, 29, 500);
    const per = f.supply || 1; for (const v of gridAt(lo * per, hi * per)) { const y = Y(v / per); if (y < BOX.top || y > BOX.bottom - 30) continue; g.strokeStyle = c.line; g.setLineDash([3, 9]); g.beginPath(); g.moveTo(BOX.left, y); g.lineTo(BOX.right, y); g.stroke(); if (Math.abs(y - nowY) > 40 && !(entry && Math.abs(y - entryY) < 40)) { g.fillStyle = '#6d7689'; g.fillText(f.supply ? money(v) : priceText(v), BOX.right + 16, y + 10); } } g.setLineDash([]);
    // The ground you gained or lost, between your average entry and the price.
    const born = f.marks[0].s, x0 = X(f.fills[0].time), xNow = X(m); if (entry && purse(f, m, Math.min(s, f.end - .001))?.qty) { const z = g.createLinearGradient(0, nowY, 0, entryY); z.addColorStop(0, tint + '3d'); z.addColorStop(1, tint + '08'); g.fillStyle = z; g.fillRect(x0, Math.min(nowY, entryY), Math.max(0, xNow - x0), Math.abs(nowY - entryY)); }
    // Candles. The newest one is still forming.
    for (let i = 0; i <= here.i; i++) {
      const b = f.list[i], x = X(b[0] * 1000) + slot / 2; let [, o, h, l, cl] = b; if (i === here.i && here.u < 1) { cl = here.price; h = Math.max(o, cl); l = Math.min(o, cl); for (const q of f.paths[i]) { if (q[0] > here.u) break; h = Math.max(h, q[1]); l = Math.min(l, q[1]); } }
      const color = cl >= o ? c.up : c.down, top = Y(Math.max(o, cl)), low = Y(Math.min(o, cl)); g.fillStyle = color; g.globalAlpha = .26; const v = Math.sqrt(b[5] / f.busiest) * 62 * (i === here.i ? here.u : 1); g.fillRect(x - body / 2, BOX.bottom - v, body, v); g.globalAlpha = 1; g.fillRect(x - 1.5, Y(h), 3, Math.max(2, Y(l) - Y(h))); g.fillRect(x - body / 2, top, body, Math.max(3, low - top));
    }
    if (entry) { const a = ease((s - born) / .4); g.globalAlpha = a; g.strokeStyle = c.you; g.lineWidth = 3; g.setLineDash([14, 10]); g.beginPath(); g.moveTo(BOX.left, entryY); g.lineTo(BOX.right, entryY); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    g.strokeStyle = tint; g.globalAlpha = .55; g.lineWidth = 2; g.setLineDash([4, 8]); g.beginPath(); g.moveTo(xNow, nowY); g.lineTo(BOX.right, nowY); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    // The labels on the right step aside for each other. The price goes first.
    const label = (y, text, fill, ink) => { face(g, 30, 700); let size = 30; while (g.measureText(text).width > W - BOX.right - 40 && size > 20) face(g, size -= 1, 700); g.fillStyle = fill; roundTag(g, BOX.right + 4, y - 24, W - BOX.right - 16, 48, 9); g.fill(); g.fillStyle = ink; g.fillText(text, BOX.right + 16, y + 11); };
    if (entry) label(Math.abs(entryY - nowY) < 52 ? nowY + (entryY >= nowY ? 52 : -52) : entryY, f.say(entry), c.you, c.youInk); label(nowY, f.say(here.price), tint, rising ? c.upInk : c.downInk);
    const beat = .5 + .5 * Math.sin(s * 9), halo = g.createRadialGradient(xNow, nowY, 4, xNow, nowY, 40 + 10 * beat); halo.addColorStop(0, tint + '88'); halo.addColorStop(1, tint + '00'); g.fillStyle = halo; g.fillRect(xNow - 60, nowY - 60, 120, 120); g.fillStyle = c.white; g.beginPath(); g.arc(xNow, nowY, 9, 0, 7); g.fill();
    // Your buys under their candle, your sells above it. Each lands with a word about what it was.
    const used = new Map(); for (const [nr, { t, s: at }] of f.marks.entries()) {
      if (at > s) break; const buy = t.side === 'buy', i = clamp(Math.floor((t.time - f.start) / ms), 0, f.list.length - 1), b = f.list[i], done = i < here.i, x = X(b[0] * 1000) + slot / 2, id = i + t.side, n = used.get(id) || 0, age = s - at; used.set(id, n + 1);
      const h = done ? b[2] : Math.max(b[1], here.price, t.fill), l = done ? b[3] : Math.min(b[1], here.price, t.fill), r = 25 * (.4 + .6 * spring(age / .45)), y = clamp(buy ? Y(l) + 44 + n * 30 : Y(h) - 44 - n * 30, BOX.top - 14, BOX.bottom - 26);
      if (age < .7) { g.globalAlpha = 1 - age / .7; g.strokeStyle = buy ? c.up : c.down; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 25 + 70 * ease(age / .7), 0, 7); g.stroke(); g.globalAlpha = 1; }
      g.fillStyle = c.bg; g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.fill(); g.fillStyle = buy ? c.up : c.down; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = buy ? c.upInk : c.downInk; face(g, 30, 800); g.textAlign = 'center'; g.fillText(buy ? 'B' : 'S', x, y + 11); g.textAlign = 'left';
      const shown = Math.min(ease(age / .15), 1 - ease((age - clamp((f.marks[nr + 1]?.s ?? Infinity) - at, .1, 1.35)) / .3)); if (shown > .01) {
        const what = (buy ? 'Bought' : t.reason === 'Written off' ? 'Gone' : 'Sold') + (amounts ? ' ' + money(t.quantity * t.fill) : ''), more = [!buy && t.basis > 0 ? pct(t.pnl / t.basis * 100) : '', t.crowd?.n ? Crowd.note([t]).replace(/,.*$/, '') : ''].filter(Boolean).join(' · '); face(g, 34, 700); const w0 = g.measureText(what).width; face(g, 27, 550); const w = Math.max(w0, more ? g.measureText(more).width : 0) + 40, tall = more ? 96 : 60, out = buy ? y + 40 : y - 40 - tall, fits = buy ? out + tall < BOX.bottom + 18 : out > BOX.top - 40, px = fits ? clamp(x - w / 2, 24, W - w - 24) : x - 44 - w > 20 ? x - 44 - w : x + 44, py = fits ? out : clamp(y - tall / 2, BOX.top - 40, BOX.bottom + 18 - tall);
        g.globalAlpha = shown; g.fillStyle = '#1b2231'; roundTag(g, px, py, w, tall, 14); g.fill(); g.strokeStyle = buy ? c.up : c.down; g.lineWidth = 2.5; g.stroke(); g.fillStyle = c.white; face(g, 34, 700); g.fillText(what, px + 20, py + 42); if (more) { g.fillStyle = c.mute; face(g, 27, 550); g.fillText(more, px + 20, py + 78); } g.globalAlpha = 1;
      }
    }
    // The score.
    const p = purse(f, m, s), color = !p || Math.abs(p.pct) < .05 ? c.white : p.pnl > 0 ? c.up : c.down, over = s - f.end; g.fillStyle = c.mute; face(g, 35, 600); g.fillText(f.supply ? 'MC ' + f.say(here.price) : f.say(here.price), 192, 154);
    g.save(); g.translate(72, 330); if (over > 0 && over < .6) { const z = 1 + .11 * Math.sin(Math.PI * ease(over / .6)); g.scale(z, z); if (p?.pnl > 0) { g.shadowColor = 'rgba(248,130,20,.7)'; g.shadowBlur = 50 * Math.sin(Math.PI * over / .6); } }
    const big = !p ? (amounts ? '$0.00' : '0%') : amounts ? gain(p.pnl) : pct(p.pct, Math.abs(p.pct) < 100 ? 1 : 0); let size = 146; do face(g, size -= 4, 800, 'expanded'); while (g.measureText(big).width > W - 190 && size > 60); g.fillStyle = p ? color : '#3a4356'; g.fillText(big, 0, 0); g.restore();
    if (p) { face(g, 50, 700); g.fillStyle = color; const a = amounts ? pct(p.pct, Math.abs(p.pct) < 100 ? 1 : 0) : multiple(1 + p.pct / 100); g.fillText(a, 72, 404); const at = 72 + g.measureText(a).width + 24; g.fillStyle = c.mute; face(g, 36, 550); g.fillText(f.open && over > 0 ? 'Still holding' : over > 0 && f.trip.exit && f.top > 0 ? 'Sold at ' + Math.min(100, Math.round(f.trip.exit / f.top * 100)) + '% of the top' : p.qty ? 'Holding' : 'All sold', at, 402); }
    g.textAlign = 'right'; g.fillStyle = c.mute; face(g, 36, 550); g.fillText(clockText(m), W - 72, 404); g.textAlign = 'left';
    // The facts, as they become known.
    const paid = over >= 0 ? f.trip.entry : entry, left = f.open ? here.price : p?.exit; [p && (amounts ? usd(p.spent) : p.buys + (p.buys === 1 ? ' buy' : ' buys')), paid && f.say(paid), left && f.say(left), p && spanText(over >= 0 ? f.result.held : (f.trip.closed ? Math.min(m, f.trip.closed) : m) - f.trip.opened)].forEach((v, i) => { g.fillStyle = v ? c.white : '#3a4356'; let z = 43; do face(g, z -= 1, 700); while (g.measureText(v || '–').width > 224 && z > 26); g.fillText(v || '–', 72 + i * 240, 1202); });
    if (over > 0 && over < .9 && p?.pnl > 0) { const u = over / .9, x = xNow, y = nowY; g.strokeStyle = '#f8ad17'; g.lineWidth = 7; g.lineCap = 'round'; g.globalAlpha = 1 - u; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r0 = 40 + 150 * ease(u), r1 = r0 + 34 * (1 - u); g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); g.stroke(); } g.lineCap = 'butt'; g.globalAlpha = 1; }
    // The result card, lit up ray by ray.
    const u = s - f.end - HOLD; if (u > 0 && f.cards) { const z = mix(.94, 1, ease(u / .45)); g.globalAlpha = ease(u / .35); g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2); g.drawImage(f.cards[0], 0, 0); const turn = ease((u - .35) / 1.2); if (turn > 0) { g.beginPath(); if (turn < 1) { const a = -Math.PI / 2, way = f.result.roi >= -.05 ? 1 : -1; g.moveTo(W / 2, 420); g.arc(W / 2, 420, 1500, a, a + way * turn * Math.PI * 2, way < 0); g.closePath(); g.clip(); } g.drawImage(f.cards[1], 0, 0); } g.restore(); g.globalAlpha = 1; }
    g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(0, H - 9, W, 9); g.fillStyle = c.you; g.fillRect(0, H - 9, W * clamp(s / f.length, 0, 1), 9);
  }
  // The card before and after its rays light up. Made once, because it holds pictures.
  async function cards(f) { const l = [0, 1].map(() => document.createElement('canvas')); await Promise.all(l.map((cv, i) => drawCard(cv, f.result, f.amounts !== false, i))); return l; }

  /* ---------- the player ---------- */
  let film = null, on = false, at = 0, last = 0, speed = 1, job = null, turn = 0, waiting = false;
  const steady = () => calm.matches || prefs().reducedMotion;
  function show() { const cv = $('reel'), r = $('reel-at'); if (!film || !cv) return; draw(cv.getContext('2d', { alpha: false }), film, at); if (r) r.value = Math.round(at / film.length * 1000); }
  function sounds(from, to) { for (const { t, s } of film.marks) if (s > from && s <= to) return t.side === 'buy' ? chime.buy() : t.pnl > 0 ? chime.win() : chime.loss(); }
  function step(t) { if (!on || !film || !$('reel')) { on = false; return; } const was = at; at = Math.min(film.length, at + clamp((t - last) / 1000, 0, .1) * speed); last = t; sounds(was, at); show(); if (at >= film.length) { on = false; return drawSheet(); } requestAnimationFrame(step); }
  function play() { if (!film || on || job?.busy) return; if (at >= film.length - .01) at = 0; on = true; last = performance.now(); requestAnimationFrame(step); drawSheet(); }
  function rest() { on = false; drawSheet(); }
  function view() {
    const f = film, busy = job?.busy, name = f ? 'Your ' + f.symbol + ' trade' : 'Replay';
    return sheetFrame(name, html`<div class="reel-stage ${waiting ? 'wait' : ''}"><canvas id="reel" width="${W}" height="${H}" data-a="reel-play" data-keep role="img" aria-label="${f ? 'Replay of your ' + f.symbol + ' trade, ' + pct(f.result.roi) : 'Loading the replay'}"></canvas></div>
      <div class="reel-bar"><button class="ghost" data-a="reel-play" aria-label="${on ? 'Pause' : 'Play'}" ${f && !busy ? '' : raw('disabled')}>${icon(on ? 'pause' : f && at >= f.length - .01 ? 'refresh' : 'play')}</button><input type="range" id="reel-at" data-i="reel-at" min="0" max="1000" value="0" aria-label="Move through the replay" data-keep><button class="ghost reel-speed" data-a="reel-speed" aria-label="Speed, now ${speed} times">${speed}×</button><button class="ghost" data-a="reel-money" aria-label="${f?.amounts === false ? 'Show' : 'Hide'} dollar amounts" title="${f?.amounts === false ? 'Show' : 'Hide'} dollar amounts">${icon(f?.amounts === false ? 'hide' : 'eye')}</button></div>`,
      !f ? '' : busy ? html`<button class="btn" disabled>${icon('video')}<span id="reel-p">Recording ${Math.round(job.p * 100)}%</span></button><button class="btn" data-a="reel-stop">Cancel</button>`
        : job?.blob ? html`${job.share ? html`<button class="btn main" data-a="reel-share">${icon('share')}Share video</button>` : ''}<button class="btn ${job.share ? '' : 'main'}" data-a="reel-save">${icon('save')}Save video</button>`
        : html`${KIND ? html`<button class="btn main" data-a="reel-record">${icon('video')}Make a video</button>` : ''}<button class="btn" data-a="share" data-m="${f.trip.mint}" ${f.trip.closed ? html`data-t="${f.trip.closed}"` : ''}>${icon('share')}Picture</button>`);
  }
  async function start(mint, closedAt) {
    const mine = ++turn; closeSheet(); film = null; on = false; at = 0; speed = 1; job = null; waiting = true; await new Promise(r => setTimeout(r, 30)); openSheet('reel', view, { look: 'reel-sheet', focus: '[data-a=reel-play].ghost', closed: () => { turn++; on = false; stop(); film = null; } });
    try { const f = await shoot(mint, closedAt); f.amounts = !prefs().hideAmounts; f.stage = await backdrop(f); f.cards = await cards(f); if (mine !== turn) return; film = f; waiting = false; if (steady()) { at = f.end + HOLD - .01; drawSheet(); show(); } else { show(); play(); } } catch (e) { if (mine === turn) { closeSheet(); oops(e); } }
  }

  /* ---------- the video ---------- */
  const KIND = typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream ? ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(k => MediaRecorder.isTypeSupported(k)) : null;
  const stop = () => { if (job?.busy) job.quit = true; };
  // Plays the film once into a recorder, at the speed it is meant to have. It waits while the page is out of sight.
  async function record() {
    if (!film || job?.busy || !KIND) return; on = false; const f = film, me = job = { busy: true, p: 0 }, cv = document.createElement('canvas'), g = cv.getContext('2d', { alpha: false }), parts = []; cv.width = 720; cv.height = 900; draw(g, f, 0); drawSheet();
    try {
      const rec = new MediaRecorder(cv.captureStream(FPS), { mimeType: KIND, videoBitsPerSecond: 5e6 }), ended = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = () => no(Error('This browser could not record the video.')); }); rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      const away = () => { if (document.hidden) { if (rec.state === 'recording') rec.pause(); } else if (rec.state === 'paused') { rec.resume(); t0 = performance.now(); } }; let s = 0, t0 = performance.now(), told = 0; document.addEventListener('visibilitychange', away); rec.start(400);
      await new Promise(ok => { const go = t => { if (me.quit) return ok(); s = Math.min(f.length, s + clamp((t - t0) / 1000, 0, .1)); t0 = t; draw(g, f, s); at = s; const seen = $('reel'); if (seen) { const k = seen.getContext('2d', { alpha: false }); k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = 1; k.drawImage(cv, 0, 0, W, H); } const r = $('reel-at'); if (r) r.value = s / f.length * 1000; me.p = s / f.length; if (Math.round(me.p * 100) !== told) { told = Math.round(me.p * 100); const l = $('reel-p'); if (l) l.textContent = 'Recording ' + told + '%'; } if (s >= f.length) setTimeout(ok, 700); else requestAnimationFrame(go); }; requestAnimationFrame(go); });
      document.removeEventListener('visibilitychange', away); if (rec.state !== 'inactive') rec.stop(); await ended; if (me.quit) { if (job === me) job = null; at = 0; if (film === f) { show(); drawSheet(); } return; }
      me.type = KIND.split(';')[0]; me.name = 'solis-' + f.symbol.toLowerCase().replace(/^#/, 'coin-').replace(/[^a-z0-9]+/g, '-') + (/mp4/.test(me.type) ? '.mp4' : '.webm'); me.blob = new Blob(parts, { type: me.type }); if (!me.blob.size) throw Error('This browser could not record the video.');
      me.busy = false; me.share = !!navigator.canShare?.({ files: [new File([me.blob], me.name, { type: me.type })] }); show(); drawSheet(); chime.star();
    } catch (e) { if (job === me) job = null; drawSheet(); oops(e); }
  }
  Object.assign(act, {
    rerun: el => start(el.dataset.m, el.dataset.t), 'reel-play': () => { if (job?.busy) return; on ? rest() : play(); }, 'reel-speed': () => { speed = speed === 1 ? 2 : speed === 2 ? .5 : 1; drawSheet(); }, 'reel-record': record, 'reel-stop': stop,
    'reel-money': async () => { const f = film; if (!f || job?.busy) return; f.amounts = f.amounts === false; job = null; f.stage = await backdrop(f); f.cards = await cards(f); if (film === f) { show(); drawSheet(); } },
    'reel-save': async () => { if (!job?.blob) return; try { await saveFile(job.blob, job.name); toast('Video saved'); } catch (e) { oops(e); } },
    'reel-share': async () => { if (!job?.blob) return; try { await navigator.share({ files: [new File([job.blob], job.name, { type: job.type })] }); } catch (e) { if (e?.name !== 'AbortError') act['reel-save'](); } }
  });
  inputs['reel-at'] = el => { if (!film || job?.busy) return; const was = on; on = false; at = Number(el.value) / 1000 * film.length; draw($('reel').getContext('2d', { alpha: false }), film, at); if (was) drawSheet(); };
  return { shoot, draw, get film() { return film; }, get kind() { return KIND; }, purse, moment };
})();
