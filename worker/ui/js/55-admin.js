/* The admin panel. Pump the coin on screen, dump it, send in a whale or a crowd, and watch what that does to the chart and to your
 * own position. It works in the demo market, where Solis makes the price. Real coins follow their real market, so there the panel only
 * offers the way over. The simulator carries out the commands (scripts/demo/mock-market.mjs). This file is the buttons. */

const Admin = (() => {
  const SPEED = [[10000, 'Fast', '10s'], [45000, 'Normal', '45s'], [240000, 'Slow', '4m']], THEN = [['hold', 'Stays'], ['fade', 'Drifts back'], ['back', 'Snaps back']];
  const UP = [1.5, 2, 5, 10], DOWN = [.75, .5, .2, .05], CROWD = [[-.9, 'Quiet'], [0, 'Normal'], [.5, 'Busy'], [1.2, 'Wild']];
  // goal: what is typed as an exact target. picking: the next tap on the chart sets it. last: the newest pump or dump sent from this page.
  let open = false, goal = '', picking = false, last = null;
  const sim = () => DEMO && window.SolisPractice || null, here = () => sim() && now.view === 'trade' && !Chart.replaying ? onScreen() : null;
  const set = () => { const a = prefs().admin; if (!SPEED.some(s => s[0] === a.ms)) a.ms = 45000; if (!THEN.some(s => s[0] === a.then)) a.then = 'hold'; return a; };

  /* ---------- words and numbers ---------- */
  // 2 reads as 2x, 1.5 as +50% and 0.2 as −80%.
  const times = x => x >= 1.945 ? (x < 9.95 ? +x.toFixed(1) : x < 1000 ? Math.round(x) : short(x)) + 'x' : pct((x - 1) * 100, Math.abs(x - 1) < .095 ? 1 : 0);
  // Two digits are enough to say where a button leads, and they do not flicker with every trade.
  const rough = v => { const [size, unit] = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']].find(u => v >= u[0] * .995) || [1, '']; return '$' + Number((v / size).toPrecision(2)) + unit; };
  const place = (x, p) => byCap(x) ? rough(p * supplyOf(x)) : price(Number(p.toPrecision(2)));
  // Whales in proportion: what sends a small coin flying would not be noticed on a big one. They keep their size while you use them,
  // and only grow or shrink once the pool has.
  const neat = v => { const d = 10 ** Math.floor(Math.log10(v)), n = v / d; return d * (n < 1.6 ? 1 : n < 3.5 ? 2.5 : n < 7.5 ? 5 : 10); };
  let whales = { pool: '', side: 0 };
  function whalesFor(pool, side) { if (whales.pool !== pool || side > whales.side * 3 || side < whales.side / 3) whales = { pool, side, buy: [.05, .25, 1, 2.5].map(k => neat(side * k)), sell: [.05, .15, .35, .7].map(k => neat(side * k)) }; return whales; }
  const cash = v => '$' + (v >= 1e6 ? v / 1e6 + 'M' : v >= 1000 ? v / 1000 + 'K' : v);
  const wait = ms => { const s = Math.max(1, Math.ceil(ms / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };

  /* ---------- what is going on ---------- */
  const state = pool => sim()?.status(pool) || null, running = pool => state(pool)?.runs.at(-1) || null;
  // Counting trades takes a moment, so it is done once a second.
  let counted = { id: '', at: 0, sum: null };
  function since(pool, at) { const id = pool + at, t = Date.now(); if (counted.id !== id || t - counted.at > 950) counted = { id, at: t, sum: at < t ? sim().story(pool, at) : null }; return counted.sum; }
  let pace = { pool: '', at: 0, n: 0 };
  function perMinute(pool) { const t = Date.now(); if (pace.pool !== pool || t - pace.at > 950) pace = { pool, at: t, n: Math.round((sim().story(pool, t - 20000)?.trades || 0) * 3) }; return pace.n; }
  // What came of the last one. Worked out once, when it is over.
  function result(pool) {
    if (!last || last.pool !== pool || running(pool)) return null; const t = Date.now();
    if (!last.sum) { const x = Q.get(pool); last.sum = sim().story(pool, last.at); last.done = t; last.pnl = rideOf(x)?.pnl ?? null; if (!last.sum) last = null; }
    return last && t - last.done < 6e5 ? last : null;
  }
  const doing = r => r.phase === 'reset' ? 'Going back to normal' : r.phase === 'rest' ? (r.up ? 'At the top' : 'At the bottom') : r.phase === 'back' ? (r.up ? 'Dumping it back' : 'Bouncing back') : (r.up ? 'Pumping ' : 'Dumping ') + times(r.x);
  const ended = r => r.reset ? 'Back to normal' : r.cut ? 'Stopped at ' + times(r.sum.price / r.price) : r.then === 'back' ? (r.up ? 'Pumped and dumped' : 'Dumped and bounced') : (r.up ? 'Pumped ' : 'Dumped ') + times(r.x);

  /* ---------- commands ---------- */
  const after = () => { redraw(); Chart.lines(); };
  function send(order) { const x = here(); return x ? sim().send(x.pool, order) : null; }
  function run(times) {
    const x = here(), a = set(); if (!x || !(times > 0)) return; const mine = rideOf(x)?.pnl ?? null, o = send({ type: 'run', x: times, ms: a.ms, then: a.then });
    if (!o) return oops(Error(times < 1 ? 'It is already as low as it can go.' : times > 1 ? 'It is already as high as it can go.' : 'It is already there.'));
    last = { pool: x.pool, at: o.at, up: o.x > 1, x: o.x, then: a.then, price: x.price, mine }; picking = false; buzz([10, 30, 10]); chime.tap(); if (phone.matches && sheet?.name === 'admin') closeSheet(); after();
  }
  // A typed or picked target, as a price per coin.
  const wanted = x => { const v = readNumber(goal); return v > 0 ? (byCap(x) ? v / supplyOf(x) : v) : null; };
  Object.assign(act, {
    admin: () => {
      if (!sim()) return offer(); if (Chart.replaying) Chart.stopReplay(); if (now.view !== 'trade') go('trade'); picking = false;
      if (!phone.matches) { open = !open; return after(); }
      openSheet('admin', () => { const x = here(); return sheetFrame(x ? html`Admin panel <span class="mute">${ticker(x)} ${headline(x)}</span>` : 'Admin panel', x ? body(x) : html`<p class="mute">Open a coin first.</p>`); }, { look: 'clear-sheet admin-sheet' });
    },
    'admin-ms': el => { set().ms = Number(el.dataset.v); save(); after(); }, 'admin-then': el => { set().then = el.dataset.v; save(); after(); }, 'admin-go': el => run(Number(el.dataset.v)),
    'admin-exact': () => { const x = here(), p = x && wanted(x); if (!p) return oops(Error('Type a ' + (x && byCap(x) ? 'market cap, like 5M.' : 'price first.'))); run(p / sim().plan(x.pool, 1).price); },
    'admin-pick': () => { if (picking) return act['admin-unpick'](); picking = true; closeSheet(); Chart.pick(p => { picking = false; const x = here(); if (p > 0 && x) run(p / sim().plan(x.pool, 1).price); after(); }); after(); }, 'admin-unpick': () => { picking = false; Chart.pick(null); after(); },
    'admin-whale': el => { const x = here(), usd = Number(el.dataset.v), side = el.dataset.t; if (!x) return; if (!send({ type: 'order', side, usd })) return oops(Error(side === 'sell' ? 'It is already as low as it can go.' : 'It is already as high as it can go.')); buzz(12); chime.tap(); after(); },
    'admin-crowd': el => { if (send({ type: 'crowd', x: Number(el.dataset.v) })) { buzz(8); after(); } },
    'admin-stop': () => { if (send({ type: 'stop' })) { if (last) last.cut = true; buzz(8); after(); } },
    'admin-reset': () => { const x = here(), o = send({ type: 'reset' }); if (!o) return; last = { pool: x.pool, at: o.at, reset: true, price: x.price, mine: rideOf(x)?.pnl ?? null }; buzz(12); if (phone.matches && sheet?.name === 'admin') closeSheet(); after(); }
  });
  inputs['admin-goal'] = el => { goal = el.value; redraw('admin', 'sheet'); };

  // Real coins cannot be pumped from here, so say so and show the way.
  let bring = false; try { bring = sessionStorage.getItem('solis-admin') === '1'; sessionStorage.removeItem('solis-admin'); } catch { /* storage is off */ }
  const offer = () => openSheet('admin', () => sheetFrame('Admin panel', html`<p>Pump a chart, dump it, or send in a whale, and see what happens to the coin and to your position.</p><p class="mute">It works in the ${modeText('demo', 'Solis')} market. A real coin follows its real price, and nothing here can move that. Your live portfolio stays as it is.</p>`, html`<button class="btn main big" data-a="admin-over">${icon('rocket')}Open it in the ${modeText('demo', 'Solis')} market</button>`));
  act['admin-over'] = () => { try { sessionStorage.setItem('solis-admin', '1'); } catch { /* it opens without the panel */ } switchMarket('practice'); };

  /* ---------- the panel ---------- */
  const seg = (name, list, on) => html`<div class="seg tight">${list.map(([v, text, note]) => html`<button data-a="${name}" data-v="${v}" class="${on === v ? 'on' : ''}" aria-pressed="${String(on === v)}">${text}${note ? html`<small>${note}</small>` : ''}</button>`)}</div>`;
  function report(x) { // the pump under way, or what came of the last one
    const r = running(x.pool), at = s => html`<b>${spot(x, s)}</b>`, trades = s => s ? html`${count(s.trades)} trades, <span class="up">${money(s.bought)}</span> bought, <span class="down">${money(s.sold)}</span> sold` : raw('&nbsp;');
    if (r) { const s = since(x.pool, r.at); return html`<div class="ad-now" data-k="now"><div class="row between"><b>${doing(r)}</b><span>${wait(r.left)} left</span><button class="btn small" data-a="admin-stop">Stop</button></div><div class="ad-bar ${r.phase === 'back' ? (r.up ? 'down' : 'up') : r.phase === 'reset' ? '' : r.up ? 'up' : 'down'}"><i style="transform:scaleX(${r.done.toFixed(3)})"></i></div><small>${trades(s)}</small></div>`; }
    const e = result(x.pool); if (!e) return ''; const s = e.sum, now1000 = 1000 * s.price / e.price;
    return html`<div class="ad-now" data-k="now"><div class="row between"><b>${ended(e)}</b><button class="ghost" data-a="admin-clear" aria-label="Clear">${icon('x')}</button></div><small>${at(e.price)} to ${at(s.price)}${e.then === 'back' && !e.cut ? html`, by way of ${at(e.up ? s.high : s.low)}` : ''}</small><small>${trades(s)}</small>
      <small>${prefs().hideAmounts ? '' : num(e.pnl) ? html`Your PnL${num(e.mine) ? html` went from <b class="${tone(e.mine)}">${gain(e.mine)}</b> to` : ' is'} <b class="${tone(e.pnl)}">${gain(e.pnl)}</b>` : html`$1,000 in at the start would be worth <b class="${tone(now1000 - 1000)}">${usd(now1000)}</b> now`}</small></div>`;
  }
  act['admin-clear'] = () => { last = null; redraw(); };
  function body(x) {
    const S = sim(), a = set(), st = state(x.pool), base = S.plan(x.pool, 1); if (!base) return ''; const low = S.plan(x.pool, 1e-9).x, top = S.plan(x.pool, 1e12).x, big = whalesFor(x.pool, base.side);
    // A coin cannot fall below the money that has to stay in its pool, so some of the deep dumps end in the same place. One of them is enough.
    const move = (list, look) => { let was = 1; return html`<div class="four">${list.map(m => { const p = S.plan(x.pool, m), same = Math.abs(p.x / was - 1) < .02; was = p.x; return html`<button class="${look}" data-a="admin-go" data-v="${m}" ${same ? raw('disabled') : ''} title="Takes about ${money(p.usd)} of ${m > 1 ? 'buys' : 'sells'}">${times(p.short && !same ? p.x : m)}<small>${same ? DASH : place(x, p.target)}</small></button>`; })}</div>`; };
    const whale = side => html`<div class="four">${big[side].map(v => { const m = side === 'buy' ? Math.min(top, (1 + v / base.side) ** 2) : Math.max(low, Math.max(0, 1 - v / base.side) ** 2); return html`<button class="${side === 'buy' ? 'b' : 's'}" data-a="admin-whale" data-t="${side}" data-v="${v}" title="One ${side === 'buy' ? 'buy' : 'sale'} of ${usd(v)}">${cash(v)}<small>${times(m)}</small></button>`; })}</div>`;
    const p = wanted(x), to = p && S.plan(x.pool, p / base.price), away = st?.away || 1, pushed = st && (Math.abs(away - 1) > .03 || st.crowd || st.runs.length), crowd = CROWD.reduce((m, c) => Math.abs(c[0] - (st?.crowd || 0)) < Math.abs(m - (st?.crowd || 0)) ? c[0] : m, 0);
    return html`${report(x)}
      <div class="ad-set"><span>Speed</span>${seg('admin-ms', SPEED, a.ms)}<span>Then it</span>${seg('admin-then', THEN, a.then)}
        <span>Pump</span>${move(UP, 'b')}<span>Dump</span>${move(DOWN, 's')}</div>
      <form class="ad-exact" data-s="admin-exact"><input data-i="admin-goal" value="${goal}" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Exact ${byCap(x) ? 'market cap' : 'price'}" placeholder="${byCap(x) ? 'MC, like 5M' : 'Price'}"><button class="btn small">Go</button><button type="button" class="btn small ${picking ? 'main' : ''}" data-a="admin-pick" title="Pick the target on the chart">${icon('target')}On chart</button></form>
      ${to ? html`<small class="ad-note">${to.short ? html`It can only get to <b>${place(x, to.target)}</b>. ` : ''}${Math.abs(to.x - 1) < .004 ? 'It is already there.' : html`<b class="${tone(to.x - 1)}">${times(to.x)}</b> from here. Takes about ${money(to.usd)} of ${to.x > 1 ? 'buys' : 'sells'}.`}</small>` : ''}
      <div class="ad-set"><span>Whale<br>buys</span>${whale('buy')}<span>Whale<br>sells</span>${whale('sell')}<span>Crowd</span>${seg('admin-crowd', CROWD, crowd)}</div>
      <div class="ad-foot"><button class="btn small" data-a="admin-reset" ${pushed && running(x.pool)?.phase !== 'reset' ? '' : raw('disabled')}>${icon('replay')}Back to normal</button><small>${Math.abs(away - 1) > .03 ? `${away >= 1.945 ? times(away) : Math.round(Math.abs(away - 1) * 100) + (away > 1 ? '% above' : '% below')} normal` : html`${count(perMinute(x.pool))} trades a minute`}</small></div>`;
  }
  region('admin', null, () => {
    if (bring && here()) { bring = false; setTimeout(act.admin, 300); }
    const el = $('admin'), x = open && !phone.matches ? here() : null; el.hidden = !x; if (!x) return;
    paint(el, html`<div class="instant-head">${icon('rocket', 'violet')}<b>Admin panel <span class="thin mute">${ticker(x)}</span></b><button class="ghost" data-a="admin" title="Close (U)" aria-label="Close">${icon('x')}</button></div><div class="instant-body">${body(x)}</div>`);
    // Until someone moves it, it lies over the coin list, so the chart and the trade buttons stay in view.
    const at = prefs().adminAt; if (at && el.style.left) return; const rail = $('rail').getBoundingClientRect(), center = $('chart-box').getBoundingClientRect(), x0 = at?.[0] ?? (rail.width > 200 ? rail.left : center.left + 8), y0 = at?.[1] ?? Math.max(rail.height ? rail.top : center.top, 64); el.style.width = (rail.width > 200 ? clamp(rail.width, 276, 312) : 300) + 'px';
    el.style.left = clamp(x0, 4, Math.max(4, innerWidth - el.offsetWidth - 4)) + 'px'; el.style.top = clamp(y0, 4, Math.max(4, innerHeight - el.offsetHeight - 4)) + 'px';
  });
  movable($('admin'), at => { prefs().adminAt = at; });

  // While the panel is put away, a strip over the chart says what is happening. On a phone this is what you see while you trade the pump.
  let covers = null; // where the strip lies on the chart, so no label ends up underneath
  const measure = el => { const a = el.getBoundingClientRect(), b = $('chart-stage').getBoundingClientRect(); covers = [a.left - b.left - 2, 0, a.right - b.left + 2, a.bottom - b.top + 3]; };
  region('runbar', ['trade'], () => {
    const el = $('runbar'), x = here(), r = x && running(x.pool), shown = x && (open && !phone.matches || sheet?.name === 'admin'), e = x && !r && result(x.pool), fresh = e && Date.now() - e.done < 8000; $('chart-stage').classList.toggle('picking', picking);
    el.hidden = !(x && (picking || !shown && (r || fresh))); if (el.hidden) { covers = null; return; }
    if (picking) { covers = null; return paint(el, html`${icon('target')}<b>Tap the chart where the price should go</b><button class="btn small" data-a="admin-unpick">Cancel</button>`); }
    if (r) paint(el, html`<i class="ad-fill ${r.phase === 'back' ? (r.up ? 'down' : 'up') : r.phase === 'reset' ? '' : r.up ? 'up' : 'down'}" style="transform:scaleX(${r.done.toFixed(3)})"></i><b>${doing(r)}</b><span>${wait(r.left)}</span><button class="btn small" data-a="admin-stop">Stop</button>`);
    else paint(el, html`<b>${ended(e)}</b><span class="rb-count">${count(e.sum.trades)} trades</span><button class="btn small" data-a="admin">Panel</button>`);
    measure(el);
  });

  return {
    get open() { return open; }, get picking() { return picking; }, get covers() { return covers; },
    // Where the pump or dump on screen is heading, for the chart.
    goal() { const x = here(), r = x && running(x.pool); return r?.to > 0 && r.phase === 'run' ? { price: r.to, name: (r.up ? 'Pump ' : 'Dump ') + times(r.x) } : null; }
  };
})();
