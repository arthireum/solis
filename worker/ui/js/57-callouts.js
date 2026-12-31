/* Callouts: somebody tells everybody about a coin. In the demo market sixteen made-up callers do it around the clock
 * (scripts/demo/callouts.mjs), some of them better than others, and you can call coins out yourself. Every call is measured the same way:
 * from the price when it was posted. With real coins Solis only keeps score of your own. */

const Calls = (() => {
  const sim = () => DEMO && window.SolisPractice || null, crew = () => sim()?.callers || [], follows = id => engine.S.follows.includes(id);
  let tab = 'latest', cache = { at: 0, id: '', list: [] };

  /* ---------- who ---------- */
  const initials = name => name.split(' ').filter(w => /^[A-Z]/.test(w) && w !== 'The').slice(0, 2).map(w => w[0]).join('');
  const hueOf = id => privateColors[(id * 3 + 1) % 8], nameOf = id => id === 'me' ? 'You' : crew()[id]?.name || 'Somebody';
  const face = (id, s = 30) => id === 'me' ? html`<i class="cface me" style="--s:${s}px" aria-hidden="true">${icon('mega')}</i>` : html`<i class="cface" style="--s:${s}px;--h:${hueOf(id)}" aria-hidden="true">${initials(nameOf(id))}</i>`;
  const bell = id => html`<button class="btn small ${follows(id) ? 'on' : ''}" data-a="follow" data-v="${id}" aria-pressed="${String(follows(id))}">${icon(follows(id) ? 'bell-on' : 'bell')}${follows(id) ? 'Following' : 'Follow'}</button>`;
  act.follow = (el, e) => {
    e?.stopPropagation(); const id = Number(el.dataset.v), S = engine.S; if (!crew()[id]) return; const on = !follows(id); S.follows = on ? [...S.follows, id] : S.follows.filter(f => f !== id); save(); buzz(8); redraw();
    toast(on ? 'Following ' + nameOf(id) : 'You no longer follow ' + nameOf(id), on ? { detail: prefs().callAlerts ? 'You get a message with every new call.' : 'Messages about new calls are off in Preferences.', icon: 'bell-on' } : {});
  };

  /* ---------- the calls ---------- */
  // Your own calls in the same shape as everybody else's: the price on screen then and now, and the best one the market reached since.
  // The simulator remembers every price, a live coin counts from what was seen.
  function own(c) { const m = sim()?.price(c.pool) ?? Q.get(c.pool)?.price ?? c.last, p = m > 0 ? m * Math.exp(engine.pushAt(c.pool)) : c.price; return { ...c, by: 'me', now: p, x: p / c.price, peak: Math.max(c.top, p) / c.price }; }
  function keepScore() { const s = sim(), t = Date.now(); let news = false; if (!leader) return; for (const c of engine.S.calls) { if (t - c.at > 864e5) continue; if (s) { const b = s.best(c.pool, c.seen || c.at); c.seen = t; if (b && b.top > c.top) { c.top = b.top; c.topAt = b.at; news = true; } } else { const p = Q.get(c.pool)?.price; if (p > 0) c.last = p; } } if (news) save(); }
  // Somebody else's call at the price on screen, your own push included.
  const shown = c => { const up = Math.exp(engine.pushAt(c.pool)); return up === 1 ? c : { ...c, now: c.now * up, x: c.x * up, peak: Math.max(c.peak, c.x * up) }; };
  const gone = c => !engine.S.hidden[c.mint];
  function list(which) {
    const id = which + engine.S.follows + engine.S.calls.length, t = Date.now(); if (cache.id === id && t - cache.at < 900) return cache.list; const s = sim(), mine = () => engine.S.calls.map(own);
    const all = which === 'mine' ? mine() : !s ? [] : which === 'follow' ? engine.S.follows.flatMap(f => s.calls(12, f)).sort((a, b) => b.at - a.at).slice(0, 40).map(shown) : [...mine().filter(c => t - c.at < 3 * 36e5), ...s.calls(40).map(shown)].sort((a, b) => b.at - a.at); cache = { at: t, id, list: all.filter(gone) }; return cache.list;
  }
  // Everything called on one coin, newest first.
  const on = (pool, since = 0) => { const x = Q.get(pool); return [...engine.S.calls.filter(c => c.pool === pool || c.mint === x?.mint).filter(c => c.at >= since).map(own), ...(sim()?.callsOn(pool, since) || []).map(shown)].sort((a, b) => b.at - a.at); };
  let near = { pool: '', at: 0, n: 0 }; const countOn = pool => { const t = Date.now(); if (near.pool !== pool || t - near.at > 4000) near = { pool, at: t, n: on(pool, t - 864e5).length }; return near.n; };

  /* ---------- the board ---------- */
  const since = c => html`<b class="${ptone((c.x - 1) * 100)}">${multiple(c.x)}</b>`, best = c => html`<span class="${c.peak >= 1.995 ? 'cbest doubled' : 'cbest'}">${c.peak < 1.0005 ? DASH : multiple(c.peak)}</span>`, capAt = c => num(c.cap) ? money(c.cap) : priceText(c.price), capNow = c => num(c.cap) ? money(c.cap * c.x) : priceText(c.now);
  const byline = c => c.by === 'me' ? html`<b class="you">You</b>` : html`<button class="cname" data-a="caller" data-v="${c.by}"><b>${nameOf(c.by)}</b>${follows(c.by) ? icon('bell-on') : ''}</button>`;
  const xs = v => num(v) ? (v < 9.95 ? v.toFixed(1) : count(Math.round(v))) + 'x' : DASH;
  const row = c => html`<tr data-k="${c.id}" data-row="${c.pool}"><td><div class="who">${face(c.by, 34)}<div>${byline(c)}<br><small>${c.dumped ? 'You sold right after it' : c.text || 'No comment'}</small></div></div></td><td style="text-align:left"><div class="who">${coinPic(c, 30)}<div><a class="cover" href="#t-${c.pool}" data-a="coin" data-p="${c.pool}"><b>${ticker(c)}</b></a><br><small>${coinName(c)}</small></div></div></td><td>${capAt(c)}</td><td>${capNow(c)}</td><td>${since(c)}</td><td>${best(c)}</td><td class="mute">${ago(c.at)}</td><td class="end">${zap(c)}</td></tr>`;
  const card = c => html`<article class="ccard" data-k="${c.id}" data-row="${c.pool}"><a class="cover" href="#t-${c.pool}" data-a="coin" data-p="${c.pool}" aria-label="Open ${ticker(c)}"></a><header>${face(c.by, 26)}${byline(c)}<small>${ago(c.at)}</small></header><div class="cc-main">${coinPic(c, 40)}<div class="who"><b>${ticker(c)}</b><small>${capAt(c)} → ${capNow(c)}</small></div><div class="vals">${since(c)}<small>best ${best(c)}</small></div>${zap(c)}</div>${c.dumped ? html`<p>You sold right after it</p>` : c.text ? html`<p>${c.text}</p>` : ''}</article>`;
  const TABS = () => [...(sim() ? [['latest', 'Latest'], ['top', phone.matches ? 'Top' : 'Top callers'], ['follow', 'Following']] : []), ['mine', 'Yours']];
  function record(n) { const l = engine.S.calls.map(own), hits = l.filter(c => c.peak >= 2).length, top = l.reduce((a, c) => !a || c.peak > a.peak ? c : a, null); return html`<div class="cells three crecord">${sim() ? html`<div><small>Followers</small><b>${count(n)}</b></div>` : html`<div><small>Calls</small><b>${l.length}</b></div>`}<div><small>Hit 2x</small><b>${l.length ? Math.round(hits / l.length * 100) + '%' : DASH}</b></div><div><small>Best call</small><b>${top && top.peak > 1.0005 ? html`${ticker(top)} ${multiple(top.peak)}` : DASH}</b></div></div>`; }
  function callers() {
    const rows = sim().callTable(); if (!rows) { setTimeout(() => redraw('discover', 'sheet'), 60); return bones(8); }
    const who = r => { const p = crew()[r.by]; return html`<div class="who">${face(r.by, 34)}<div><button class="cname" data-a="caller" data-v="${r.by}"><b>${p.name}</b></button><br><small>${p.about}</small></div></div>`; }, top = r => r.best ? html`<a class="cbestof" href="#t-${r.best.pool}" data-a="coin" data-p="${r.best.pool}"><span>${ticker(r.best)}</span><b class="up">${xs(r.best.x)}</b></a>` : DASH;
    if (phone.matches) return html`<div class="cards">${rows.map((r, i) => html`<article class="ccard" data-k="${r.by}"><header><span class="crank">${i + 1}</span>${face(r.by, 30)}<button class="cname" data-a="caller" data-v="${r.by}"><b>${crew()[r.by].name}</b></button>${bell(r.by)}</header><dl class="cstats"><div><dt>Hit 2x</dt><dd>${Math.round(r.wins * 100)}%</dd></div><div><dt>Usual best</dt><dd>${xs(r.usual)}</dd></div><div><dt>Best today</dt><dd>${r.best ? xs(r.best.x) : DASH}</dd></div><div><dt>Calls</dt><dd>${r.calls}</dd></div></dl></article>`)}</div>`;
    return html`<table class="tbl big callers"><thead><tr><th>Caller</th><th title="Calls that at least doubled within an hour">Hit 2x</th><th title="The best price in the hour after a call, for the caller's middle call">Usual best</th><th>Best today</th><th>Calls (24h)</th><th>Followers</th><th></th></tr></thead><tbody>${rows.map((r, i) => html`<tr data-k="${r.by}"><td><div class="row"><span class="crank">${i + 1}</span>${who(r)}</div></td><td class="bar buy" style="--w:${(r.wins * 100).toFixed(0)}%">${Math.round(r.wins * 100)}%</td><td>${xs(r.usual)}</td><td>${top(r)}</td><td>${r.calls}</td><td class="mute">${short(crew()[r.by].fans)}</td><td class="end">${bell(r.by)}</td></tr>`)}</tbody></table>`;
  }
  function board() {
    if (!TABS().some(t => t[0] === tab)) tab = TABS()[0][0]; const rows = tab === 'top' ? [] : list(tab), n = Ledger.followers(engine.S.calls);
    const pick = html`<button class="btn" data-a="call-pick">${icon('mega')}Call one out</button>`, head = html`<div class="cbar"><div class="seg">${TABS().map(([v, l]) => html`<button data-a="calls-tab" data-v="${v}" class="${tab === v ? 'on' : ''}">${l}${v === 'follow' && engine.S.follows.length ? html` <small>${engine.S.follows.length}</small>` : ''}</button>`)}</div>${phone.matches ? quickChip() : html`<span class="gap"></span>${pick}`}</div>`;
    const foot = html`<p class="source">${sim() ? modeText('These callers are made up, like everything in the demo market. ', '') + 'A call is measured from the price when it was posted.' : 'With real coins Solis only keeps score of your own calls.'}</p>`;
    if (tab === 'top') return html`${head}${callers()}${foot}`; const mine = tab === 'mine' ? html`${record(n)}${phone.matches ? html`<div class="cpick">${pick}</div>` : ''}` : '';
    if (!rows.length) return html`${head}${mine}${tab === 'follow' ? nothing('You do not follow anybody yet', 'Look at who is doing well, and follow them to get a message with every call.', html`<button class="btn" data-a="calls-tab" data-v="top">Top callers</button>`) : tab === 'mine' ? nothing('No calls yet', sim() ? 'Buy a coin, then tell everybody about it. Good calls bring you followers, and followers buy what you call.' : 'Buy a coin, then call it out. Solis keeps track of how far it runs.') : nothing('Quiet right now', 'New calls show up here as they are posted.')}${foot}`;
    return phone.matches ? html`${head}${mine}<div class="cards">${rows.map(card)}</div>${foot}` : html`${head}${mine}<table class="tbl big calls"><thead><tr><th>Caller</th><th style="text-align:left">Coin</th><th>Called at</th><th>Now</th><th>Since</th><th>Best</th><th>Age</th><th><span class="sr">Buy</span></th></tr></thead><tbody>${rows.map(row)}</tbody></table>${foot}`;
  }
  act['calls-tab'] = el => { tab = el.dataset.v; redraw('discover'); };
  act.callouts = el => { if (el?.dataset?.v) tab = el.dataset.v; closeSheet(); D.mode = 'calls'; D.meta = null; go('discover'); redraw(); };

  /* ---------- one caller, and one coin ---------- */
  const line = c => html`<div class="cline" data-k="${c.id}">${c.by === 'me' ? face('me', 26) : ''}<a href="#t-${c.pool}" data-a="coin" data-p="${c.pool}">${coinPic(c, 26)}<b>${ticker(c)}</b></a><small>at ${capAt(c)}, ${ago(c.at)} ago</small><span class="gap"></span>${since(c)}<small>best ${best(c)}</small></div>`;
  act.caller = (el, e) => {
    e?.stopPropagation(); const id = Number(el.dataset.v), p = crew()[id]; if (!p) return;
    openSheet('caller', () => { const r = sim().callTable()?.find(x => x.by === id), l = sim().calls(12, id).map(shown); if (!r) setTimeout(() => redraw('sheet'), 60); return sheetFrame(html`<span class="chead">${face(id, 34)}${p.name}</span>`, html`<p class="mute">${p.about} ${short(p.fans)} followers.</p><div class="cells three"><div><small>Hit 2x</small><b>${r ? Math.round(r.wins * 100) + '%' : DASH}</b></div><div><small>Usual best</small><b>${r ? xs(r.usual) : DASH}</b></div><div><small>Calls (24h)</small><b>${r ? r.calls : DASH}</b></div></div><div class="clines">${l.map(line)}</div>`, bell(id)); });
  };
  // The panel under the chart: who called this coin, and when.
  function coinTab() {
    const x = current(), l = x ? on(x.pool, Date.now() - 864e5) : [], held = engine.S.positions[x?.pool], button = html`<button class="mini" data-a="call-out">${icon('mega')}Call it out</button>`;
    if (!l.length) return nothing('Nobody has called ' + (ticker(x) || 'this coin') + ' in the past day', held ? 'Be the first.' : sim() ? 'Callers post on Discover, under Callouts.' : 'Your own calls show up here.', held ? html`<button class="btn small" data-a="call-out">${icon('mega')}Call it out</button>` : '');
    return html`<div class="dock-tools"><small>${l.length === 1 ? 'One call' : l.length + ' calls'} in the past day</small>${held ? button : ''}</div><div class="scroll"><table class="tbl calls"><thead><tr><th>Caller</th><th>Called at</th><th>Since</th><th>Best</th><th>Age</th></tr></thead><tbody>${l.slice(0, 40).map(c => html`<tr data-k="${c.id}"><td><div class="who">${face(c.by, 26)}<div>${byline(c)}${phone.matches ? '' : html` <small>${c.text}</small>`}</div></div></td><td>${capAt(c)}</td><td>${since(c)}</td><td>${best(c)}</td><td class="mute">${ago(c.at)}</td></tr>`)}</tbody></table></div>`;
  }
  const chip = x => { const n = countOn(x.pool); return n ? html`<button class="calls-chip" data-a="coin-calls" title="${n === 1 ? 'One callout' : n + ' callouts'} in the past day" aria-label="${n === 1 ? 'One callout' : n + ' callouts'} in the past day">${icon('mega')}${n}</button>` : ''; };
  act['coin-calls'] = () => { act.dock({ dataset: { v: 'calls' } }); if (phone.matches) { glideTo('dock'); requestAnimationFrame(() => requestAnimationFrame(() => { const t = $('dock-tabs'), on = t.querySelector('.on'); if (on) t.scrollLeft = on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2; })); } };

  /* ---------- your own ---------- */
  const SAY = ['Early. Small bag.', 'Volume just woke up.', 'Holding this one.', 'Send it.', 'Risky, but I like it.', 'Dip looks bought.'];
  let words = SAY[0];
  function sheetFor(pool) {
    const p = engine.S.positions[pool]; if (!p) return oops(Error('Buy some first. You can only call out a coin you hold.')); words = SAY[0];
    openSheet('call', () => { const x = live(p), n = Ledger.followers(engine.S.calls); return sheetFrame('Call out ' + ticker(x), html`<div class="cc-main">${coinPic(x, 44)}<div class="who"><b>${ticker(x)}</b><small>${headline(x)}${byCap(x) ? ' MC' : ''} right now</small></div>${sim() ? html`<div class="vals"><b>${count(n)}</b><small>${n === 1 ? 'follower' : 'followers'}</small></div>` : ''}</div>
      <div class="tags csay">${SAY.map(s => html`<button class="btn small ${words === s ? 'on' : ''}" data-a="call-say" data-v="${s}">${s}</button>`)}</div><label class="label">What you say<span class="field"><input data-i="call-words" maxlength="90" value="${words}" autocomplete="off" enterkeyhint="send"></span></label>
      <p class="mute">${sim() ? (n ? 'Your followers see it, and some of them buy.' : 'Nobody follows you yet. Calls that run bring you followers, and followers buy what you call.') + ' You can call a coin once an hour.' : 'Nobody else sees this. Solis marks it on the chart and keeps score.'}</p>`, html`<button class="btn main big" data-a="call-send" data-p="${pool}">${icon('mega')}Call it out</button>`); });
  }
  Object.assign(act, {
    'call-out': () => { const x = current(); if (x) sheetFor(x.pool); }, 'call-say': el => { words = el.dataset.v; drawSheet(); },
    'call-pick': () => { const held = Object.values(engine.S.positions).filter(p => !p.dead); if (held.length === 1) return sheetFor(held[0].pool); openSheet('call', () => sheetFrame('Call out a coin', held.length ? html`<p class="mute">Which of the coins you hold?</p><div class="clines">${held.map(p => html`<button class="cline" data-a="call-this" data-p="${p.pool}">${coinPic(p, 30)}<b>${ticker(p)}</b><span class="gap"></span><span class="${ptone(engine.ride(p.pool, p.mint).pct)}">${pct(engine.ride(p.pool, p.mint).pct)}</span></button>`)}</div>` : nothing('Buy a coin first', 'You can only call out a coin you hold.'))); },
    'call-this': el => sheetFor(el.dataset.p),
    'call-send': el => { try { const c = engine.callOut(el.dataset.p, words); save(); closeSheet(); near.at = cache.at = 0; Crowd.told(c); addLog('call', 'Called out ' + c.symbol + (num(c.cap) ? ' at ' + money(c.cap) : ''), c); chime.star(); buzz([8, 30, 8]); toast('You called out ' + ticker(c), { detail: num(c.cap) ? 'At ' + money(c.cap) + ' market cap.' : '', icon: 'mega', ...(now.view === 'trade' && now.pool === c.pool ? {} : { go: c.pool }) }); Chart.marks(); redraw(); } catch (e) { oops(e); } }
  });
  inputs['call-words'] = el => { words = el.value; };

  // New calls by the people you follow.
  let heard = Date.now();
  function listen() {
    const s = sim(), S = engine.S, from = heard; heard = Date.now(); keepScore(); if (!s || !prefs().callAlerts || !S.follows.length) return;
    for (const c of s.callsSince(from, new Set(S.follows))) { const what = nameOf(c.by) + ' called ' + ticker(c); toast(what, { detail: 'At ' + capAt(c) + '. “' + c.text + '”', icon: 'mega', go: c.pool, ms: 9000, key: 'call' + c.by }); chime.alert(); notice(what, 'At ' + capAt(c) + ' market cap', c.pool); }
  }
  // What a mark on the chart says about the calls in its candle.
  const told = l => l.map(t => t.call).slice(0, 3).flatMap(c => [(c.by === 'me' ? 'You' : nameOf(c.by)) + ' called it at ' + capAt(c), clockText(c.at) + ', best since ' + multiple(c.peak)]);
  return { board, coinTab, chip, on, countOn, listen, told, initials: id => id === 'me' ? '' : initials(nameOf(id)), hueOf, face, multiple };
})();
