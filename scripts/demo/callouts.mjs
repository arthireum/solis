/*
 * The people who call coins out in the simulated market. All of them are made up.
 *
 * A caller looks at a few coins, picks the one they like best and posts it. The more coins one looks at, the better their eye, and the
 * earlier in a run they post, the better they are. So some callers are worth following, some are loud and late, and most have both good and bad days. Like prices,
 * calls are a pure function of time: they are in the past before you open the page, they are the same in every tab, and none of them
 * moves a price. They are early or late to something that was going to happen anyway.
 */
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const mix = (a, b = 0) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// [name, what they are like, minutes between calls, coins they compare, how often their eye fools them, how far into the run they post (from, to), share of new launches, followers, how they talk]
export const CALLERS = [
  ['Quiet Quinn', 'Posts little. Usually early.', 74, 4, 0.35, [.06, .3], .35, 18400, 'calm'],
  ['Night Shift Nico', 'Watches the launches while you sleep.', 38, 3, 0.4, [.08, .4], .85, 26100, 'calm'],
  ['The Wick Doctor', 'Buys panic, sells comfort.', 52, 4, 0.5, [.1, .45], .1, 12700, 'chart'],
  ['Granny Moonbag', 'Seen every cycle. Holds too long.', 61, 3, 0.55, [.1, .5], .3, 9800, 'calm'],
  ['Coffee & Candles', 'Morning chart notes.', 47, 3, 0.6, [.15, .6], .15, 15300, 'chart'],
  ['Trench Janitor', 'Cleans up after launches.', 24, 3, 0.7, [.1, .55], 1, 7200, 'loud'],
  ['Two Percent Tina', 'Takes small wins, all day.', 29, 3, 0.8, [.2, .7], .2, 5400, 'chart'],
  ['Sir Dumps a Lot', 'Knows when to leave.', 56, 2, 0.7, [.15, .7], .4, 11900, 'calm'],
  ['Laser Eye Larry', 'Everything is going to a billion.', 17, 2, 1.2, [.3, 1], .5, 48200, 'loud'],
  ['Copium Clinic', 'Support group for bag holders.', 33, 2, 1.5, [.4, 1.1], .35, 6100, 'late'],
  ['Moon Mechanics', 'A group chat with too many rockets.', 14, 2, 1.4, [.35, 1.1], .6, 31700, 'loud'],
  ['Captain Slippage', 'Fast fingers, bad fills.', 26, 2, 1, [.3, 1], .75, 4300, 'loud'],
  ['Chart Goblin', 'Draws triangles on everything.', 31, 1, 2, [.25, .95], .1, 8600, 'chart'],
  ['Exit Liquidity Ed', 'Always the last one in.', 22, 1, 3, [.8, 1.6], .25, 3900, 'late'],
  ['Auntie Alpha', 'Heard it from a friend.', 27, 1, 2, [.4, 1.3], .55, 14500, 'late'],
  ['Free Money Fred', 'Calls ten coins a day, remembers one.', 12, 1, 3, [.2, 1.4], .7, 22800, 'loud']
];
const LINES = {
  calm: ['Small size here. Letting it breathe.', 'Volume just woke up.', 'Holders look clean. I am in.', 'Quiet chart, good hands.', 'Early. Could be nothing.', 'Took a starter. Adding on a dip.', 'This one has legs.', 'Risking one percent on it.'],
  chart: ['Higher low, volume up.', 'Broke out of the range.', 'Reclaimed the average. Long.', 'Clean retest. Stop just below.', 'Sellers are out of coins.', 'Volume leads price. Watch this.', 'Wick got bought in seconds.', 'Double bottom on the 1m.'],
  loud: ['SEND IT', 'This is the one. Trust me.', 'Next 100x, screenshot this!', 'Do not fade this again.', 'Everybody is asleep on it!', 'We are so early!!', 'Chart is about to go vertical.', 'Buy first, ask later.'],
  late: ['Looks unstoppable now.', 'Finally got in!', 'It only goes up.', 'My friend made 3x already.', 'Better late than never.', 'How is nobody talking about this?', 'Aping the breakout.', 'Bought the top? No such thing.']
};

export function createCallouts(mock, { now = () => Date.now() } = {}) {
  // What each caller saw in one stretch of time, and whether they posted it.
  const seen = new Map();
  function callOf(i, slot) {
    const id = i + '.' + slot, had = seen.get(id); if (had !== undefined) return had;
    const [, , every, looks, fooled, [from, to], fresh, , voice] = CALLERS[i], h = k => mix(88001 + i * 613 + k, slot), len = every * MIN, start = slot * len; let best = null;
    if (h(0) < .86) {
      if (h(2) < Math.min(.55, .2 + .14 * fooled)) { // nothing was going on, they only thought so
        const c = h(1) < fresh ? mock.launchAt(start + h(20) * len) : mock.pumps(start, start + len)[0]?.c; if (c) best = { c, at: Math.max(start + h(3) * len, c.created + 40000 + 6 * MIN * h(4)) };
      } else if (h(1) < fresh) { // a launch, a little after it opened
        for (let j = 0; j < looks; j++) { const c = mock.launchAt(start + h(20 + j) * len), like = c.fate / 3 + fooled * h(60 + j); if (!best || like > best.like) best = { c, like, at: c.created + 25000 + 330000 * (from + (to - from) * h(3)) * (.6 + .8 * h(4)) }; }
      } else { // a coin that is starting to run
        const runs = mock.pumps(start, start + len); for (let j = 0; j < looks && runs.length; j++) { const r = runs[Math.floor(h(40 + j) * runs.length)], like = Math.min(1, r.a) + fooled * h(60 + j); if (!best || like > best.like) best = { c: r.c, like, at: r.at + r.up * (from + (to - from) * h(3)) }; }
      }
    }
    const call = best && best.at > best.c.created + 5000 ? { id, by: i, at: Math.round(best.at), c: best.c, text: LINES[voice][Math.floor(h(5) * LINES[voice].length)] } : null;
    seen.set(id, call); if (seen.size > 9000) seen.delete(seen.keys().next().value); return call;
  }
  // Every call between two moments, newest first.
  function between(from, to, by = null) {
    const out = []; for (let i = 0; i < CALLERS.length; i++) { if (by !== null && by !== i) continue; const len = CALLERS[i][2] * MIN; for (let s = Math.floor((from - 6 * MIN) / len); s * len <= to; s++) { const x = callOf(i, s); if (x && x.at > from && x.at <= to) out.push(x); } }
    return out.sort((a, b) => b.at - a.at);
  }
  // The best price since a call. Looked at in steps, and only the new part each time.
  function best(call, until = now()) {
    if (!call.price) { call.price = mock.priceAt(call.c, call.at); call.top = call.price; call.topAt = call.at; call.seen = call.at; }
    if (until > call.seen + 900) { const { top, at } = mock.highest(call.c, call.seen, until); if (top > call.top) { call.top = top; call.topAt = at; } call.seen = until; } return call.top;
  }
  const say = call => { const t = now(), p = mock.priceAt(call.c, t), top = Math.max(best(call, t), p), c = call.c; return { id: call.id, by: call.by, at: call.at, text: call.text, pool: c.pool, mint: c.mint, symbol: c.symbol, name: c.name, price: call.price, cap: call.price * 1e9, now: p, x: p / call.price, peak: top / call.price, peakAt: call.topAt }; };

  // How each caller has done over the past day. A call counts once it is ten minutes old, by the best price in its first hour.
  const hour = new Map();
  function record(call) { const had = hour.get(call.id); if (had) return had; const t = now(), p = mock.priceAt(call.c, call.at), end = Math.min(t, call.at + HOUR), x = Math.max(1, mock.highest(call.c, call.at, end).top / p); if (t >= call.at + HOUR) hour.set(call.id, x); if (hour.size > 6000) hour.delete(hour.keys().next().value); return x; }
  function standing(i) {
    const t = now(), list = between(t - DAY, t - 10 * MIN, i).map(x => ({ x: record(x), call: x })).sort((a, b) => b.x - a.x), n = list.length;
    return { by: i, calls: n, wins: n ? list.filter(l => l.x >= 2).length / n : 0, usual: n ? list[Math.floor(n / 2)].x : 1, best: n ? { x: list[0].x, symbol: list[0].call.c.symbol, pool: list[0].call.c.pool, mint: list[0].call.c.mint } : null };
  }
  let table = { at: 0, rows: null }, part = null;
  // Working out a whole day takes a moment, so it is done a few callers at a time. rows is null until the first pass is complete.
  function top() {
    const t = now(); if (!part && t - table.at > 60000) part = { i: 0, rows: [] };
    if (part) { for (const stop = part.i + 4; part.i < CALLERS.length && part.i < stop; part.i++) part.rows.push(standing(part.i)); if (part.i >= CALLERS.length) { table = { at: t, rows: part.rows.sort((a, b) => b.wins * Math.log(b.usual + 1) - a.wins * Math.log(a.usual + 1)) }; part = null; } }
    return table.rows;
  }
  return {
    people: CALLERS.map(([name, about, , , , , , fans], i) => ({ id: i, name, about, fans })),
    latest: (limit = 40, by = null) => { const t = now(), want = by === null ? 3 * HOUR : DAY; return between(t - want, t, by).slice(0, limit).map(say); },
    on: (pool, since = 0) => { const t = now(); return between(Math.max(since, t - DAY), t).filter(x => x.c.pool === pool).map(say); },
    since: (from, by) => { const t = now(); return between(Math.max(from, t - 10 * MIN), t).filter(x => !by || by.has(x.by)).map(say); },
    top
  };
}
