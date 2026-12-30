/* Small helpers: safe templates, page patching, number formats. */

const $ = id => document.getElementById(id);
const num = x => typeof x === 'number' && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const enc = encodeURIComponent;
// Also true for a phone on its side, which is wide but very short. Keep in step with 5-phone.css.
const phone = matchMedia('(max-width: 820px), (max-width: 1020px) and (max-height: 500px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- templates ----------
 * html`...` escapes every value it is given. Coin names are written by strangers, so nothing
 * reaches the page unescaped unless it was itself built by html`...` or raw(). */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const raw = s => new Safe(String(s));
const show = v => v === null || v === undefined || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(show).join('') : esc(v);
const html = (s, ...v) => new Safe(s.reduce((a, part, i) => a + show(v[i - 1]) + part));
const icon = (name, cls = '') => raw(`<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`);

/* Updates only what changed, so scroll, focus, hover and typing survive a refresh.
 * data-k gives a row its identity; data-keep marks a box that other code looks after. */
function paint(el, markup) {
  if (!el) return; const next = show(markup); if (el._html === next) return;
  el._html = next; const t = document.createElement('template'); t.innerHTML = next; patch(el, t.content);
}
const keyOf = n => n.nodeType === 1 ? n.getAttribute('data-k') : null;
function patch(from, to) {
  const keyed = new Map(); for (const c of from.children) { const k = keyOf(c); if (k) keyed.set(k, c); }
  let cur = from.firstChild;
  for (const n of [...to.childNodes]) {
    const k = keyOf(n), hit = k ? keyed.get(k) : null;
    if (hit) { if (hit === cur) cur = cur.nextSibling; else from.insertBefore(hit, cur); keyed.delete(k); syncNode(hit, n); }
    else if (!k && cur && !keyOf(cur) && cur.nodeType === n.nodeType && cur.nodeName === n.nodeName) { const after = cur.nextSibling; syncNode(cur, n); cur = after; }
    else from.insertBefore(n, cur);
  }
  while (cur) { const after = cur.nextSibling; cur.remove(); cur = after; }
}
function syncNode(a, b) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  if (a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === 'open' && /DETAILS|DIALOG/.test(a.nodeName)) && !(name === 'style' && a.hasAttribute('data-own-style'))) a.removeAttribute(name);
  if (a.hasAttribute('data-keep')) return;
  const busy = document.activeElement === a;
  if (a.nodeName === 'INPUT') { if (/checkbox|radio/.test(a.type)) a.checked = b.hasAttribute('checked'); else if (!busy && a.type !== 'file' && a.value !== (b.getAttribute('value') || '')) a.value = b.getAttribute('value') || ''; return; }
  if (a.nodeName === 'TEXTAREA') { if (!busy && a.value !== b.value) a.value = b.value; return; }
  patch(a, b);
  if (a.nodeName === 'SELECT' && !busy) { const on = [...b.options].findIndex(o => o.hasAttribute('selected')); if (on >= 0 && a.selectedIndex !== on) a.selectedIndex = on; }
}

/* ---------- numbers ---------- */
const MINUS = '−', DASH = '–';
const sign = x => x < 0 ? MINUS : '+';
const tone = x => !num(x) || Math.abs(x) < 1e-9 ? '' : x > 0 ? 'up' : 'down';
const ptone = x => tone(num(x) && Math.abs(x) < 0.05 ? 0 : x); // for percentages, which are shown to one decimal
const fix = (x, d) => Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

const usd = x => !num(x) ? DASH : (x < 0 ? MINUS : '') + '$' + (Math.abs(x) >= 1e7 ? short(Math.abs(x)) : fix(x, Math.abs(x) >= 1e5 ? 0 : 2));
const gain = x => !num(x) ? DASH : (Math.abs(x) < 0.005 ? '' : sign(x)) + '$' + (Math.abs(x) >= 1e7 ? short(Math.abs(x)) : fix(x, Math.abs(x) >= 1e5 ? 0 : 2));
function short(x) {
  if (!num(x)) return DASH; const a = Math.abs(x), s = x < 0 ? MINUS : '';
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= size * 0.9995) { const v = a / size; return s + (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + unit; }
  return s + (a >= 100 ? a.toFixed(0) : a >= 1 ? a.toFixed(a >= 10 ? 1 : 2) : a === 0 ? '0' : a.toPrecision(2));
}
const money = x => !num(x) ? DASH : x < 0 ? MINUS + '$' + short(-x) : '$' + short(x);
// Axis labels carry one more digit than a headline, or neighbouring ticks would read the same.
const capText = x => { for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (x >= size * 0.99995) { const v = x / size; return '$' + v.toFixed(v >= 100 ? 1 : v >= 10 ? 2 : 3) + unit; } return '$' + x.toFixed(x >= 100 ? 0 : 2); };
const count = x => !num(x) ? DASH : x >= 1e4 ? short(x) : Math.round(x).toLocaleString('en-US');
function pct(x, d = 1) {
  if (!num(x)) return DASH; const a = Math.abs(x); if (a >= 1e6) return sign(x) + '999K%';
  return (a < 0.05 ? '' : sign(x)) + (a >= 1e4 ? short(a) : a >= 1000 ? Math.round(a).toLocaleString('en-US') : a >= 100 ? a.toFixed(0) : a.toFixed(d)) + '%';
}
// Tiny prices read as $0.0₅1234: the small digit counts the zeros.
function priceParts(x) {
  if (!num(x) || x <= 0) return null; if (x >= 1000) return [x.toLocaleString('en-US', { maximumFractionDigits: 2 })]; if (x >= 1) return [x.toFixed(x >= 100 ? 2 : 4)];
  const zeros = Math.max(0, -Math.floor(Math.log10(x)) - 1), digits = Math.round(x * 10 ** (zeros + 4)); if (zeros < 4) return [x.toFixed(zeros + 4)];
  return ['0.0', String(digits >= 1e4 ? zeros - 1 : zeros), String(digits >= 1e4 ? digits / 10 : digits).replace(/0+$/, '') || '0'];
}
const price = x => { const p = priceParts(x); return !p ? raw(DASH) : p.length === 1 ? raw('$' + p[0]) : raw(`$${p[0]}<sub>${p[1]}</sub>${p[2]}`); };
const SUB = '₀₁₂₃₄₅₆₇₈₉', priceText = x => { const p = priceParts(x); return !p ? DASH : p.length === 1 ? '$' + p[0] : '$' + p[0] + [...p[1]].map(d => SUB[d]).join('') + p[2]; };

function ago(t, now = Date.now()) {
  if (!num(t)) return '?'; const s = Math.max(0, Math.floor((now - t) / 1000));
  return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : s < 86400 * 60 ? Math.floor(s / 86400) + 'd' : s < 86400 * 730 ? Math.floor(s / 2592000) + 'mo' : Math.floor(s / 31536000) + 'y';
}
const spanText = ms => { const s = Math.round(ms / 1000); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + (s % 60) + 's' : s < 86400 ? Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm' : Math.floor(s / 86400) + 'd ' + Math.floor(s % 86400 / 3600) + 'h'; };
const clockText = t => num(t) ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : DASH;
const dateText = t => new Date(t).toDateString() === new Date().toDateString() ? new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const cut = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '';

/* ---------- coin pictures ---------- */
const seedOf = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const DISH = [['#3b2a6b', '#a78bff', '#ffd6f2'], ['#124437', '#3ddc97', '#e9ffb0'], ['#5a2130', '#ff7d8f', '#ffd9a8'], ['#5a3a10', '#ffb650', '#fff0c9'], ['#173a5e', '#6cb2ff', '#c9f6ff'], ['#4a1f52', '#e58bff', '#ffc9b8'], ['#1d4a4d', '#5fe0d8', '#fff3b8'], ['#4d2b1c', '#ff9a6b', '#ffe3d0'], ['#2f3b16', '#b8e04f', '#fdffd6'], ['#2b2f63', '#8c9bff', '#ffcfe4']];
const dishes = new Map();
// A coin without a logo gets its own culture dish, grown from its address.
function dish(id) {
  if (dishes.has(id)) return dishes.get(id);
  let h = seedOf(id); const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const [bg, a, b] = DISH[Math.floor(r() * DISH.length)]; let s = `<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="${bg}" d="M0 0h40v40H0z"/>`;
  const spots = 3 + Math.floor(r() * 3), turn = r() * 6.28;
  for (let i = 0; i < spots; i++) { const t = turn + i / spots * 6.28 + r() * .7, d = 5 + r() * 9, size = 3.5 + r() * 6.5; s += `<circle cx="${(20 + Math.cos(t) * d).toFixed(1)}" cy="${(20 + Math.sin(t) * d).toFixed(1)}" r="${size.toFixed(1)}" fill="${i % 3 === 1 ? b : a}"${i % 2 ? ' opacity=".85"' : ''}/>`; }
  s += '</svg>'; if (dishes.size > 800) dishes.clear(); dishes.set(id, s); return s;
}
const badPics = new Set();
const mascots = ['SNORF','PLONK','MOTH','TATER','HONKR','LINT','WOBL','SPORE','GRAVY','KAZOO','SOCK','MULCH','PUDDL','NAPKN','ZORP','BLIMP'];
function coinArt(x) {
  const id = x.mint || x.pool || '?';
  const idx = DEMO ? mascots.indexOf(x.symbol) : -1;
  const i = idx < 0 ? seedOf(id) % 16 : idx;
  return html`<span aria-hidden="true" class="portrait" style="background-position:${(i % 4) * 100/3}% ${Math.floor(i / 4) * 100/3}%"></span>`;
}
const coinPic = (x, size = 28, ring) => html`<span class="pic" style="--s:${size}px">${coinArt(x)}${!DEMO && x.icon && !badPics.has(x.icon) ? html`<img src="${x.icon}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}${num(ring) ? raw(`<svg class="ring" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18.600"/><circle cx="20" cy="20" r="18.600" pathLength="100" stroke-dasharray="${(ring * 100).toFixed(1)} 100"/></svg>`) : ''}</span>`;
document.addEventListener('error', e => { if (e.target.nodeName === 'IMG' && e.target.closest('.pic')) { badPics.add(e.target.getAttribute('src')); e.target.remove(); } }, true);

const wait = ms => new Promise(r => setTimeout(r, ms));
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
