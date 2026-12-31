/* How the market answers you. In the demo market an order that people can see in the pool draws an answer: others copy it, sell into
 * it, panic, or buy your dip. The simulator decides and trades it out (scripts/demo/mock-market.mjs), so it is in the candles, the
 * volume and the trade list. This file tells you about it. Real coins follow their real market, and nobody there sees paper trades. */

const Crowd = (() => {
  // How each kind of answer reads while it is going on, when it is over, and as a tag in the trade list.
  const WORDS = {
    copied: ['copying you', 'copied you', 'Copied you'], soldinto: ['selling into you', 'sold into you', 'Sold into you'], panic: ['panic selling', 'panic sold', 'Panic sold'],
    dip: ['buying your dip', 'bought your dip', 'Bought your dip'], tailed: ['tailing you', 'tailed you', 'Tailed you']
  };
  const LINGER = 6500, sim = () => DEMO && window.SolisPractice || null, on = () => !!sim() && prefs().crowd !== false;
  // People who follow your callouts also watch your trades. 0 to 1.
  const fans = () => { const n = Ledger.followers(engine.S.calls); return n / (n + 300); };
  // An answer that is still coming in is kept on the trade or callout it belongs to, so a reload or another tab picks it up.
  const open = () => [...engine.S.trades.slice(0, 40), ...engine.S.calls.slice(0, 4)].filter(t => t.crowd?.at), over = [];
  let covers = null; // where the note lies on the chart, so no label ends up underneath

  function hear(t, left = 0) {
    if (!on() || t.reason === 'Written off') return; const had = Ledger.followers(engine.S.calls);
    if (engine.dumped(t, t.quantity + left)) { const gone = had - Ledger.followers(engine.S.calls); save(); if (gone > 0) setTimeout(() => toast('Your followers saw you sell', { detail: gone + ' of them left.', icon: 'mega', kind: 'warn', key: 'dumped' }), 1500); }
    const o = sim().react(t.pool, { side: t.side, usd: t.quantity * t.fill, fans: fans() });
    if (o) { t.crowd = { at: o.at }; save(); redraw('crowd'); }
  }
  // A callout of yours. Whoever follows you may buy in after it.
  function told(c) { if (!on()) return; const o = sim().react(c.pool, { call: true, fans: fans() }); if (o) { c.crowd = { at: o.at }; save(); redraw('crowd'); } }
  const read = new Map(); // answers looked up in the past second: counting them means going through the trades
  function look(t) { const id = t.pool + t.crowd.at, had = read.get(id), at = Date.now(); if (had && at - had.at < 900) return had.e; const e = sim()?.echo(t.pool, t.crowd.at) || null; read.set(id, { at, e }); if (read.size > 30) read.delete(read.keys().next().value); return e; }
  function tick() {
    if (!sim()) return; let done = false;
    for (const t of open()) { const e = look(t); if (e && !e.over || !leader) continue; if (e) over.push({ t, e, until: Date.now() + (e.why ? LINGER : 0) }); if (e?.people) t.crowd = { why: e.why, n: e.people, usd: Math.round(e.usd), moved: +e.moved.toFixed(1) }; else delete t.crowd; done = true; }
    while (over.length && over[0].until < Date.now()) over.shift(); if (done) { save(); Chart.marks(); } redraw('crowd');
  }
  const wallet = w => html`<i class="cw-face" style="--h:${privateColors[seedOf(w) % 8]}">${w.slice(0, 1)}</i>`;
  // Who answers you rises from the candle they moved: the biggest few at a time, and nobody for pocket change.
  // The note adds them up in the same moment, so it never says less than what is rising.
  function rise(list) { if (!list.length || Chart.replaying) return; for (const id of read.keys()) if (id.startsWith(now.pool)) read.delete(id); redraw('crowd'); const big = list.filter(d => d.usd >= 5).sort((a, b) => b.usd - a.usd).slice(0, 3); if (big.length) Chart.puff(big.map(d => ({ side: d.side, mark: html`${wallet(d.wallet)}${money(d.usd)}` }))); }
  const people = n => n + (n === 1 ? ' trader' : ' traders');
  region('crowd', ['trade'], () => {
    const el = $('crowd'), t = !Chart.replaying && sim() && open().filter(x => x.pool === now.pool).sort((a, b) => b.crowd.at - a.crowd.at)[0], late = !t && over.filter(x => x.t.pool === now.pool && x.until > Date.now()).at(-1), e = t ? look(t) : late?.e, since = t && Date.now() - t.crowd.at;
    // Nobody cared: say so once, a few seconds after the order, and leave it at that.
    const calm = e?.kind === 'calm', show = e && (!calm || since < 8000); el.hidden = !show; if (!show) { covers = null; return; }
    const what = e.side === 'call' ? 'Your call is out' : 'Everybody can see your ' + money(t ? t.quantity * t.fill : 0) + (e.side === 'buy' ? ' buy' : ' sale'), said = WORDS[e.why];
    paint(el, calm && since > 2500 ? html`<b class="mute">${e.side === 'call' ? 'Nobody is listening yet' : 'The market shrugged'}</b>` : !e.people ? html`${icon('eye')}<b>${what}</b>` : html`<span class="cw-faces">${e.wallets.slice(0, 4).map(wallet)}</span><b>${phone.matches ? e.people : people(e.people)} ${said[late ? 1 : 0]}</b><span class="cw-sum">${money(e.usd)}</span><span class="${ptone(e.moved)}">${pct(e.moved)}</span>`);
    const a = el.getBoundingClientRect(), b = $('chart-stage').getBoundingClientRect(); covers = [a.left - b.left - 2, 0, a.right - b.left + 2, a.bottom - b.top + 3];
  });

  /* ---------- moments ----------
   * A position that doubles, and one that has lost half with nothing to stop it. Each is told once. Your own spike does not count. */
  const STEPS = [2, 5, 10, 25, 50, 100];
  function moments() {
    if (!prefs().moments || !leader) return;
    for (const p of Object.values(engine.S.positions)) {
      if (p.dead || !(p.mark > 0) || Date.now() - (p.markAt || 0) > Ledger.FRESH_MS) continue; const x = p.mark / p.entry, step = STEPS.filter(s => x >= s).at(-1) || 0, name = ticker(p);
      if (step > (p.told || 0)) {
        p.told = step; save(); const r = engine.ride(p.pool, p.mint), init = initialsPct(p); act['moment-go'] = () => init ? act.initials({ dataset: { p: p.pool } }) : act.share({ dataset: { m: p.mint } });
        toast(name + ' is up ' + step + 'x', { detail: (prefs().hideAmounts ? '' : gain(r.pnl) + ' so far. ') + (init ? 'Sell initials takes back what you put in and lets the rest ride.' : ''), icon: 'rocket', do: ['moment-go', init ? 'Sell initials' : 'Share'], ms: 11000, key: 'moment' + p.pool }); chime.win(); buzz([12, 40, 12, 40, 30]); notice(name + ' is up ' + step + 'x', 'Your position made ' + gain(r.pnl) + ' so far.', p.pool);
      } else if (x <= .5 && !p.warned && !(p.exits || []).some(r => !r.done && r.type !== 'tp')) { p.warned = true; save(); act['moment-stop'] = () => act['exits-pos']({ dataset: { p: p.pool } }); toast(name + ' has lost half', { detail: 'There is no stop loss under it.', kind: 'warn', do: ['moment-stop', 'Set one'], ms: 9000, key: 'moment' + p.pool }); }
    }
  }
  return {
    hear, told, tick, rise, moments, fans, get covers() { return covers; }, tag: why => WORDS[why]?.[2] || '',
    // What came of a trade, for its mark on the chart.
    note: list => { const l = list.map(t => t.crowd).filter(c => c?.n), n = l.reduce((a, c) => a + c.n, 0); return l.length && l.every(c => c.why === l[0].why) ? people(n) + ' ' + WORDS[l[0].why][1] + ', ' + money(l.reduce((a, c) => a + c.usd, 0)) : ''; }
  };
})();
