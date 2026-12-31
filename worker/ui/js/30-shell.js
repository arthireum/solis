/* Navigation, messages, sheets, menus, sound and look. */

const VIEWS = ['trade', 'trenches', 'discover', 'portfolio', 'activity', 'trackers', 'research', 'prefs'];
const TITLES = { trade: 'Trade', trenches: 'Trenches', discover: 'Discover', portfolio: 'Portfolio', activity: 'Activity', trackers: 'Public activity', research: 'Research', prefs: 'Preferences' };
const VENUES = { pumpfun: 'Pump.fun', 'pump-fun': 'Pump.fun', pumpswap: 'PumpSwap', raydium: 'Raydium', 'raydium-clmm': 'Raydium', launchlab: 'LaunchLab', 'raydium-launchlab': 'LaunchLab', meteora: 'Meteora', 'meteora-damm-v2': 'Meteora', meteoradbc: 'Meteora DBC', 'meteora-dbc': 'Meteora DBC', orca: 'Orca', moonshot: 'Moonshot', moonit: 'Moonit' };
const venue = x => { const d = String(x?.dex || '').toLowerCase(); return VENUES[d] || (d ? d[0].toUpperCase() + d.slice(1) : 'Unknown venue'); };

/* ---------- actions ----------
 * Any element with data-a="name" runs act.name when clicked. One listener covers the whole page,
 * so rows can be redrawn freely without losing their buttons. */
const act = {};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return; const f = act[el.dataset.a]; if (!f) return;
  if (el.nodeName === 'A' && !el.dataset.soft) e.preventDefault(); f(el, e);
});
const inputs = {}; // data-i="name" does the same for typing and changes
document.addEventListener('input', e => { const el = e.target.closest('[data-i]'); if (el && inputs[el.dataset.i]) inputs[el.dataset.i](el, e); });
document.addEventListener('submit', e => { const el = e.target.closest('[data-s]'); if (!el) return; e.preventDefault(); act[el.dataset.s]?.(el, e); });

/* ---------- device ---------- */
// <html data-device="phone|tablet|desktop" data-os data-touch>. The styles pick the layout by size, then fit it to the device.
let device = null;
function readDevice() {
  const n = navigator, r = document.documentElement; device = Device.read({ ua: n.userAgent, mobile: n.userAgentData?.mobile ?? null, points: n.maxTouchPoints || 0, coarse: matchMedia('(pointer: coarse)').matches, width: screen.width, height: screen.height });
  r.dataset.device = device.kind; r.dataset.os = device.os; r.toggleAttribute('data-touch', device.touch);
}
readDevice(); addEventListener('resize', debounce(readDevice, 250)); matchMedia('(pointer: coarse)').addEventListener('change', readDevice);

/* ---------- navigation ---------- */
const scrolls = {}, scroller = () => phone.matches ? document.scrollingElement : $('main');
function route() {
  const h = location.hash.slice(1), m = h.match(/^t-([1-9A-HJ-NP-Za-km-z]{32,44})$/); let view = m ? 'trade' : VIEWS.includes(h) ? h : 'trade';
  if (m && m[1] !== now.pool) setCoin(m[1]);

  if (now.view === view) { if (m) { redraw(); if (phone.matches) scrollTo(0, 0); } return; }
  if (now.view) scrolls[now.view] = scroller().scrollTop; now.view = view; if (view !== 'trade') now.list = view; document.body.dataset.view = view; closeMenu();
  for (const v of VIEWS) $('v-' + v).hidden = v !== view;
  $('top-title').textContent = $('page-title').textContent = TITLES[view]; for (const a of document.querySelectorAll('[data-nav]')) a.toggleAttribute('aria-current', a.dataset.nav === view);
  drawTabs(); for (const t of tasks) if (t.view) t.next = 0; redraw(); drawNow(); scroller().scrollTop = view === 'trade' ? 0 : scrolls[view] || 0; Chart.wake(); Feed.sync(); Stream.sync(); beat(); setTitle();
}
addEventListener('hashchange', route);
// Tablets: let the keyboard cover the page. Shrinking it would look like a phone on its side and swap the layout while you type.
if (Math.min(screen.width, screen.height) > 500) { const m = document.querySelector('meta[name=viewport]'); m.content = m.content.replace(/, interactive-widget=[\w-]+/, ''); }
phone.addEventListener('change', () => { drawTabs(); redraw(); Chart.wake(); });
const go = view => { if (location.hash === '#' + view) route(); else location.hash = view; };
function openCoin(x, replace) {
  if (!x?.pool) return; if (x.price || !Q.has(x.pool)) { if (num(x.at)) ingest(x); else if (!Q.has(x.pool)) Q.set(x.pool, { links: [], tf: {}, ...x, at: 0 }); }
  const h = '#t-' + x.pool; if (replace) { history.replaceState(null, '', h); route(); } else if (location.hash === h) route(); else location.hash = h;
}
act.coin = el => { closeSheet(); closePalette(); const x = Q.get(el.dataset.p) || engine.S.positions[el.dataset.p] || engine.S.watch[el.dataset.p] || { pool: el.dataset.p, mint: el.dataset.m }; openCoin(x); };
act.back = () => go(now.list || 'discover');

const TABS = [['trade','Terminal','candles'], ['discover', 'Discover', 'compass'], ['trenches', 'Trenches', 'rocket'], ['portfolio', 'Portfolio', 'pie'], ['more', 'More', 'more']];
function drawTabs() {
  const more = ['activity', 'trackers', 'research', 'prefs'].includes(now.view);
  paint($('tabs'), TABS.map(([v, label, ic]) => { const on = v === 'more' ? more : v === now.view; return v === 'more' ? html`<button data-a="more" class="${on ? 'on' : ''}">${icon('more')}<span>${label}</span></button>` : html`<a href="#${v}" class="${on ? 'on' : ''}" ${on ? raw('aria-current="page"') : ''}>${icon(on ? ic + '-on' : ic)}<span>${label}</span></a>`; }));
}
act.more = () => openSheet('more', () => sheetFrame('More', html`<div class="list-menu">
  ${!phone.matches && window.innerWidth <= 935 ? html`<a href="#trenches" data-a="leave">${icon('rocket')}<b>Trenches</b><small>Follow new launches and migrations</small></a>` : ''}
  <a href="#activity" data-a="leave">${icon('receipt')}<b>Activity</b><small>Orders, trades and alerts</small></a>
  <button data-a="callouts">${icon('mega')}<b>Callouts</b><small>Who is calling which coin, and how it went</small></button>
  <button data-a="guide">${icon('info')}<b>How to read the trading screen</b><small>Lines, marks and numbers in plain words</small></button>
  <a href="#trackers" data-a="leave">${icon('binoculars')}<b>Public activity</b><small>Read-only address lookup</small></a>
  <a href="#research" data-a="leave">${icon('sparkle')}<b>Research</b><small>Hand a coin to Grok or Claude</small></a>
  <a href="#prefs" data-a="leave">${icon('tune')}<b>Preferences</b><small>Privacy, display, orders and backup</small></a>
  <button data-a="alerts">${icon('bell')}<b>Alerts</b><small>${engine.S.alerts.filter(a => !a.hit).length} waiting</small></button></div>`));
act.leave = el => { closeSheet(); location.hash = el.getAttribute('href'); };
function setTitle() { const x = now.view === 'trade' && engine.paper(current()); document.title = x?.price ? ticker(x) + ' ' + (prefs().unit === 'cap' ? money(x.cap) : priceText(x.price)) + ' ' + pct(x.c1) + ' | Solis' : (now.view && now.view !== 'trade' ? TITLES[now.view] + ' | ' : '') + modeText('Solis paper terminal', 'Solis'); }

/* ---------- sound, touch, system notices ---------- */
// A short local sprite, decoded once on a gesture. Samples share one volume control.
let audio, sounds;
function unlockAudio() {
  if (!prefs().sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    sounds ||= audio.decodeAudioData(Uint8Array.from(atob('{{cues}}'), v => v.charCodeAt(0)).buffer).catch(() => null);
  } catch {}
}
const cues = { tap: [0,.19,1.32,.29], buy: [.22,.54,1,.76], win: [.22,.54,1.23,.7],
  loss: [.77,.3,.84,.82], no: [.77,.3,.65,.8], alert: [.22,.54,1.5,.8], star: [0,.19,.95,.54] };
async function soundFX(name) {
  unlockAudio(); const buffer = await sounds;
  if (!buffer || !prefs().sound || audio.state !== 'running') return;
  const [from, duration, speed, level] = cues[name];
  function trigger(at, rate) {
    const src = audio.createBufferSource(), gain = audio.createGain();
    src.buffer = buffer; src.playbackRate.value = rate;
    gain.gain.value = clamp(prefs().volume, 0, 1) * level;
    src.connect(gain).connect(audio.destination);
    src.start(audio.currentTime + at, from, duration);
  }
  trigger(0, speed);
  if (name === 'alert' || name === 'no') trigger(name === 'alert' ? .25 : .12, speed * .97);
}
const chime = Object.fromEntries(Object.keys(cues).map(name => [name, () => soundFX(name)]));
addEventListener('pointerdown', unlockAudio, {passive:true});
addEventListener('keydown', unlockAudio);
document.addEventListener('click', ev => {
  const target = ev.target.closest('[data-a], [data-nav]');
  if (!target || target.disabled) return;
  const a = target.dataset.a;
  if (a === 'watch') chime.star();
  else if (prefs().tapFX && (target.hasAttribute('data-nav') || ['side','type','dock','rail-tab','mode','frame','fill','coin','replay-step','pay','max-size'].includes(a))) chime.tap();
}, true);
const buzz = p => { if (prefs().haptics) try { navigator.vibrate?.(p); } catch { /* not supported */ } };
let worker = null;
function notice(title, body, pool) {
  if (!prefs().notify || !document.hidden || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const o = { body, icon: 'icon-192.png', tag: 'solis-' + (pool || 'note'), data: { hash: pool ? '#t-' + pool : '' } };
  try { if (worker) worker.showNotification(title, o).catch(() => {}); else new Notification(title, o); } catch { /* blocked by the browser */ }
}

/* ---------- messages ---------- */
let slips = []; const slipMax = () => phone.matches ? 1 : 4;
function toast(text, o = {}) {
  const id = Ledger.uid(), s = { id, text, ...o, ends: Date.now() + (o.ms || (o.trade ? (phone.matches ? (o.trade.side === 'buy' ? 2600 : 4200) : 6500) : o.kind === 'wait' ? 25000 : phone.matches ? 3200 : 4800)) }; if (o.replaces) slips = slips.filter(x => x.id !== o.replaces);
  if (o.key || o.trade) slips = slips.filter(x => (!x.key || (o.key && x.key !== o.key)) && !(o.trade && x.trade?.pool === o.trade.pool)); // the newest note of its kind is enough, and a fill clears them
  slips = [...slips, s].slice(-slipMax()); drawToasts(); return id;
}
const dropToast = id => { slips = slips.filter(s => s.id !== id); drawToasts(); };
function drawToasts() {
  const box = $('toasts'); if (box.showPopover && box.popover !== 'manual') box.popover = 'manual';
  if (slips.length && box.showPopover) { try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* falls back to z-index */ } }
  paint(box, slips.map(s => s.trade ? receipt(s) : html`<div class="toast ${s.kind || ''}" data-k="${s.id}">${s.kind === 'wait' ? raw('<span class="spin"></span>') : icon(s.icon || (s.kind === 'bad' ? 'warn' : s.kind === 'warn' ? 'info' : 'check'))}<div><b>${s.text}</b>${s.detail ? html`<small>${s.detail}</small>` : ''}</div>${s.go ? html`<button class="link" data-a="coin" data-p="${s.go}">View</button>` : s.do ? html`<button class="link" data-a="${s.do[0]}">${s.do[1]}</button>` : ''}<button class="ghost" data-a="drop" data-id="${s.id}" aria-label="Dismiss">${icon('x')}</button></div>`));
}
act.drop = el => dropToast(el.dataset.id);
// A message has done its job once one of its buttons was pressed.
$('toasts').addEventListener('click', e => { const id = e.target.closest?.('[data-a]')?.closest('.toast')?.dataset.k; if (id) setTimeout(() => dropToast(id), 0); });
setInterval(() => { const t = Date.now(), keep = slips.filter(s => s.ends > t || ($('toasts').matches(':hover') && s.ends > t - 8000)); if (keep.length !== slips.length) { slips = keep; drawToasts(); } }, 400);
// Every fill prints a paper receipt.
function receipt(s) {
  const t = s.trade, sell = t.side === 'sell', x = Q.get(t.pool) || {}, roi = sell && t.basis > 0 ? t.pnl / t.basis * 100 : null, gone = t.reason === 'Written off';
  return html`<div class="toast paper" data-k="${s.id}">${coinPic({ mint: t.mint, symbol: t.symbol, icon: x.icon }, 34)}<div><b>${gone ? 'Wrote off ' : sell ? (s.closed ? 'Sold all ' : 'Sold ') : 'Bought '}${ticker(t)}</b>${gone ? html`<small>No liquidity was left to sell into</small>` : html`<small>${phone.matches ? money(t.quantity * t.fill) : usd(t.quantity * t.fill)} at ${num(t.cap) ? money(t.cap) + ' MC' : raw(priceText(t.fill))}${s.why ? ', ' + s.why.toLowerCase() : ''}</small><small>Fees ${usd(t.fee + (t.network || 0))}, ${Math.abs(t.moved || 0) >= 1 ? 'moved the price ' + pct(t.moved) : 'price impact ' + t.impact.toFixed(t.impact < 1 ? 2 : 1) + '%'}${s.took && Math.abs(t.moved || 0) < 1 ? ', filled in ' + (s.took / 1000).toFixed(2) + 's' : ''}</small>`}</div>
    ${sell ? html`<div class="slip-pnl ${tone(t.pnl)}"><b>${gain(t.pnl)}</b><small>${pct(roi)}</small></div>` : ''}<div class="slip-go">${sell && s.closed ? html`<button data-a="rerun" data-m="${t.mint}" aria-label="Replay this trade">${phone.matches ? icon('play') : 'Replay'}</button>` : now.pool !== t.pool || now.view !== 'trade' ? html`<button data-a="coin" data-p="${t.pool}">View</button>` : ''}<button data-a="drop" data-id="${s.id}" aria-label="Dismiss">${icon('x')}</button></div></div>`;
}
const oops = (e, fix) => { toast(cashError(e.message || String(e)), { kind: 'bad', ...(fix ? { do: fix, ms: 6000 } : {}) }); chime.no(); buzz([20, 40, 20]); };

function addLog(kind, text, x = {}, more = {}) { engine.S.log.unshift({ t: Date.now(), kind, text, pool: x.pool, mint: x.mint, symbol: x.symbol, ...more }); engine.S.log.length = Math.min(engine.S.log.length, 120); }
const unread = () => engine.S.log.filter(l => l.t > (engine.S.seen || 0) && l.kind !== 'fill').length;
function onEngine(type, e) {
  if (type === 'fill') { const t = e.trade; addLog('fill', t.reason === 'Written off' ? 'Wrote off ' + t.symbol : (t.side === 'buy' ? 'Bought ' : 'Sold ') + usd(t.quantity * t.fill) + ' of ' + t.symbol, t, { pnl: t.pnl, why: t.reason }); if (t.side === 'buy') chime.buy(); else t.pnl > 0 ? chime.win() : chime.loss(); buzz(t.side === 'buy' ? 12 : [12, 30, 12]); fillShown(t); Crowd.hear(t, e.held); }
  if (type === 'order' || type === 'exit') { const why = type === 'exit' ? e.why : e.fill.trade.reason, t = e.fill.trade; addLog(type, why + ': ' + (t.side === 'buy' ? 'bought ' : 'sold ') + usd(t.quantity * t.fill) + ' of ' + t.symbol, t, { pnl: t.pnl }); toast('', { trade: t, why, closed: e.fill.closed }); notice(why + ' filled: ' + ticker(t), (t.side === 'buy' ? 'Bought ' : 'Sold ') + usd(t.quantity * t.fill) + (num(t.pnl) ? ', ' + gain(t.pnl) : ''), t.pool); }
  if (type === 'alert') { const a = e.alert, say = a.symbol + (a.when === 'lte' ? ' fell to ' : ' reached ') + (a.metric === 'cap' ? money(a.value) + ' market cap' : priceText(a.value)); addLog('alert', say, a); const message = logText({ ...a, text: say }); toast(message, { icon: 'bell-on', go: a.pool, ms: 12000 }); chime.alert(); buzz([30, 60, 30]); notice('Price alert', message, a.pool); }
  if (type === 'expired') { addLog('expired', 'Order expired: ' + e.order.symbol, e.order); toast('Order expired: ' + ticker(e.order), { kind: 'warn' }); }
}
// Mark a change to the observed market price separately from the simulated fill. A busy coin changes price several times a second, so there
// is a pause between two flashes. Without it the number would strobe, and a phone would restyle the page on every frame.
let pulsed = 0;
function quotePulse(up) {
  const t = performance.now(); if (t - pulsed < 1700 || document.hidden || prefs().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = $('tk-head').querySelector('.tk-big,.reading');
  if (!el?.animate) return; pulsed = t;
  el.animate([{ color: css(up ? '--up' : '--down') }, { color: css('--ink') }], { duration: 620, easing: 'ease-in' });
}
// Your own fill moves the chart at once, and the big number flashes with it.
const fillShown = t => { Chart.touch(t); if (now.pool !== t.pool || Math.abs(t.moved || 0) < .5) return; const el = $('tk-head'); el.classList.remove('jolt', 'buy', 'sell'); void el.offsetWidth; el.classList.add('jolt', t.side); };

/* ---------- sheets and questions ---------- */
let sheet = null;
// Settings opened from the phone's order ticket lie on top of it: putting them away brings the ticket back.
const OVER_TICKET = ['presets', 'exits', 'scenarios'];
function openSheet(name, view, o = {}) {
  sheet = { under: sheet?.name === 'ticket' && OVER_TICKET.includes(name) ? sheet : null, ...o, name, view }; const d = $('sheet'); d.className = 'sheet ' + (o.look || ''); d.style.transform = ''; paint($('sheet-in'), view());
  if (!d.open) d.showModal(); if (o.focus) $('sheet-in').querySelector(o.focus)?.focus(); else if (!phone.matches) $('sheet-in').querySelector('input:not([type=checkbox]),textarea')?.focus(); drawToasts();
}
const drawSheet = () => { if (sheet) paint($('sheet-in'), sheet.view()); };
function closeSheet() { const d = $('sheet'), under = sheet?.under; if (under) { sheet.closed?.(); return openSheet(under.name, under.view, under); } if (d.open) d.close(); }
$('sheet').addEventListener('cancel', e => { if (sheet?.under) { e.preventDefault(); closeSheet(); } });
$('sheet').addEventListener('close', () => { const was = sheet; sheet = null; was?.closed?.(); redraw(); });
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
act.close = closeSheet;
region('sheet', null, drawSheet);
const sheetFrame = (title, body, foot = '') => html`<div class="sheet-grab" aria-hidden="true"></div><header class="sheet-head"><h2>${title}</h2><button class="ghost" data-a="close" aria-label="Close">${icon('x')}</button></header><div class="sheet-body">${body}</div>${foot ? html`<footer class="sheet-foot">${foot}</footer>` : ''}`;
{ // drag a sheet down to put it away
  let from = null, by = 0; const d = $('sheet');
  d.addEventListener('pointerdown', e => { if (!phone.matches || !e.target.closest('.sheet-grab,.sheet-head') || e.target.closest('button')) return; from = e.clientY; by = 0; d.setPointerCapture(e.pointerId); d.style.transition = 'none'; });
  d.addEventListener('pointermove', e => { if (from === null) return; by = Math.max(0, e.clientY - from); d.style.transform = `translateY(${by}px)`; });
  const end = () => { if (from === null) return; from = null; d.style.transition = ''; if (by > 90) closeSheet(); else d.style.transform = ''; };
  d.addEventListener('pointerup', end); d.addEventListener('pointercancel', end);
}
function ask({ title, body, yes = 'Continue', no = 'Cancel', danger }) {
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'ask'; paint(d, html`<h2>${title}</h2><p>${body}</p><div class="ask-row"><button class="btn" value="no">${no}</button><button class="btn ${danger ? 'sell' : 'main'}" value="yes">${yes}</button></div>`);
    d.addEventListener('click', e => { const b = e.target.closest('button'); if (b) d.close(b.value); else if (e.target === d) d.close('no'); }); d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'yes'); });
    document.body.append(d); d.showModal(); d.querySelector('[value=yes]').focus();
  });
}

/* ---------- small menus ---------- */
// items: a list, or a function that draws a panel. A panel stays open while you use what is in it.
const drawMenu = () => { const m = $('menu'); if (!m.hidden && m._view) paint(m, m._view()); };
function openMenu(items, at) {
  const m = $('menu'), panel = typeof items === 'function'; m._html = null; m._view = panel ? items : null; m.classList.toggle('panel', panel); paint(m, panel ? items() : items.map(i => i === '-' ? raw('<hr>') : i.head ? html`<p>${i.head}</p>` : i.href ? html`<a role="menuitem" href="${i.href}" target="_blank" rel="noopener noreferrer">${icon(i.icon || 'out')}${i.text}</a>` : html`<button role="menuitem" class="${i.tone || ''}" data-n="${items.indexOf(i)}">${icon(i.icon || 'next')}${i.text}</button>`));
  m.hidden = false; m._items = items; m._done = at.done; const r = m.getBoundingClientRect(), anchored = Number.isFinite(at.bottom);
  const x = panel ? at.left : anchored ? at.right - r.width : at.x;
  const y = anchored ? (at.bottom + r.height + 14 <= innerHeight ? at.bottom + 6 : at.top - r.height - 6) : at.y;
  const pad = getComputedStyle(document.body), left = 8 + (parseFloat(pad.paddingLeft) || 0), right = 8 + (parseFloat(pad.paddingRight) || 0); // clear of the notch when a phone is on its side
  m.style.left = clamp(x, left, Math.max(left, innerWidth - r.width - right)) + 'px'; m.style.top = clamp(y, 8, innerHeight - r.height - 8) + 'px'; m.querySelector('button,a')?.focus({ preventScroll: true });
}
const closeMenu = () => { const m = $('menu'); m.hidden = true; m._done?.(); m._done = null; };
$('menu').addEventListener('click', e => { if ($('menu')._view) return; const b = e.target.closest('button'); closeMenu(); if (b) $('menu')._items[b.dataset.n]?.run?.(); });
addEventListener('pointerdown', e => { if (!$('menu').hidden && !e.target.closest('#menu')) closeMenu(); }, true);
$('menu').addEventListener('keydown', e => { if (!/Arrow(Up|Down)/.test(e.key)) return; e.preventDefault(); const l = [...$('menu').querySelectorAll('button,a')], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus(); });

/* ---------- clipboard and files ---------- */
async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); buzz(8); }
  catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('dialog[open]') || document.body).append(t); t.select(); const ok = document.execCommand?.('copy'); t.remove(); toast(ok ? what : 'Copy was blocked. Select the text and copy it by hand.', { kind: ok ? '' : 'bad' }); }
}
act.copy = el => copy(el.dataset.v, el.dataset.w || 'Address copied');
function saveFile(content, name, type) { const u = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type })), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); }

/* ---------- look ---------- */
function applyLook() {
  const p = prefs(), r = document.documentElement; r.dataset.look = p.theme; r.dataset.colors = p.colors; r.classList.toggle('quiet-motion', !!p.reducedMotion); r.classList.toggle('compact', p.compact); r.classList.toggle('no-rail', !p.rail); r.style.setProperty('--dock', clamp(p.dock, 120, 620) + 'px');
  $('dock-grip').setAttribute('aria-valuenow', Math.round(p.dock)); document.querySelector('meta[name=theme-color]').content = getComputedStyle(r).getPropertyValue('--bg').trim(); Chart.look?.();
}
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
