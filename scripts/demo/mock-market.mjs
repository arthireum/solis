/*
 * A simulated market that answers in the same shapes as the real providers.
 * Used only in the optional practice mode, offline preview and tests.
 *
 * Every price is a pure function of (coin, time), so quotes, candles and trades always agree with each other.
 * Prices only move because somebody traded: each trade shifts the pool along x*y=k, and its size is worked back
 * from that shift. A busy coin therefore never sits still, a large buy spikes it, and a large sale drops it.
 */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const K = 30 * 1073000000, TOK0 = 1073000000, SALE = 793100000;
const WSOL = 'So11111111111111111111111111111111111111112', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MIN = 60000, HOUR = 3600000, DAY = 86400000;

const hash = (a, b = 0) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (seed, x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(seed, i) * (1 - u) + hash(seed, i + 1) * u) * 2 - 1; };
const address = (seed, suffix = '') => { let s = ''; for (let i = 0; i < 44 - suffix.length; i++) s += B58[Math.floor(hash(seed, i + 91) * 58)]; return (s[0] === '1' ? '7' + s.slice(1) : s) + suffix; };
const pick = (list, r) => list[Math.floor(r * list.length)];

// [ticker, name, market cap now-ish, age in days, volatility, venue, liquidity share, traits]
const ESTABLISHED = [
  ['HOODIE', 'cat in a hoodie', 41.2e6, 212, .9, 'pumpswap', .05, {}], ['ZUKI', 'Zuki the Shiba', 18.6e6, 96, 1.1, 'raydium', .07, {}], ['SMUG', 'smug frog', 9.4e6, 61, 1.3, 'pumpswap', .07, {}],
  ['PEBBLE', 'Pebble the Penguin', 6.1e6, 40, 1.2, 'meteora', .08, {}], ['HONK', 'let him honk', 3.8e6, 22, 1.5, 'pumpswap', .08, { top10: 27 }], ['VOID', 'void cat', 2.9e6, 17, 1.4, 'pumpswap', .09, {}],
  ['YUZU', 'Yuzu the Capybara', 2.2e6, 12, 1.7, 'raydium', .1, {}], ['1UP', 'One More Life', 1.7e6, 9, 1.8, 'pumpswap', .1, { dev: 7.4 }], ['BOO', 'ghosted', 1.3e6, 7, 1.6, 'orca', .11, {}],
  ['YAP', 'professional yapper', 980e3, 6, 2, 'pumpswap', .11, {}], ['AAPLZ', 'apples with shades', 760e3, 5, 2.1, 'pumpswap', .12, { top10: 31 }], ['LOOT', 'Loot Bandit', 610e3, 4, 2, 'meteora', .12, {}],
  ['BEANIE', 'duck in a beanie', 480e3, 3.2, 2.3, 'pumpswap', .13, {}], ['WDYM', 'what do you mean', 390e3, 2.6, 2.2, 'pumpswap', .14, {}], ['UFO', 'take me to your dev', 320e3, 2.1, 2.6, 'raydium', .12, { mint: true, top10: 48, lp: 12 }],
  ['CHUNK', 'Chunk the Hamster', 260e3, 1.7, 2.4, 'pumpswap', .15, {}], ['WICK', 'wicked candle', 210e3, 1.3, 2.7, 'pumpswap', .16, {}], ['SUNNY', 'sunny side up', 172e3, .95, 2.8, 'pumpswap', .17, { dev: 12.2 }],
  ['RAHH', 'freedom screech', 141e3, .7, 3, 'pumpswap', .18, {}], ['GLOOP', 'Gloop the Blob', 118e3, .5, 3.1, 'pumpswap', .19, {}], ['OLLIE', 'Ollie the Otter', 97e3, .33, 3.2, 'pumpswap', .2, {}],
  ['QUASO', 'le croissant', 84e3, .2, 3.3, 'pumpswap', .22, { freeze: true, top10: 39 }], ['DUG', 'King Dug', 72e3, .12, 3.4, 'pumpswap', .23, {}], ['KEYS', 'Cat on Keys', 63e3, .07, 3.4, 'pumpswap', .24, {}], ['NAMI', 'The Great Wave', 58e3, .035, 3.5, 'pumpswap', .25, {}]
];

const BIOS = [
  "Found in a laundromat. Kept the hoodie.",
  "Bucket hat on. Notifications off.",
  "He knows what you did at the bottom.",
  "Small bird. Big iceberg.",
  "No roadmap. Just aggressive honking.",
  "Two headlights in the dark.",
  "One orange, zero worries.",
  "You get one more run.",
  "Last seen online at the top.",
  "Has been talking since genesis.",
  "An apple a day keeps the jeeters away.",
  "Your bags look heavy. Let me help.",
  "Dressed for winter, built for the bathtub.",
  "My face when I check the chart.",
  "Still looking for signs of intelligent life.",
  "Both cheeks are full. Still buying snacks.",
  "Every candle has a dark side.",
  "Breakfast for the night shift.",
  "You can hear this picture.",
  "A little guy with no bones and no plans.",
  "Floating through it.",
  "Fresh from the bakery at 4 a.m.",
  "The crown fits. The throne needs work.",
  "Live from the living room.",
  "Somewhere off the coast of Kanagawa."
];

// Each artist tile has several handles. Rotate a full deck without repeating
// a ticker in the 120 launches in view. The same slot always gets the same mint.
const LAUNCH_ART = [
  "FLYBY|Pilot Pup|ACE|Ace the Aviator|BARKAIR|Bark Airlines|TAKEOFF|cleared for takeoff",
  "CAW|Raven Protocol|NEVER|Nevermore|CORVUS|Corvus|BIRD0|blackbird",
  "GUAC|extra guac|AVO|avocado money|PIT|the avocado pit|SMASH|Smashed Avo",
  "SNOWY|Snowy the Persian|MEH|unimpressed cat|ANGY|angy kitten|GRUMP|grumpy fluff",
  "8BIT|eight bit money|BONUS|Bonus Round|COINOP|Insert Coin|XP|Experience Points",
  "PINCH|Pinchy the Crab|LEFTY|Left Hook|CRABBY|crab market|CLAW|Diamond Claws",
  "CEO|Chief Egg Officer|SUIT|Goose in a Suit|HONKINC|Honk Incorporated|WAGES|Corporate Goose",
  "VOLT|high voltage|FLASH|Flashpoint|SURGE|Surge Network|ZAP|Zap Labs",
  "DUSTY|Dusty the Chinchilla|FLUFF|fluffball|PEEP|Peepo Mouse|PUFF|puff of dust",
  "WHY|why did i sell|PANIC|panic mode|OOF|big oof|STRESS|under pressure",
  "SIDEYE|side eye monkey|APEIN|monkey see monkey buy|HMM|suspicious monkey|BANAN|where banana",
  "BRRR|cold wallet|CHILLR|ice cube|ICEY|Ice Boy|CUBE|cubed",
  "SNIFF|Sniff Test|BOOP|boop the snoot|LONGBOI|sausage dog|NILS|Nils the Doxie",
  "KURO|Black Sun|ECLPS|Solar Eclipse|INK|Sumi Ink|DAWN|Rising Sun",
  "ICHIGO|Ichigo|BERRY|berry good|JAM|Strawberry Jam|FRAISE|la fraise",
  "TOAST|toasted|LOAF|bread money|CRUST|no crust|BREADX|Daily Bread",
  "SLOW|slow and steady|SHELL|Shell Capital|GARYS|garden snail|LAG|network delay",
  "TUNE|Stay Tuned|STATIC|off the air|CRT|Channel Zero|TVGUY|television guy",
  "PACA|Paca on Sol|WOOL|Wool Street|SPIT|alpaca power|ANDES|cloud alpaca",
  "FOLD|Origami|TSURU|Origami Crane|WINGS|Wings DAO|PINKY|Pink Flight",
  "KIWI|Kiwi After Dark|BEAK|long beak|KIKO|Kiko the Kiwi|AOTE|little flightless bird",
  "AHOY|Captain Blue|BAIT|whale bait|ORCAZ|Whale Watch|BIGFISH|really big fish",
  "SKULL|Chrome Skull|ENDOS|Endoskeleton|DEAD|Dead Internet|BONES|Metal Bones",
  "BLURR|blurry cat|ZOOM|orange zoomies|SHOOK|shook kitty|JPG|low res cat",
  "RAWR|tiny dinosaur|DINO|dino draw|REXIE|rexie|EXTINCT|last of my kind",
  "MORPHO|Blue Morpho|FLUTTR|butterfly effect|WISP|Wisp|IRIS|Iris Blue",
  "LOFI|lofi panda|BEATS|Panda Beats|BAMBOO|DJ Bamboo|808|Panda Bass",
  "QUACK|first quack|POND|Pond Life|DUNK|Dunk the Duck|WADDLE|waddle away",
  "KITSU|Kitsune Club|EMBER|Ember Fox|KON|Kon Kon|AKAI|Red Fox",
  "BUBS|Bubbles|SPIKE|Spike the Puffer|FUGU|Fugu Finance|POP|dont pop me",
  "TRASH|trash panda|RICO|Rico the Raccoon|MIDNIT|midnight snack|BINS|Bin Raider",
  "KOI|Koi Society|PONDS|Pond Spirit|SCALE|Golden Scales|NISHI|Nishikigoi",
  "RIP|rest in pixels|REKT|absolutely rekt|K0|Game Over|GGWP|good game well played",
  "DING|Opening Bell|PING|turn alerts on|CHIME|Chime|RING|Ring the Bell",
  "HOSS|Hoss|NEIGH|say neigh|STABLE|Stable Horse|HAY|hay money",
  "FROST|Frost the Fox|YUKI|Yuki in Snow|POLAR|Polar Fox|TUNDRA|Tundra",
  "PRICK|little cactus|OASIS|Desert Oasis|SPINY|stay prickly|CACTI|Cactus Club",
  "BIRB|laser pigeon|COO|city pigeon|DRONE|birds are drones|PIGE|pigeon surveillance",
  "WILL|Will o the Wisp|SOUL|Blue Soul|BLAZE|Blue Flame|IGNIS|Ignis",
  "GEK|gecko gang|LIZ|Lizzy on Sol|LEMON|Lemon Lizard|HEHE|laughing lizard",
  "TROLL|Troll Season|GOBBY|Gobby|GREMLN|night gremlin|UGLY|beautiful on the inside",
  "HP|one heart left|VITAL|Vital Signs|LUV|pixel love|LIFE|Extra Heart",
  "FINN|Finn the Shark|REEF|Reef Club|GILLS|Open Ocean|DEEP|Deep Blue",
  "NERD|erm actually|IQQ|room temp iq|MATH|i did the math|ACK|well actually",
  "MAGE|Wizard Kitty|SPELL|Spellbound|WIZZY|Wizzy Cat|MEOWLIN|Meowlin the Great",
  "MAKI|Maki Roll|RICE|on a roll|NORI|Nori Club|SASHI|Sashi",
  "HOOT|Hoot the Owl|NITE|night owl|WHO|who bought|AWAKE|never sleeping",
  "GRIN|pink smile|SMILEZ|keep smiling|VIBE|Vibe Check|XD|big grin",
  "TALON|Talon|FALCO|Captain Falco|MACH|Mach One|SOAR|Sky Patrol",
  "SHELLO|shello world|TURT|tiny turtle|LILPAD|Lily Pad|TUCK|Tuck the Turtle"
];
const LAUNCHES = LAUNCH_ART.flatMap((row, i) => {
  const fields = row.split('|');
  return [0, 2, 4, 6].map(k => ({ symbol: fields[k], name: fields[k + 1], art: ESTABLISHED.length + i }));
});
const artByTicker = new Map(LAUNCHES.map(x => [x.symbol, x]));

export function createMockMarket({ now = () => Date.now(), epoch = Date.now(), outages = {}, pace = 14000, pictures = true } = {}) {
  const coins = new Map(), pools = new Map(), wallets = Array.from({ length: 60 }, (_, i) => address(5000 + i));
  const add = c => { coins.set(c.mint, c); pools.set(c.pool, c); return c; };

  // beat: ms between trades. tide: ms between large orders. splash: how far a large one moves the price. calm: larger coins jitter less.
  const tempo = (seed, beat, vol, cap) => ({ beat, tide: 65000 + 80000 * hash(seed, 64), splash: .036 * Math.pow(vol, .9), calm: Math.min(1, Math.pow(2e6 / cap, .3)) });

  ESTABLISHED.forEach(([symbol, name, cap, days, vol, dex, share, t], i) => add({
    i, seed: 100 + i * 17, symbol, name, art: i, bio: BIOS[i], base: cap / 1e9, vol, dex, share, created: epoch - days * DAY, mint: address(1000 + i, dex === 'pumpswap' ? 'pump' : ''), pool: address(2000 + i), oldPool: address(2500 + i), stage: 'pool',
    top10: t.top10 ?? 11 + hash(i, 3) * 12, dev: t.dev ?? hash(i, 4) * 3.2, lp: t.lp ?? 99.5, mintOn: !!t.mint, freezeOn: !!t.freeze, holders: Math.round(180 + Math.pow(cap, .62) * (0.6 + hash(i, 5) * .7)), boosts: hash(i, 6) > .72 ? pick([10, 30, 50, 100], hash(i, 7)) : 0, paid: hash(i, 8) > .3, rate: 1 + hash(i, 9), ...tempo(100 + i * 17, 1700 / Math.pow(1 + hash(i, 9), 1.5), vol, cap)
  }));
  // Launches arrive on a fixed clock, so the same instant always shows the same coins.
  const SLOT = pace, launch = slot => {
    const seed = 9000 + (((slot % 1e6) + 1e6) % 1e6) * 7, mint = address(seed, 'pump'); if (coins.has(mint)) return coins.get(mint);
    const at = ((seed - 9000) / 7) % LAUNCHES.length;
    const tile = (at * 19) % LAUNCH_ART.length;
    const identity = LAUNCHES[tile * 4 + Math.floor(at / LAUNCH_ART.length)];
    return add({ i: slot, seed, ...identity, stage: 'curve', dex: 'pumpfun', created: slot * SLOT, mint, pool: address(seed + 3), vol: 2 + hash(seed, 4) * 2, reach: Math.pow(hash(seed, 5), 1.5), top10: 9 + hash(seed, 6) * 38, dev: hash(seed, 7) * 9, lp: null, mintOn: false, freezeOn: false, holders: 0, boosts: 0, paid: hash(seed, 8) > .72, rate: .5 + hash(seed, 9) * 2, ...tempo(seed, 2300 / (.5 + hash(seed, 9) * 2), 2.4, 3e4) });
  };
  const launches = () => { const s = Math.floor(now() / SLOT); return Array.from({ length: 120 }, (_, i) => launch(s - i)); };
  const lookup = m => coins.get(m) || (launches(), coins.get(m));
  const byPool = p => pools.get(p) || (launches(), pools.get(p));

  const solPrice = t => 98 * Math.exp(.05 * noise(1, t / DAY) + .012 * noise(2, t / (2 * HOUR)) + .003 * noise(3, t / (9 * MIN)));

  /* ---------- trades ---------- */
  const timeOf = (c, k) => (k + .08 + .84 * hash(c.seed + 60, k)) * c.beat;
  const lastTrade = (c, t) => { const k = Math.floor(t / c.beat); return timeOf(c, k) <= t ? k : k - 1; };
  // Busy spells and quiet spells.
  const gust = (c, t) => .45 + 1.1 * Math.pow((noise(c.seed + 21, t / (4.5 * MIN)) + 1) / 2, 2);
  // Large orders come on a slower clock. Each one jumps the price, then is traded away over the next few dozen.
  const LIVES = 16;
  function whales(c, t) {
    const m = Math.floor(t / c.tide); let sum = 0;
    for (let i = 0; i < LIVES; i++) {
      const j = m - i, d = (t / c.tide - j - hash(c.seed + 61, j)) / (LIVES - 1); if (d < 0 || d >= 1) continue;
      const size = c.splash * (.25 + 1.6 * Math.pow(hash(c.seed + 62, j), 3)), fast = Math.max(0, 1 - d * 6);
      sum += (hash(c.seed + 63, j) < .56 ? size : -size) * .5 * ((1 - d) * (1 - d) + fast * fast);
    }
    return sum;
  }
  // Some of the large orders come from the coin's own creator. Most creators do it rarely, a few keep selling, and some never trade.
  const creator = c => address(c.seed + 9), orderAt = (c, j) => (j + hash(c.seed + 61, j)) * c.tide;
  const newest = (c, t) => { const m = Math.floor(t / c.tide); return orderAt(c, m) <= t ? m : m - 1; }; // the last large order placed by this time
  const byCreator = (c, j) => hash(c.seed + 88, j) < (c.insider ??= Math.max(0, hash(c.seed, 77) * .15 - .035));
  const small = (c, t, k) => { const e = 2 * hash(c.seed + 9, k) - 1; return c.calm * gust(c, t) * (.0065 * noise(c.seed + 7, t / 9000) + .0038 * noise(c.seed + 8, t / 2300) + .0053 * e * e * e); };
  const wave = (c, t) => { const s = c.seed; return .42 * noise(s, t / (2.7 * DAY)) + .2 * noise(s + 1, t / (15 * HOUR)) + .12 * noise(s + 2, t / (3.7 * HOUR)) + .07 * noise(s + 3, t / (55 * MIN)) + .042 * noise(s + 4, t / (13 * MIN)) + .024 * noise(s + 5, t / (3.4 * MIN)) + .013 * noise(s + 6, t / 47000); };
  // How much of a launch curve has been sold right after trade k.
  function soldAt(c, t, k, big = true) {
    const age = Math.max(0, t - c.created) / MIN, grow = c.reach * (1 - Math.exp(-age / (6 + 16 * hash(c.seed, 11))));
    const p = .012 + grow * (.86 + .3 * noise(c.seed, t / (6 * MIN))) + .05 * noise(c.seed + 1, t / 70000) + 2 * small(c, t, k) + (big ? .4 * whales(c, t) : 0);
    return Math.min(.985, p < .004 ? .004 + (.004 - p) * .6 : p);
  }
  // The pool right after trade k. root is the square root of the price, which is what a trade moves in a straight line.
  function stateAt(c, k, big = true) {
    const t = Math.max(c.created, timeOf(c, k));
    if (c.stage === 'curve') { const tok = TOK0 - soldAt(c, t, k, big) * SALE, usd = solPrice(t); return { t, price: K / (tok * tok) * usd, side: K / tok * usd, root: K / tok }; }
    const age = (t - c.created) / HOUR, ramp = Math.log(Math.min(1, 4.1e-5 / c.base)) * Math.exp(-age / Math.max(2, (epoch - c.created) / HOUR / 9));
    const x = c.vol * (wave(c, t) + small(c, t, k)) + (big ? whales(c, t) : 0), price = c.base * Math.exp(x - (c.zero ??= c.vol * wave(c, epoch) + whales(c, epoch)) + ramp);
    return { t, price, side: price * 1e9 * c.share / 2, root: Math.sqrt(price) };
  }
  const progress = (c, t) => { const k = lastTrade(c, t); return soldAt(c, Math.max(c.created, timeOf(c, k)), k); };
  function priceAt(c, t) {
    if (t < c.created) return null;
    if (c.stage === 'curve') { const tok = TOK0 - progress(c, t) * SALE; return K / (tok * tok) * solPrice(t); }
    return stateAt(c, lastTrade(c, t)).price;
  }
  const dollars = (before, after) => before.side * Math.abs(after.root / before.root - 1);
  // Trades numbered from..to, oldest first.
  function tradesOf(c, from, to) {
    const out = []; let was = stateAt(c, from - 1);
    for (let k = from; k <= to; k++) {
      const x = stateAt(c, k), usd = dollars(was, x), buy = x.root >= was.root, big = usd > was.side * .012, j = newest(c, x.t), dev = big && j !== newest(c, was.t) && byCreator(c, j); if (usd >= .5 && x.t > c.created)
        out.push({ k, at: x.t, side: buy ? 'buy' : 'sell', usd, price: x.price, tokens: usd / Math.sqrt(was.price * x.price), wallet: dev ? creator(c) : wallets[Math.floor(big ? hash(c.seed + 8, k) * 7 : Math.pow(hash(c.seed + 8, k), 1.7) * wallets.length)] });
      was = x;
    }
    return out;
  }
  // The creator's own trades since a moment, however long ago.
  function creatorTrades(c, from) {
    const out = [], end = now(); for (let j = Math.max(newest(c, Math.max(from, c.created)), newest(c, end) - 4000); orderAt(c, j) <= end; j++) { if (!byCreator(c, j)) continue; const k = lastTrade(c, orderAt(c, j)) + 1; if (timeOf(c, k) > end) continue; const t = tradesOf(c, k, k)[0]; if (t?.wallet === creator(c) && t.at >= from) out.push(t); }
    return out;
  }
  // The highest price in the coin's life, from a sample of it. A chart that shows more detail may still find a slightly higher one.
  function peak(c) { const t = now(), age = t - c.created; if (!c.top || t > c.top.at + MIN) { let p = c.top?.p || 0; for (const b of candles(c, Math.max(MIN, Math.ceil(age / 160 / MIN) * MIN), c.top ? 3 : 170)) p = Math.max(p, b[2]); c.top = { at: t, p }; } return c.top.p; }
  const capAt = (c, t) => priceAt(c, t) * 1e9;
  // Share of the pool traded per ms, measured once from the coin's own small trades, plus its large ones.
  function flowOf(c) {
    if (c.flow) return c.flow; let sum = 0, n = 0;
    for (let w = 0; w < 5; w++) { const k0 = lastTrade(c, Math.max(c.created + 9 * MIN, epoch - 5 * HOUR) + w * 23 * MIN); let was = stateAt(c, k0, false); for (let i = 1; i <= 14; i++) { const x = stateAt(c, k0 + i, false); sum += dollars(was, x) / was.side; n++; was = x; } }
    return c.flow = sum / n / c.beat + .5 * c.splash * (c.stage === 'curve' ? .4 : 1) / c.tide;
  }
  // Dollars traded in the window that ends at t. Averaged over fixed points in time, so it rolls forward smoothly.
  function rolled(c, t, w) {
    const step = w / 6, at = t / step - .5, q = Math.floor(at), f = at - q, memo = c.rates ??= new Map(); if (memo.size > 160) memo.clear();
    const rate = j => { const id = w + ':' + j; if (!memo.has(id)) { const u = j * step, x = u > c.created && stateAt(c, lastTrade(c, u)); memo.set(id, x ? flowOf(c) * x.side * (.3 + .9 * gust(c, u)) : 0); } return memo.get(id); };
    let sum = 0; for (let i = 0; i < 6; i++) sum += rate(q - i) * (1 - f) + rate(q - i + 1) * f; return sum * step;
  }
  const span = (c, t, w) => { const from = Math.max(c.created, t - w), len = t - from, p0 = priceAt(c, from), p1 = priceAt(c, t), change = p0 ? (p1 / p0 - 1) * 100 : 0, vol = rolled(c, t, w), count = Math.round(len / c.beat * .94), tilt = .5 + Math.max(-.22, Math.min(.22, change / 260)), buys = Math.round(count * tilt); return { vol, change, buys, sells: count - buys }; };
  const W = { m5: 5 * MIN, h1: HOUR, h6: 6 * HOUR, h24: DAY };
  const holdersAt = (c, t) => c.stage === 'pool' ? c.holders + Math.round(12 * noise(c.seed + 30, t / HOUR)) : Math.max(1, Math.round(4 + progress(c, t) * 620 * (.7 + hash(c.seed, 12) * .6)));

  function dexPair(c, t = now()) {
    const price = priceAt(c, t), tf = {}; for (const k in W) tf[k] = span(c, t, W[k]);
    const map = f => Object.fromEntries(Object.keys(W).map(k => [k, f(tf[k])])), out = {
      chainId: 'solana', dexId: c.dex, url: 'https://dexscreener.com/solana/' + c.pool.toLowerCase(), pairAddress: c.pool, baseToken: { address: c.mint, name: c.name, symbol: c.symbol }, quoteToken: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL' },
      priceNative: String(price / solPrice(t)), priceUsd: String(price), txns: map(x => ({ buys: x.buys, sells: x.sells })), volume: map(x => +x.vol.toFixed(2)), priceChange: map(x => +x.change.toFixed(2)), fdv: price * 1e9, marketCap: price * 1e9, pairCreatedAt: Math.floor(c.created)
    };
    if (c.stage === 'pool') out.liquidity = { usd: price * 1e9 * c.share, base: 1e9 * c.share / 2, quote: price * 1e9 * c.share / 2 / solPrice(t) };
    if (c.paid) out.info = { imageUrl: pictures ? 'https://cdn.dexscreener.com/cms/images/' + c.mint.slice(0, 12) : null, websites: [{ label: 'Website', url: 'https://example.com/' + c.symbol.toLowerCase() }], socials: [{ type: 'twitter', url: 'https://x.com/search?q=%24' + c.symbol }, { type: 'telegram', url: 'https://t.me/s/' + c.symbol.toLowerCase() }] };
    if (c.boosts) out.boosts = { active: c.boosts };
    return out;
  }
  const solPair = t => ({ chainId: 'solana', dexId: 'orca', pairAddress: address(77), baseToken: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL' }, quoteToken: { address: USDC, name: 'USD Coin', symbol: 'USDC' }, priceNative: String(solPrice(t)), priceUsd: String(solPrice(t)), txns: {}, volume: { h24: 9e8 }, priceChange: { h24: +((solPrice(t) / solPrice(t - DAY) - 1) * 100).toFixed(2) }, liquidity: { usd: 3.4e7, base: 1.7e5, quote: 1.7e7 }, fdv: 5e10, marketCap: 5e10, pairCreatedAt: 1.6e12 });
  function geckoPool(c, t = now()) {
    const price = priceAt(c, t), tf = {}; for (const k in W) tf[k] = span(c, t, W[k]);
    const map = f => Object.fromEntries(Object.keys(W).map(k => [k, f(tf[k])]));
    return { id: 'solana_' + c.pool, type: 'pool', attributes: { address: c.pool, name: c.symbol + ' / SOL', pool_created_at: new Date(c.created).toISOString(), base_token_price_usd: String(price), base_token_price_native_currency: String(price / solPrice(t)), base_token_price_quote_token: String(price / solPrice(t)), fdv_usd: String(price * 1e9), market_cap_usd: null, reserve_in_usd: String(c.stage === 'pool' ? price * 1e9 * c.share : price * 1e9 * .2), price_change_percentage: map(x => x.change.toFixed(2)), volume_usd: map(x => x.vol.toFixed(2)), transactions: map(x => ({ buys: x.buys, sells: x.sells, buyers: Math.ceil(x.buys * .7), sellers: Math.ceil(x.sells * .7) })) },
      relationships: { base_token: { data: { id: 'solana_' + c.mint, type: 'token' } }, quote_token: { data: { id: 'solana_' + WSOL, type: 'token' } }, dex: { data: { id: c.dex === 'pumpfun' ? 'pump-fun' : c.dex, type: 'dex' } } } };
  }
  const geckoList = list => ({ data: list.map(c => geckoPool(c)), included: [{ id: 'solana_' + WSOL, type: 'token', attributes: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL', image_url: null } }, ...list.map(c => ({ id: 'solana_' + c.mint, type: 'token', attributes: { address: c.mint, name: c.name, symbol: c.symbol, decimals: 6, image_url: 'missing.png' } }))] });
  function jupToken(c, t = now()) {
    const s = w => { const x = span(c, t, w); return { priceChange: x.change, buyVolume: x.vol * (x.buys / Math.max(1, x.buys + x.sells)), sellVolume: x.vol * (x.sells / Math.max(1, x.buys + x.sells)), numBuys: x.buys, numSells: x.sells, numTraders: Math.ceil((x.buys + x.sells) * .55), holderChange: +(noise(c.seed + 40, t / w) * 3).toFixed(2) }; }, price = priceAt(c, t);
    return { id: c.mint, name: c.name, symbol: c.symbol, icon: null, decimals: 6, circSupply: 1e9, totalSupply: 1e9, dev: creator(c), launchpad: /pump$/.test(c.mint) ? 'pump.fun' : undefined, firstPool: { id: c.pool, createdAt: new Date(c.created).toISOString() }, holderCount: holdersAt(c, t), audit: { mintAuthorityDisabled: !c.mintOn, freezeAuthorityDisabled: !c.freezeOn, topHoldersPercentage: c.top10, devBalancePercentage: c.dev, devMints: 1 + Math.floor(hash(c.seed, 14) * 9), devMigrations: Math.floor(hash(c.seed, 15) * 3) }, organicScore: +(hash(c.seed, 16) * 90).toFixed(1), organicScoreLabel: hash(c.seed, 16) > .6 ? 'high' : hash(c.seed, 16) > .3 ? 'medium' : 'low', isVerified: false, usdPrice: price, mcap: price * 1e9, fdv: price * 1e9, liquidity: c.stage === 'pool' ? price * 1e9 * c.share : null, stats5m: s(W.m5), stats1h: s(W.h1), stats6h: s(W.h6), stats24h: s(W.h24) };
  }
  // Candles of any length, newest first. Recent ones are built from every single trade, older ones from a sample.
  function candles(c, size, limit, before = null) {
    const end = before ?? now(), last = Math.floor((end - (before ? 1 : 0)) / size) * size, out = []; let budget = 16000;
    for (let i = 0; out.length < limit && i < limit * 6; i++) {
      const t0 = last - i * size, from = Math.max(t0, c.created), to = Math.min(t0 + size, now()); if (to <= c.created) break;
      const a = lastTrade(c, from), z = lastTrade(c, to), n = z - a; if (n <= 0 && size < MIN) continue; // nobody traded in these few seconds
      let was = stateAt(c, a), vol = 0; const open = was.price; let hi = open, lo = open, close = open;
      const exact = n <= budget, steps = exact ? n : 22; budget -= exact ? n : steps;
      for (let j = 1; j <= steps; j++) { const x = stateAt(c, exact ? a + j : a + Math.round(n * j / steps)); if (exact) vol += dollars(was, x); hi = Math.max(hi, x.price); lo = Math.min(lo, x.price); close = x.price; was = x; }
      if (!exact) vol = flowOf(c) * was.side * (to - from) * (.4 + 1.1 * hash(c.seed + 2, t0 / size)) * (1 + Math.min(2, Math.abs(close / open - 1) * 4));
      out.push([t0 / 1000, open, hi, lo, close, vol]);
    }
    return out;
  }
  const UNIT = { minute: MIN, hour: HOUR, day: DAY };
  function tape(c, count = 300) {
    const z = lastTrade(c, now()), sign = k => address(c.seed + k % 1e6) + address(c.seed + 1 + k % 1e6).slice(0, 43);
    return tradesOf(c, z - count + 1, z).reverse().map(t => { const buy = t.side === 'buy', native = solPrice(t.at); return { id: 'solana_' + t.k, type: 'trade', attributes: { tx_hash: sign(t.k), tx_from_address: t.wallet, kind: t.side, volume_in_usd: t.usd.toFixed(4), from_token_amount: String(buy ? t.usd / native : t.tokens), to_token_amount: String(buy ? t.tokens : t.usd / native), price_from_in_usd: String(buy ? native : t.price), price_to_in_usd: String(buy ? t.price : native), block_timestamp: new Date(t.at).toISOString() } }; });
  }
  // Everything that has traded since a moment, so the page can play the open coin trade by trade.
  const since = (c, t) => { const z = lastTrade(c, now()); return tradesOf(c, Math.max(lastTrade(c, t) + 1, z - 299), z); };
  const METAS = [
    ['cats', 'Cat coins', 'Cat memes and keyboard players', '🐈', ['HOODIE', 'VOID', 'KEYS']],
    ['animals', 'Animal memes', 'Animals with an internet following', '🐾', ['ZUKI', 'SMUG', 'PEBBLE', 'HONK', 'YUZU', 'YAP', 'LOOT', 'BEANIE', 'CHUNK', 'OLLIE', 'DUG']],
    ['culture', 'Internet culture', 'Reaction images, doodles and viral jokes', '🎭', ['BOO', 'WDYM', 'UFO', 'RAHH', 'GLOOP', 'WICK']],
    ['art', 'Digital art', 'Pixel art, illustration and prints', '🎨', ['1UP', 'NAMI', 'KEYS', 'SUNNY']],
    ['food', 'Food memes', 'From breakfast to bakery', '🥐', ['AAPLZ', 'SUNNY', 'QUASO']]
  ];
  const est = () => [...coins.values()].filter(c => c.stage === 'pool'), rank = f => est().sort((a, b) => f(b) - f(a));
  const heat = w => c => { const x = span(c, now(), w); return x.vol / Math.sqrt(capAt(c, now())) * (1 + Math.max(0, x.change) / 40); };

  function rpcAnswer({ method, params }) {
    const t = now();
    if (method === 'getAccountInfo') { const c = lookup(params[0]); return { value: c ? { data: { parsed: { type: 'mint', info: { mintAuthority: c.mintOn ? address(c.seed + 9) : null, freezeAuthority: c.freezeOn ? address(c.seed + 9) : null } } } } : null }; }
    if (method === 'getTokenSupply') return { value: { amount: '1000000000000000', decimals: 6, uiAmountString: '1000000000' } };
    if (method === 'getTokenLargestAccounts') { const c = lookup(params[0]); if (!c) return { value: [] }; const list = [c.stage === 'curve' ? (1 - progress(c, t)) * 80 + 20 : c.share * 50]; let left = c.top10; for (let i = 0; i < 19; i++) { const s = i < 10 ? left * (.19 - i * .004) : .4 - i * .01; list.push(Math.max(.05, s)); if (i < 10) left -= s; } return { value: list.map((p, i) => ({ address: address(c.seed * 31 + i), amount: String(Math.round(p * 1e13)), uiAmountString: String(p * 1e7) })) }; }
    if (method === 'getMultipleAccounts') {
      if (params[1].encoding === 'base64') return { value: params[0].map(p => { const c = byPool(p); if (!c || c.stage !== 'curve') return null; const raw = new Uint8Array(82), d = new DataView(raw.buffer), left = (1 - progress(c, t)) * SALE, vt = left + (TOK0 - SALE); [23, 183, 248, 55, 96, 216, 172, 96].forEach((v, i) => { raw[i] = v; }); d.setBigUint64(8, BigInt(Math.round(vt * 1e6)), true); d.setBigUint64(16, BigInt(Math.round(K / vt * 1e9)), true); d.setBigUint64(24, BigInt(Math.round(left * 1e6)), true); d.setBigUint64(32, 0n, true); d.setBigUint64(40, 1000000000000000n, true); return { owner: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', data: [btoa(String.fromCharCode(...raw)), 'base64'] }; }) };
      return { value: params[0].map((a, i) => ({ data: { parsed: { info: { owner: i === 0 ? '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1' : wallets[i % wallets.length] } } } })) };
    }
    if (method === 'getBalance') return { value: Math.round(hash(params[0].charCodeAt(3), 1) * 90e9) };
    if (method === 'getTokenAccountsByOwner') { if (params[1].programId.startsWith('Tokenz')) return { value: [] }; const s = params[0].charCodeAt(5) + params[0].charCodeAt(7); return { value: est().filter(c => hash(s, c.i) > .72).map(c => ({ account: { data: { parsed: { info: { mint: c.mint, tokenAmount: { uiAmountString: String((400 + 9000 * hash(s, c.i + 50)) / priceAt(c, t)) } } } } } })) }; }
    if (method === 'getSignaturesForAddress') return Array.from({ length: 10 }, (_, i) => ({ signature: address(params[0].charCodeAt(4) * 100 + i) + address(i).slice(0, 43), blockTime: Math.floor((t - (i * i * 7 + 2) * MIN) / 1000), err: null }));
    if (method === 'getTransaction') { const s = params[0].charCodeAt(2) * 97 + params[0].charCodeAt(9), c = est()[Math.floor(hash(s, 1) * est().length)], buy = hash(s, 2) > .42, usd = 60 + hash(s, 3) * 2400, amt = usd / priceAt(c, t), sol = Math.round(usd / solPrice(t) * 1e9), me = mockOwner.current; return { transaction: { message: { accountKeys: [{ pubkey: me }] } }, meta: { fee: 5000, preBalances: [buy ? sol + 5000 : 5000], postBalances: [buy ? 0 : sol], preTokenBalances: [{ owner: me, mint: c.mint, uiTokenAmount: { uiAmountString: String(buy ? 0 : amt) } }], postTokenBalances: [{ owner: me, mint: c.mint, uiTokenAmount: { uiAmountString: String(buy ? amt : 0) } }] } }; }
    return null;
  }
  const mockOwner = { current: null };

  function answer(url) {
    const u = new URL(url), p = u.pathname, q = u.searchParams, t = now(); let m;
    if (u.host === 'api.dexscreener.com') {
      const pairsFor = list => list.flatMap(x => x === WSOL ? [solPair(t)] : (c => c ? [dexPair(c)] : [])(lookup(x)));
      if ((m = p.match(/^\/tokens\/v1\/solana\/(.+)$/))) return pairsFor(m[1].split(','));
      if ((m = p.match(/^\/token-pairs\/v1\/solana\/(.+)$/))) return pairsFor([m[1]]);
      if ((m = p.match(/^\/latest\/dex\/pairs\/solana\/(.+)$/))) { const l = m[1].split(',').map(byPool).filter(Boolean).map(c => dexPair(c)); return { pairs: l.length ? l : null }; }
      if (p === '/latest/dex/search') { const s = (q.get('q') || '').toLowerCase(); return { pairs: [...est(), ...launches()].filter(c => (c.symbol + ' ' + c.name).toLowerCase().includes(s)).slice(0, 24).map(c => dexPair(c)) }; }
      if (p.startsWith('/token-boosts')) return est().filter(c => c.boosts).map(c => ({ chainId: 'solana', tokenAddress: c.mint, amount: c.boosts, totalAmount: c.boosts }));
      if (p.startsWith('/token-profiles')) return launches().filter(c => c.paid).slice(0, 20).map(c => ({ chainId: 'solana', tokenAddress: c.mint }));
      if (p.startsWith('/orders/v1')) { const c = lookup(p.split('/').pop()); return c?.paid ? [{ type: 'tokenProfile', status: 'approved', paymentTimestamp: c.created }] : []; }
      const metaOf = ([slug, name, description, icon, list]) => { const cs = est().filter(c => list.includes(c.symbol)), cap = cs.reduce((s, c) => s + capAt(c, t), 0), ch = w => (cap / cs.reduce((s, c) => s + (priceAt(c, Math.max(c.created, t - w)) || 0) * 1e9, 0) - 1) * 100; return { name, slug, description, icon: { type: 'emoji', value: icon }, marketCap: cap, liquidity: cap * .1, volume: cs.reduce((s, c) => s + span(c, t, DAY).vol, 0), tokenCount: cs.length, marketCapChange: { m5: ch(W.m5), h1: ch(W.h1), h6: ch(W.h6), h24: ch(W.h24) }, cs }; };
      if (p === '/metas/trending/v1') return METAS.map(metaOf).map(({ cs, ...x }) => x);
      if ((m = p.match(/^\/metas\/meta\/v1\/(.+)$/))) { const x = METAS.find(z => z[0] === m[1]); if (!x) return undefined; const { cs, ...r } = metaOf(x); return { ...r, pairs: cs.map(c => dexPair(c)) }; }
    }
    if (u.host === 'api.geckoterminal.com' || u.host.endsWith('coingecko.com')) {
      const r = p.replace(/^.*\/networks\/solana/, ''), page = Number(q.get('page') || 1), cut = l => l.slice((page - 1) * 20, page * 20);
      if (r === '/trending_pools') return geckoList(cut(rank(heat({ '5m': W.m5, '1h': W.h1, '6h': W.h6, '24h': W.h24 }[q.get('duration')] || DAY))));
      if (r === '/pools') return geckoList(cut(rank(c => span(c, t, DAY).vol)));
      if (r === '/new_pools') return geckoList(cut([...launches(), ...est().filter(c => t - c.created < DAY)].sort((a, b) => b.created - a.created)));
      if (r === '/dexes/pump-fun/pools') return geckoList(cut(launches().sort((a, b) => progress(b, t) - progress(a, t))));
      if (r === '/dexes/pumpswap/pools') return geckoList(cut(rank(c => c.dex === 'pumpswap' ? span(c, t, DAY).vol : -1).filter(c => c.dex === 'pumpswap')));
      if ((m = r.match(/^\/pools\/multi\/(.+)$/))) return geckoList(m[1].split(',').map(byPool).filter(Boolean));
      if ((m = r.match(/^\/pools\/(\w+)\/ohlcv\/(\w+)$/))) { const c = byPool(m[1]); if (!c) return undefined; let list = candles(c, UNIT[m[2]] * Number(q.get('aggregate') || 1), Number(q.get('limit') || 100), Number(q.get('before_timestamp')) * 1000 || null); if (q.get('currency') === 'token') list = list.map(x => { const s = solPrice(x[0] * 1000); return [x[0], x[1] / s, x[2] / s, x[3] / s, x[4] / s, x[5]]; }); return { data: { id: 'x', type: 'ohlcv_request_response', attributes: { ohlcv_list: list } } }; }
      if ((m = r.match(/^\/pools\/(\w+)\/trades$/))) { const c = byPool(m[1]); return c ? { data: tape(c) } : undefined; }
      if ((m = r.match(/^\/tokens\/(\w+)\/info$/))) { const c = lookup(m[1]); return c ? { data: { attributes: { address: c.mint, name: c.name, symbol: c.symbol, description: c.bio || c.name + ' · Launched on Pump.fun.', gt_score: 40 + hash(c.seed, 17) * 50, holders: { count: holdersAt(c, t), distribution_percentage: { top_10: String(c.top10.toFixed(2)) } }, mint_authority: c.mintOn ? 'yes' : 'no', freeze_authority: c.freezeOn ? 'yes' : 'no' } } } : undefined; }
    }
    if (u.host === 'api.jup.ag') {
      const r = p.replace('/tokens/v2', '');
      if (r === '/search') return (q.get('query') || '').split(',').map(x => x === WSOL ? { id: WSOL, usdPrice: solPrice(t), symbol: 'SOL', name: 'Wrapped SOL' } : (c => c && jupToken(c))(lookup(x))).filter(Boolean);
      if (r === '/recent') return launches().slice(0, 30).map(c => jupToken(c));
      if (/^\/top/.test(r)) return rank(heat(HOUR)).map(c => jupToken(c));
    }
    if (u.host === 'api.rugcheck.xyz') { const c = lookup(p.split('/')[3]); if (!c) return undefined; const risks = []; if (c.mintOn) risks.push({ name: 'Mint Authority still enabled', level: 'danger', description: 'More tokens can be minted by the owner', value: '' }); if (c.freezeOn) risks.push({ name: 'Freeze Authority still enabled', level: 'danger', description: 'Tokens can be frozen', value: '' }); if (c.top10 > 35) risks.push({ name: 'Top 10 holders high ownership', level: 'warn', description: 'The top 10 users hold a large share of supply', value: c.top10.toFixed(1) + '%' }); return { tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', risks, score: risks.length * 2000 + 1, score_normalised: Math.min(100, risks.length * 28 + 1), lpLockedPct: c.stage === 'pool' ? c.lp : 0 }; }
    return undefined;
  }

  async function mockFetch(input, init = {}) {
    const url = String(input?.url || input), host = new URL(url).host, body = x => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
    if (outages[host]) return new Response('{}', { status: outages[host] });
    if (host.includes('solana.com') || (init.method === 'POST' && String(init.body || '').includes('jsonrpc'))) { const req = JSON.parse(init.body); if (req.method === 'getSignaturesForAddress') mockOwner.current = req.params[0]; return body({ jsonrpc: '2.0', id: 1, result: rpcAnswer(req) }); }
    const x = answer(url);
    return x === undefined ? new Response('{}', { status: 404 }) : body(x);
  }
  return { identity: (mint, symbol) => coins.get(mint) || artByTicker.get(symbol), fetch: mockFetch, coins, byPool, priceAt, solPrice, outages, WSOL, candles, since, creatorTrades, peak, pair: dexPair, established: est, newest: () => launches()[0], progress, CURVE: { K, TOK0, SALE } };
}
