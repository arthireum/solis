/*
 * A simulated market that answers in the same shapes as the real providers.
 * Used only in the optional practice mode, offline preview and tests.
 *
 * Everything is a pure function of (coin, time), so quotes, candles, volume and trades always agree with each other, in every tab and
 * after every reload. Prices only move because somebody traded: each trade shifts the pool along x*y=k by exactly its own size.
 *
 * The crowd comes and goes. A handful of coins are always being pumped or dumped, with hundreds of trades a minute, new launches
 * open in a rush, and the rest tick along. Commands from the control panel are one more input: a pump sent by the player goes
 * through the same buyers and sellers as any other. So is the answer to an order of the player's own: others copy it, trade against it
 * or let it pass, and that shows in the trades like everything else.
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
  const coins = new Map(), pools = new Map(), wallets = [], saved = new Map(); // saved: commands from the control panel, by coin
  const add = c => { coins.set(c.mint, c); pools.set(c.pool, c); const list = saved.get(c.mint); if (list?.length) c.orders = list; return c; };

  // pace: trades a second in an ordinary minute. bite: the average trade, as a share of one side of the pool. tide: ms between chances
  // for a large order. splash: how far a large one moves the price. calm: larger coins jitter less.
  const PACE = [3, 2.8, 2.4, 2, 4, 2.3, 2.8, 3.4, 2, 4.6, 2.2, 2, 4, 1.9, 2.3, 4.2, 2.6, 5, 3.2, 2.4, 4, 2.1, 3, 2.6, 5.4];
  const tempo = (seed, vol, cap) => ({ tide: 24000 + 22000 * hash(seed, 64), splash: .036 * Math.pow(vol, .9), calm: Math.min(1, Math.pow(2e6 / cap, .3)), wild: Math.pow(vol, .8) });

  ESTABLISHED.forEach(([symbol, name, cap, days, vol, dex, share, t], i) => add({
    i, seed: 100 + i * 17, symbol, name, art: i, bio: BIOS[i], base: cap / 1e9, vol, dex, share, created: epoch - days * DAY, mint: address(1000 + i, dex === 'pumpswap' ? 'pump' : ''), pool: address(2000 + i), oldPool: address(2500 + i), stage: 'pool',
    top10: t.top10 ?? 11 + hash(i, 3) * 12, dev: t.dev ?? hash(i, 4) * 3.2, lp: t.lp ?? 99.5, mintOn: !!t.mint, freezeOn: !!t.freeze, holders: Math.round(180 + Math.pow(cap, .62) * (0.6 + hash(i, 5) * .7)), boosts: hash(i, 6) > .72 ? pick([10, 30, 50, 100], hash(i, 7)) : 0, paid: hash(i, 8) > .3, pace: PACE[i], bite: 27 * Math.pow(cap / 2e5, .4) / (cap * share / 2), hold: 1, ...tempo(100 + i * 17, vol, cap)
  }));
  // Launches arrive on a fixed clock, so the same instant always shows the same coins.
  const SLOT = pace, launch = slot => {
    const seed = 9000 + (((slot % 1e6) + 1e6) % 1e6) * 7, mint = address(seed, 'pump'); if (coins.has(mint)) return coins.get(mint);
    const at = ((seed - 9000) / 7) % LAUNCHES.length;
    const tile = (at * 19) % LAUNCH_ART.length;
    const identity = LAUNCHES[tile * 4 + Math.floor(at / LAUNCH_ART.length)];
    // Half of all launches die within minutes, some find a small crowd, a few climb most of the curve, and one in thirty sells out.
    const luck = hash(seed, 5), r = hash(seed, 13), fate = luck < .5 ? 0 : luck < .8 ? 1 : luck < .967 ? 2 : 3, created = slot * SLOT, due = fate === 3 ? created + (2.5 + 12 * r * r) * MIN : null;
    return add({ i: slot, seed, ...identity, curve: true, get stage() { return sold(this) ? 'pool' : 'curve'; }, get dex() { return sold(this) ? 'pumpswap' : 'pumpfun'; }, created, due, grad: due ?? Infinity, mint, pool: address(seed + 3), share: .414, vol: 2 + hash(seed, 4) * 2, fate, reach: [.01 + .07 * r, .08 + .36 * r, .45 + .45 * r, 0][fate], pace: [.14, .8, 2.4, 3.2][fate], bite: .0034 + .002 * r, hold: [5, 2, 1, 1][fate], top10: 9 + hash(seed, 6) * 38, dev: hash(seed, 7) * 9, lp: 100, mintOn: false, freezeOn: false, holders: 0, boosts: 0, paid: hash(seed, 8) > .72, ...tempo(seed, 2 + hash(seed, 4) * 2, 3e4) });
  };
  // The last 120, plus any the player sent a command to in the past day. Once a launch leaves the list, everything worked out for it is let go.
  let slotNow = null; const launches = () => { const s = Math.floor(now() / SLOT); if (s !== slotNow) { slotNow = s; for (const c of coins.values()) if (c.curve && c.i < s - 200 && c.i > s - 240) c.rates = c.path = c.ring = c.runs = c.sums = c.twin = c.bars = null; } return [...Array.from({ length: 120 }, (_, i) => launch(s - i)), ...touched().filter(c => c.curve && c.i <= s - 120 && !sold(c))]; };
  const touched = () => [...new Set([...saved.keys()].map(m => coins.get(m) || seek(m)).concat([...coins.values()]))].filter(c => c?.orders && now() - c.orders.at(-1).at < DAY);
  // Launches that sold out their curve in the last 200, before the deck of names starts over.
  const graduates = () => { const s = Math.floor(now() / SLOT), out = new Set(touched().filter(c => c.curve && sold(c))); for (let i = 0; i < 200; i++) { const seed = 9000 + (((s - i) % 1e6 + 1e6) % 1e6) * 7; if (hash(seed, 5) >= .967) { const c = launch(s - i); if (sold(c)) out.add(c); } } return [...out]; };
  // A launch from days ago has left the lists, but somebody may still hold it. Its address is worked out from its slot, so walk back until it matches.
  const lost = new Set();
  function seek(addr) {
    if (lost.has(addr) || typeof addr !== 'string' || addr.length !== 44) return; const s = Math.floor(now() / SLOT), starts = seed => { for (let i = 0; i < 6; i++) if (B58[Math.floor(hash(seed, i + 91) * 58)] !== addr[i] && !(i === 0 && addr[0] === '7')) return false; return true; };
    for (let i = 120; i < 30 * DAY / SLOT; i++) { const seed = 9000 + (((s - i) % 1e6 + 1e6) % 1e6) * 7; if (starts(seed) || starts(seed + 3)) { const c = launch(s - i); if (c.mint === addr || c.pool === addr) return c; } }
    lost.add(addr);
  }
  const lookup = m => coins.get(m) || (launches(), coins.get(m)) || seek(m);
  const byPool = p => pools.get(p) || (launches(), pools.get(p)) || seek(p);

  const solPrice = t => 98 * Math.exp(.05 * noise(1, t / DAY) + .012 * noise(2, t / (2 * HOUR)) + .003 * noise(3, t / (9 * MIN)));

  /* ---------- the crowd ----------
   * A coin follows a path that can be worked out for any moment: slow drift, pumps and dumps, large orders, ripples. Trades take it
   * there one second at a time. The path fixes the price at both ends of a second, the crowd decides how many people trade in it and
   * for how much, and the last trade of each second lands exactly on the path. Prices are handled as r, the log of the root price,
   * because that is what a trade moves in a straight line. */
  const BEAT = 1000, TOP = Math.log(TOK0 / (TOK0 - SALE)), smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); // TOP: r when a launch curve is sold out
  // Pumps and dumps take turns: five lanes, and in each one another coin gets its run every twelve minutes. So a few are always hot.
  const LANES = 5, TURN = 12 * MIN, BACK = 24;
  function makeRun(c, at, turn, h) { // h(k): this run's own random numbers
    const kind = h(2), big = c.vol * (.05 + .42 * Math.pow(h(3), 3)), full = Math.min(1, big / .5), life = (BACK - 1) * turn;
    if (kind < .6) return { at, life, a: big, up: 70000 + 210000 * h(4), keep: .15 + .45 * h(5), ease: 90000 + 210000 * h(6), cool: 200000 + 220000 * h(7), hot: .55 + .45 * full }; // a pump that bleeds out
    if (kind < .82) return { at, life, a: big * 1.15, up: 18000 + 45000 * h(4), keep: .05 + .2 * h(5), ease: 25000 + 50000 * h(6), cool: 110000 + 120000 * h(7), hot: 1 };            // straight up and straight back down
    return { at, life, a: -big * .75, up: 14000 + 60000 * h(4), keep: .35 + .4 * h(5), ease: 150000 + 240000 * h(6), cool: 130000 + 160000 * h(7), hot: .5 + .5 * full };           // everybody out
  }
  function runsOf(c, t) {
    const turn = c.curve ? 4.5 * MIN : TURN, q = Math.floor(t / turn), memo = c.runs ??= new Map(); let list = memo.get(q); if (list) return list; list = [];
    for (let i = q - BACK; i <= q; i++) {
      if (c.curve) { const h = k => hash(c.seed + 71 + k, i); if (i * turn > c.created + 30000 && h(0) < [.03, .22, .6, .6][c.fate]) list.push(makeRun(c, (i + .7 * h(1)) * turn, turn, h)); }
      else for (let lane = 0; lane < LANES; lane++) { const h = k => hash(lane * 9973 + 701 + k, i); if (Math.floor(Math.pow(h(0), .85) * ESTABLISHED.length) === c.i) list.push(makeRun(c, (i + .5 * h(1)) * turn, turn, h)); }
    }
    memo.set(q, list); if (memo.size > 48) memo.delete(memo.keys().next().value); return list;
  }
  // The mood of a moment. lift: how far pumps and dumps hold the price from its usual path. heat: the crowd they draw. wild: how much the
  // price jumps around. lean: which way people trade. hush and sent: what the control panel turned down, and stirred up. still: how large
  // the large traders may be.
  const M = { lift: 0, heat: 0, wild: 0, lean: 0, hush: 1, sent: 0, still: 1 };
  function mood(c, t) {
    let lift = 0, heat = 0, lean = 0;
    for (const r of runsOf(c, t)) {
      const u = t - r.at, way = Math.sign(r.a); if (u <= 0 || u >= r.life) continue;
      if (u < r.up) { const x = u / r.up; lift += r.a * (way > 0 ? x * Math.sqrt(x) : x * (2 - x)); heat += r.hot * Math.min(1, 4 * x); lean += way; }
      else { const v = u - r.up, left = Math.exp(-v / r.ease), old = 1 - v / (r.life - r.up); lift += r.a * (r.keep + (1 - r.keep) * left) * old * old; heat += r.hot * Math.exp(-v / r.cool); lean -= way * .8 * left; }
    }
    // Everybody wants to be first, and everybody shows up when a curve sells out.
    if (c.curve) heat += .9 * Math.exp(-Math.max(0, t - c.created) / 45000) + (c.due ? 1.1 * Math.exp(-Math.abs(t - c.due) / 50000) : 0);
    M.lift = lift; M.heat = M.wild = Math.min(1.4, heat); M.lean = lean; M.hush = M.still = 1; M.sent = 0; if (c.orders) stir(c, t);
  }
  // Nobody touches a dead coin for seconds at a time.
  const holdOf = c => M.sent > .1 ? 1 : M.hush < .4 ? 5 : c.hold;

  /* ---------- commands ----------
   * From the control panel. run: move the price by the log ratio a over ms, then hold it there, let it fade, or take it back. order: one
   * large trade. crowd: how many people trade this coin from here on. reset: bring the coin back to where the market would have had it.
   * echo is the market's answer to an order of the player's own: it moves the price by the log ratio a over ms, and part of it stays.
   * They act from the next whole second on, so nothing that is already on the chart ever changes. */
  const COOL = 100000, SETTLE = 15000, restOf = o => Math.max(3000, .2 * o.ms), fallOf = o => Math.max(6000, .6 * o.ms);
  const lengthOf = o => { const all = o.type === 'run' && o.then === 'back' ? o.ms + restOf(o) + fallOf(o) : o.ms || 0; return o.stop ? Math.max(0, Math.min(all, o.stop - o.at)) : all; };
  function shape(o, u) { // how much of the move is in the price: 0 at the start, 1 at the target
    if (o.stop) u = Math.min(u, o.stop - o.at); if (u < o.ms) return smooth(u / o.ms); const over = u - o.ms; if (o.then === 'fade') return Math.exp(-over / Math.max(90000, 2.5 * o.ms));
    const z = o.then === 'back' ? Math.min(1, Math.max(0, over - restOf(o)) / fallOf(o)) : 0; return 1 - .94 * z * (2 - z);
  }
  const swell = (o, u) => u < o.ms ? smooth(u / o.ms) : o.keep + (1 - o.keep) * Math.exp(-(u - o.ms) / o.ease);
  // What the commands do to the crowd.
  function stir(c, t) {
    let heat = 0, lean = 0, crowd = 0, busy = 0; // busy: a command is moving the price right now
    // Large traders hold back when a target has just been reached, so nobody knocks the price off it while you are still looking.
    for (const o of c.orders) {
      const u = t - o.at, on = Math.min(1, u / 3000); if (u <= 0) break;
      if (o.type === 'crowd') crowd += (o.x - crowd) * Math.min(1, u / 4000);
      else if (o.type === 'order') { const x = .4 * on * Math.exp(-u / 30000); heat += x; busy = Math.max(busy, x); }
      else if (o.type === 'echo') { const x = o.w * on * Math.exp(-Math.max(0, u - o.ms) / 25000); if (x > .002) { heat += .9 * x; busy = Math.max(busy, x); lean += Math.sign(o.a) * 1.3 * x; } }
      else if (o.type === 'reset') { const left = 1 - Math.min(1, u / o.ms); if (left) busy = 1; crowd *= left; heat = heat * left + .7 * on * Math.exp(-Math.max(0, u - o.ms) / 30000); lean = lean * left + (left ? o.way * 1.3 : 0); }
      else { const way = Math.sign(o.a), done = u - lengthOf(o), up = u < o.ms, there = u - Math.min(o.ms, lengthOf(o)); if (there >= 0 && there < SETTLE) M.still = Math.min(M.still, .2 + .8 * there / SETTLE); if (done < 0) { busy = 1; heat += 1.25 * on; lean += way * (up ? 1.7 : u < o.ms + restOf(o) ? 0 : -1.7); } else { const x = Math.exp(-done / COOL); heat += 1.25 * x; lean -= way * .4 * x; } }
    }
    M.hush = 1 + Math.min(0, crowd); M.sent = M.hush < .4 ? busy : heat; const more = Math.max(0, crowd); M.wild = Math.min(1.7, M.wild * M.hush + .35 * heat + .6 * more); M.heat = Math.min(1.7, (M.heat + heat) * M.hush + more); M.lean += lean;
  }
  // How far they hold r from where the market would have it. d: the coin's own drift at t. While a run is on its way it has the coin to
  // itself, so a pump ends where it was sent even if the market was about to turn.
  function held(c, t, d) {
    let r = 0, taken = 0;
    for (const o of c.orders) {
      const u = t - o.at; if (u <= 0) break;
      if (o.type === 'order') r += o.r * (.6 + .4 * Math.exp(-u / 150000)); else if (o.type === 'echo') r += o.a / 2 * swell(o, u); else if (o.type === 'reset') r *= 1 - smooth(u / o.ms);
      else if (o.type === 'run') { const from = Math.max(o.at, taken), to = o.at + lengthOf(o); if (to > from) { if (t > from) r -= (t < to ? d : o.d1 ??= driftAt(c, to)) - (o.d0 ??= driftAt(c, from)); taken = to; } r += o.a / 2 * shape(o, u); }
    }
    return r;
  }

  // Busy spells and quiet spells, around an average of one.
  const gust = (c, t) => { const u = (noise(c.seed + 21, t / (4.5 * MIN)) + 1) / 2; return (.45 + 1.9 * u * u) * (1 + .3 * noise(c.seed + 22, t / 21000)); };
  // What the crowd does in one second: how many trade, the average trade as a share of one side of the pool, and the share that buys.
  // Little has been bought near the start of a launch curve, so little can be traded there.
  const C = { rate: 0, bite: 0, buys: .5 }, thin = (c, r) => c.curve ? Math.min(1, r / .07) : 1, most = (c, r) => c.curve ? Math.min(.3, .5 * r) : .3, zeal = (c, heat) => 1 + (c.curve ? .7 : 1.4) * heat;
  function crowd(c, t) {
    mood(c, t); const g = gust(c, t) * M.hush, age = t - c.created, rush = c.curve ? (4 + 5 * hash(c.seed, 66)) * Math.exp(-age / 38000) : 0, tired = c.curve && c.fate < 2 ? .25 + .75 * Math.exp(-age / (9 * MIN)) : 1;
    C.rate = 24 * (1 - Math.exp(-(c.pace * tired * (1 + 5.5 * M.heat) + rush) * g / 24)); C.bite = c.bite * zeal(c, M.heat); C.buys = Math.min(.86, Math.max(.14, .51 + .16 * M.lean + .07 * noise(c.seed + 33, t / 40000)));
  }

  // Large orders have their own clock, and come more often while a coin is hot. Each one jumps the price, then is traded away over the next minutes.
  // Some of them come from the coin's own creator. Most creators do it rarely, a few keep selling, and some never trade.
  const AFTER = 9 * MIN, RING = 64, creator = c => address(c.seed + 9), insider = c => c.sly ??= Math.max(0, hash(c.seed, 77) * .15 - .035);
  function orderOf(c, j) {
    const ring = c.ring ??= { tag: new Float64Array(RING).fill(-1), at: new Float64Array(RING), r: new Float64Array(RING), dev: new Uint8Array(RING) }, i = ((j % RING) + RING) % RING; if (ring.tag[i] === j) return i;
    const at = (j + .05 + .9 * hash(c.seed + 61, j)) * c.tide; let r = 0; ring.dev[i] = 0;
    if (at > c.created + 4000) {
      mood(c, at); const { heat, lean } = M;
      if (hash(c.seed + 65, j) < .4 + .5 * Math.min(1, heat)) { const h = hash(c.seed + 62, j), size = c.splash * (.22 + 1.2 * h * h * h + 2.4 * Math.pow(h, 16)) * .5 * (1 + .5 * heat) * (c.curve ? .55 : 1) * M.still; r = hash(c.seed + 63, j) < .54 + .16 * lean ? size : -size; ring.dev[i] = hash(c.seed + 88, j) < insider(c) ? 1 : 0; }
    }
    ring.tag[i] = j; ring.at[i] = at; ring.r[i] = r; return i;
  }
  function whales(c, t) {
    let r = 0; for (let j = Math.floor(t / c.tide), stop = j - Math.ceil(AFTER / c.tide); j > stop; j--) { const i = orderOf(c, j), { at, r: size } = c.ring, d = (t - at[i]) / AFTER; if (!size[i] || d <= 0 || d >= 1) continue; const fast = Math.max(0, 1 - d * 6); r += size[i] * .5 * ((1 - d) * (1 - d) + fast * fast); }
    return r;
  }
  const wave = (c, t) => { const s = c.seed; return .42 * noise(s, t / (2.7 * DAY)) + .2 * noise(s + 1, t / (15 * HOUR)) + .12 * noise(s + 2, t / (3.7 * HOUR)) + .07 * noise(s + 3, t / (55 * MIN)) + .042 * noise(s + 4, t / (13 * MIN)); };
  const ripple = (c, t, wild) => { const s = c.seed; return c.calm * c.wild * (1 + 3.2 * wild) * (.02 * noise(s + 5, t / (3.4 * MIN)) + .012 * noise(s + 6, t / 47000) + .0055 * noise(s + 7, t / 13000) + .003 * noise(s + 8, t / 4100)); };
  // Somebody always buys a little too high or sells a little too low, by about one trade.
  const jitter = (c, b, wild) => { const e = 2 * hash(c.seed + 9, b) - 1; return c.bite * zeal(c, wild) * (.55 * e + 1.5 * e * e * e * e * e); };
  // Bends a line towards a limit it can never reach.
  const under = (x, top, bend) => x > top - bend ? top - bend * Math.exp(1 - (x - top + 2 * bend) / bend) : x, over = (x, low, bend) => x < low + bend ? low + bend * Math.exp((x - low) / bend - 1) : x;

  // Where the market would have this coin at t, leaving out everything that comes and goes within minutes. lift: from the mood of that moment.
  function drift(c, t, lift) {
    if (!c.curve) { const age = (t - c.created) / HOUR, ramp = Math.log(Math.min(1, 4.1e-5 / c.base)) * Math.exp(-age / Math.max(2, (epoch - c.created) / HOUR / 9)); return (Math.log(c.base) + c.vol * (wave(c, t) - (c.zero ??= wave(c, epoch))) + ramp + lift) / 2; }
    // A launch: a rush in the first seconds, then as far up the curve as it was going to get.
    const a = (t - c.created) / 1000, h = k => hash(c.seed, k), rush = .006 + .03 * h(41) * h(41) + (.02 + .17 * h(42) * h(42)) * (1 - Math.exp(-a / 6)) * Math.exp(-a / (30 + 70 * h(43)));
    if (!c.due) return under(-Math.log(1 - Math.min(.9, rush + c.reach * (1 - Math.exp(-a / (150 + 600 * h(11)))) * (.9 + .16 * noise(c.seed, t / (5 * MIN)))) * SALE / TOK0) + lift / 2, 1.27, .07);
    // One that sells out, on the minute it is due. Then the first buyers take their money and it has to live on its own.
    const u = (t - c.created) / (c.due - c.created), x = -Math.log(1 - rush * SALE / TOK0); if (u < 1) return under(x + (TOP - x) * Math.pow(u, .7 + .8 * h(44)) + lift / 2 * (1 - u), 1.335, .085);
    const v = t - c.due; return TOP - (.08 + .45 * h(45)) * (1 - Math.exp(-v / ((4 + 30 * h(46)) * MIN))) + (c.vol * (wave(c, t) - (c.zero ??= wave(c, c.due))) + lift * Math.min(1, v / MIN)) / 2;
  }
  const driftAt = (c, t) => { mood(c, t); return drift(c, t, M.lift); }, lowest = (c, r) => c.curve ? over(r, 0, .012) : over(r, c.floor ??= Math.log(Math.sqrt(c.base) * c.share / 2), .1);

  // The path at the start of second b, as r. For a pool that is half the log of the price, for a launch the log of how much of its curve is left.
  function path(c, b) {
    const memo = c.path ??= { tag: new Float64Array(16).fill(-1), r: new Float64Array(16) }, m = b & 15; if (memo.tag[m] === b) return memo.r[m];
    if (c.orders) mood(c, b * BEAT); const hold = c.orders ? holdOf(c) : c.hold, q = hold > 1 ? Math.floor(b / hold) * hold : b, t = Math.max(c.created, q * BEAT), mine = c.orders && t > c.orders[0].at; if (!c.orders || q !== b) mood(c, t); const { wild } = M, d = drift(c, t, M.lift), small = ripple(c, t, wild) / 2 + jitter(c, q, wild) + whales(c, t), level = d + (mine ? held(c, t, d) : 0);
    const r = lowest(c, c.curve ? level + small * Math.min(1, Math.max(0, level) / .07) : level + small);
    memo.tag[m] = b; memo.r[m] = r; return r;
  }

  // Launches are priced in SOL. What SOL is worth is looked up every ten seconds, so a launch nobody trades stands still in between.
  let solAt = -1, solIs = 0; const solNow = t => { const k = Math.floor(t / 10000); if (k !== solAt) { solAt = k; solIs = solPrice(k * 10000); } return solIs; };
  const priceOf = (c, r, t) => c.curve ? K / (TOK0 * TOK0) * Math.exp(2 * r) * solNow(t) : Math.exp(2 * r);
  // Dollars on one side of the pool. In a pool that follows x*y=k this grows with the root of the price, not with the price.
  const sideOf = (c, r, t) => c.curve ? K / TOK0 * Math.exp(r) * solNow(t) : Math.exp(r) * (c.deep ??= Math.sqrt(c.base) * 1e9 * c.share / 2);
  // A launch graduates the moment its curve is sold out, and is a normal pool from then on. Most never do, unless somebody pumps them.
  function sold(c) {
    if (now() >= c.grad) return true; if (!c.orders) return false; const last = Math.floor(now() / BEAT);
    for (let b = c.checked ?? Math.floor(c.orders[0].at / BEAT); b <= last; b++) { c.checked = b; if (path(c, b) >= TOP) { c.grad = b * BEAT; return true; } } return false;
  }

  // The trades of one second, from path r0 to r1: when each one lands, and how far it moves r. Kept in shared arrays, because a chart asks for thousands of these.
  const MOST = 128, AT = new Float64Array(MOST), STEP = new Float64Array(MOST), WHO = new Uint8Array(MOST); // WHO: 0 anybody, 1 a large trader, 2 the creator, 3 the control panel
  function deal(c, b, r0, r1) {
    const t0 = b * BEAT; crowd(c, t0 + BEAT / 2); let n = Math.min(40, Math.floor(C.rate + hash(c.seed + 60, b))), need = r1 - r0, up = 0, down = 0, top = 0, extra = null;
    const large = (at, r, who) => { if (c.curve) r = Math.max(.003 - r0, r); (extra ??= []).push([at, r, who]); need -= r; }, i = orderOf(c, Math.floor(t0 / c.tide)), { at: when, r: size, dev } = c.ring;
    if (size[i] && when[i] >= t0 && when[i] < t0 + BEAT) large(when[i], size[i] * thin(c, r0), 1 + dev[i]);
    if (c.orders) for (const o of c.orders) if (o.type === 'order' && o.at >= t0 && o.at < t0 + BEAT && (extra?.length || 0) < 80) large(o.at, o.r, 3);
    if (!n && Math.abs(need) > 1e-9) n = 1;
    for (let i = 0; i < n; i++) {
      const id = Math.imul(b, 41) + i, h = hash(c.seed + 62, id), z = Math.pow(h / (1.0005 - h), .66) + .04, buy = hash(c.seed + 63, id) < C.buys;
      AT[i] = t0 + (i + .1 + .8 * hash(c.seed + 64, id)) / n * BEAT; STEP[i] = buy ? z : -z; WHO[i] = 0; if (buy) up += z; else down += z; if (z > Math.abs(STEP[top])) top = i;
    }
    if (n === 1 && Math.abs(need) < 1e-9) n = 0; // a single trade cannot leave the price where it was
    if (n) {
      // Somebody has to trade the way the price goes, and against it. If nobody does, the largest one changes sides.
      if (need > 0 ? !up : need < 0 ? !down : !up || !down) { const z = Math.abs(STEP[top]); STEP[top] = up ? -z : z; if (up) { up -= z; down += z; } else { down -= z; up += z; } }
      const spell = .35 + 1.95 * Math.pow(hash(c.seed + 67, b), 2), turn = Math.max(Math.min(most(c, r0), n * C.bite * thin(c, r0) * spell), Math.abs(need) * (n > 2 ? 1.35 : 1.02));
      const lift = up < 1e-9 ? 0 : down < 1e-9 ? need / up : (turn + need) / 2 / up, drop = down < 1e-9 ? 0 : up < 1e-9 ? -need / down : (turn - need) / 2 / down;
      for (let i = 0; i < n; i++) STEP[i] *= STEP[i] > 0 ? lift : drop;
    }
    if (extra) for (const [at, r, who] of extra) { let i = n++; while (i > 0 && AT[i - 1] > at) { AT[i] = AT[i - 1]; STEP[i] = STEP[i - 1]; WHO[i] = WHO[i - 1]; i--; } AT[i] = at; STEP[i] = r; WHO[i] = who; }
    return n;
  }
  // r right after the last trade before t.
  function rootAt(c, t) { t = Math.max(c.created, t); const b = Math.floor(t / BEAT), r0 = path(c, b), n = deal(c, b, r0, path(c, b + 1)); let r = r0; for (let i = 0; i < n && AT[i] <= t; i++) r += STEP[i]; return r; }
  // Trade by trade from one moment to another: where r went, dollars, trades and how much of it was bought.
  function tally(c, from, to) {
    const end = Math.ceil(to / BEAT); let r = path(c, Math.floor(from / BEAT)), open = null, hi = r, lo = r, usd = 0, n = 0, up = 0, bought = 0;
    for (let b = Math.floor(from / BEAT); b < end; b++) {
      r = path(c, b); const m = deal(c, b, r, path(c, b + 1)), side = sideOf(c, 0, b * BEAT);
      for (let i = 0; i < m && AT[i] <= to; i++) {
        const step = STEP[i], was = r; r += step; if (AT[i] <= from) continue; if (open === null) open = hi = lo = was;
        const paid = side * Math.exp(was) * Math.abs(Math.expm1(step)); usd += paid; n++; if (step > 0) { up++; bought += paid; } if (r > hi) hi = r; if (r < lo) lo = r;
      }
    }
    if (open === null) open = hi = lo = r; return { open, hi, lo, close: r, usd, n, up, bought };
  }
  const progress = (c, t) => Math.min(1, Math.max(0, (1 - Math.exp(-rootAt(c, t))) * TOK0 / SALE));
  const priceAt = (c, t) => t < c.created ? null : priceOf(c, rootAt(c, t), t);

  // Everybody who trades. The first few are the ones who place the large orders.
  const crowdOf = i => wallets[i] ??= address(5000 + i);
  // Why somebody made this trade: because of an order of the player's. echoes: the ones that may still be answered.
  const REPLY = { buy: { with: 'copied', against: 'soldinto' }, sell: { with: 'panic', against: 'dip' }, call: { with: 'tailed' } }, TAIL = 5000;
  function replyTo(c, echoes, at, buy, id) { for (let i = echoes.length - 1; i >= 0; i--) { const o = echoes[i]; if (at >= o.at && at < o.at + o.ms + TAIL && (o.a > 0) === buy && REPLY[o.side]?.[o.kind] && hash(c.seed + 71, id) < o.p) return o; } return null; }
  // Trades after one moment and up to another, oldest first. If there are too many, the newest ones.
  function tradesOf(c, from, to, limit = 3000) {
    const parts = [], echoes = c.orders?.filter(o => o.type === 'echo' && o.at < to && o.at + o.ms + TAIL > from) || []; let count = 0;
    for (let b = Math.floor(to / BEAT), first = Math.floor(Math.max(from, c.created) / BEAT); b >= first && count < limit; b--) {
      const r0 = path(c, b), n = deal(c, b, r0, path(c, b + 1)), part = []; let r = r0;
      for (let i = 0; i < n && AT[i] <= to; i++) {
        const at = AT[i], step = STEP[i], was = r; r += step; if (at <= from || at <= c.created) continue; const usd = sideOf(c, was, at) * Math.abs(Math.expm1(step)), price = priceOf(c, r, at), h = hash(c.seed + 8, Math.imul(b, 41) + i);
        part.push({ k: b * 128 + i, at, side: step >= 0 ? 'buy' : 'sell', usd, price, tokens: usd / Math.sqrt(priceOf(c, was, at) * price), wallet: WHO[i] === 2 ? creator(c) : crowdOf(Math.floor(WHO[i] ? h * 7 : 7 + Math.pow(h, 1.5) * 700)) });
        if (echoes.length && !WHO[i]) { const o = replyTo(c, echoes, at, step >= 0, Math.imul(b, 41) + i); if (o) Object.assign(part.at(-1), { why: REPLY[o.side][o.kind], to: o.at }); }
      }
      parts.push(part); count += part.length;
    }
    const all = parts.reverse().flat(); return all.length > limit ? all.slice(-limit) : all;
  }
  // The creator's own trades since a moment, however long ago.
  function creatorTrades(c, from) {
    const out = [], end = now(), last = Math.floor(end / c.tide);
    for (let j = Math.max(Math.floor(Math.max(from, c.created) / c.tide), last - 9000); j <= last; j++) { if (hash(c.seed + 88, j) >= insider(c)) continue; const i = orderOf(c, j), { at, r, dev } = c.ring, when = at[i]; if (!r[i] || !dev[i] || when > end || when < from) continue; const t = tradesOf(c, when - 1, Math.min(end, when + 1)).find(x => x.wallet === creator(c)); if (t) out.push(t); }
    return out;
  }
  // The highest price in the coin's life, from a sample of it. A chart that shows more detail may still find a slightly higher one.
  function peak(c) { const t = now(), age = t - c.created; if (!c.top || t > c.top.at + (c.orders ? 5000 : MIN)) { let p = c.top?.p || 0; for (const b of candles(c, Math.max(MIN, Math.ceil(age / 160 / MIN) * MIN), c.top ? 3 : 170)) p = Math.max(p, b[2]); c.top = { at: t, p }; } return c.top.p; }
  const capAt = (c, t) => priceAt(c, t) * 1e9;

  /* ---------- totals ----------
   * Dollars, trades and buys in the window that ends at t, added up from fixed points in time. So the past never changes its mind, and a
   * total grows as fast as people trade. The first minutes of a coin are nothing like the rest, so those are counted closely, and so is
   * everything the control panel stirred up. */
  // Trades a second, once the ones that would have changed nothing are left out.
  const countOf = (rate, hold) => rate >= 2 ? rate : hold === 1 ? Math.max(1, rate) : rate < 1 ? 1 / hold : 2 * (rate - 1) + (2 - rate) / hold;
  const whaleShare = c => (.4 + .5 * Math.min(1, M.heat)) * c.splash * .33 * (1 + .5 * M.heat) * (c.curve ? .5 : 1) / c.tide * BEAT;
  function flowAt(c, step, j) { // per millisecond, around the moment j * step
    const memo = c.rates ??= new Map(), id = step * 1e9 + j, had = memo.get(id); if (had) return had; const u = j * step; if (memo.size > 1600) memo.clear(); let x = [0, 0, 0];
    if (u > c.created) { crowd(c, u); const { bite, buys } = C, rate = countOf(C.rate, holdOf(c)), big = whaleShare(c), r = c.orders ? path(c, Math.floor(u / BEAT)) : lowest(c, drift(c, u, M.lift)), known = .5 + (buys - .5) * Math.min(1, Math.max(.15, (rate - 1) / 3)); x = [(Math.min(most(c, r), rate * bite) + big) * thin(c, r) * sideOf(c, r, u) / BEAT, rate / BEAT, rate * known / BEAT]; }
    memo.set(id, x); return x;
  }
  function window(c, t, w) {
    const out = [0, 0, 0], add = (x, k) => { out[0] += x[0] * k; out[1] += x[1] * k; out[2] += x[2] * k; };
    const grid = (step, from, to) => { for (let j = Math.round(from / step); (j - .5) * step < to; j++) { const k = Math.min(to, (j + .5) * step) - Math.max(from, (j - .5) * step); if (k > 0) add(flowAt(c, step, j), k); } };
    if (c.created <= t - w) { grid(w <= 5 * MIN ? 20000 : 3 * MIN, t - w, t); return out; }
    const age = t - c.created, dawn = Math.min(age, 6 * MIN), first = age > 40000 ? c.opening ??= tally(c, c.created, c.created + 40000) : tally(c, c.created, t); add([first.usd, first.n, first.up], 1);
    if (dawn > 40000) grid(10000, c.created + 40000, c.created + dawn); if (age > dawn) grid(MIN, c.created + dawn, Math.min(t, c.created + HOUR)); if (age > HOUR) grid(3 * MIN, c.created + HOUR, t); return out;
  }
  // The same coin if nobody had touched the control panel.
  const alone = c => c.twin ??= Object.assign(Object.create(c), { orders: null, path: null, ring: null, rates: null, twin: null, opening: null, sums: null, bars: null });
  const around = (c, from, to) => { const x = [0, 1, 2].map(i => flowAt(c, 20000, Math.floor(from / MIN) * 3 + i)); return [0, 1, 2].map(k => (x[0][k] + x[1][k] + x[2][k]) / 3 * (to - from)); };
  function stirred(c, m, end) { // what the commands added to minute m, up to end
    const memo = c.more ??= new Map(), had = memo.get(m); if (had) return had; const from = m * MIN, to = Math.min(from + MIN, end), twin = alone(c);
    // Around a command every trade is counted, in the coin and in the one nobody touched. Nothing counts before it has happened.
    const close = c.orders.some(o => o.at < from + MIN && (o.type === 'crowd' ? o.at >= from : o.at + lengthOf(o) + MIN > from)), sum = x => { if (!close) return around(x, from, to); const { usd, n, up } = tally(x, from, to); return [usd, n, up]; };
    const calm = sum(twin), x = sum(c).map((v, i) => v - calm[i]); if (from + MIN <= end) memo.set(m, x); return x;
  }
  function totals(c, t, w) {
    t = Math.floor(t / BEAT) * BEAT; const memo = c.sums?.t === t ? c.sums : c.sums = { t }; if (memo[w]) return memo[w]; if (!c.orders) return memo[w] = window(c, t, w);
    const out = window(alone(c), t, w), from = Math.max(c.orders[0].at, t - w); for (let m = Math.floor(from / MIN); m * MIN < t; m++) { const x = stirred(c, m, t), k = m * MIN < t - w ? 1 - (t - w - m * MIN) / MIN : 1; for (let i = 0; i < 3; i++) out[i] += x[i] * k; } return memo[w] = out.map(v => Math.max(0, v));
  }
  const span = (c, t, w) => { const from = Math.max(c.created, t - w), r0 = rootAt(c, from), p0 = priceOf(c, r0, from), r1 = rootAt(c, t), change = (priceOf(c, r1, t) / p0 - 1) * 100, [vol, count, up] = totals(c, t, w), n = Math.round(count), buys = Math.min(n, Math.round(up)); return { vol, change, buys, sells: n - buys, net: Math.max(-.95 * vol, Math.min(.95 * vol, sideOf(c, r1, t) - sideOf(c, r0, t))) }; };

  /* ---------- the control panel ---------- */
  const CEILING = 1e11, box = (c, r, t) => Math.min(Math.log(CEILING / 1e9 / priceOf(c, 0, t)) / 2, Math.max(c.curve ? .008 : (c.floor ??= Math.log(Math.sqrt(c.base) * c.share / 2)) + .12, r)); // no coin is worth more than a hundred billion, and nobody can sell more than there is
  // What it would take: x is the price asked for, as a multiple of the price now.
  function plan(pool, x) { const c = byPool(pool); if (!c) return null; const t = now(), r = rootAt(c, t), to = box(c, r + Math.log(x) / 2, t), side = sideOf(c, r, t); return { price: priceOf(c, r, t), target: priceOf(c, to, t), x: Math.exp(2 * (to - r)), usd: Math.abs(sideOf(c, to, t) - side), side, short: Math.abs(to - r - Math.log(x) / 2) > .02, graduates: c.curve && !sold(c) && to >= TOP }; }
  // Everything worked out for moments after `at` is out of date.
  function forget(c, at) { const b = Math.ceil(at / BEAT); if (c.path) c.path.tag.forEach((x, i) => { if (x >= b) c.path.tag[i] = -1; }); if (c.ring) c.ring.at.forEach((x, i) => { if (x > at) c.ring.tag[i] = -1; }); c.rates = c.sums = null; for (const m of c.more?.keys() || []) if ((m + 1) * MIN > at) c.more.delete(m); for (const id of c.bars?.keys() || []) { const [size, t0] = id.split(':').map(Number); if (t0 + size > at) c.bars.delete(id); } for (const o of c.orders || []) delete o.d0, delete o.d1; }
  function send(pool, { type, x, ms, then, usd, side }) {
    const c = byPool(pool); if (!c) return null; const t = now(), at = (Math.floor(t / BEAT) + 1) * BEAT, r = rootAt(c, t), list = (c.orders || []).slice(); let o;
    const halt = all => list.forEach((y, i) => { if (y.type === 'run' && !y.stop && (all && y.then === 'fade' || y.at + lengthOf(y) > at)) list[i] = { ...y, stop: Math.max(at, y.at) }; });
    if (type === 'run') { const goal = box(c, r + Math.log(x) / 2, t); if (Math.abs(goal - r) < .002) return null; halt(true); o = { type, at, a: 2 * (goal - r), x: Math.exp(2 * (goal - r)), ms, then, to: priceOf(c, goal, t) };
      // Small trades never stop, so work out where they would leave the price at the end, and aim off by as much.
      let low = o.a - 2, high = o.a + 2; for (let i = 0; i < 13; i++) { steerWith(c, [...list, o], at); const miss = path(c, Math.ceil((at + ms) / BEAT)) - goal; if (Math.abs(miss) < .001) break; if (miss > 0) high = o.a; else low = o.a; o.a = (low + high) / 2; } }
    else if (type === 'order') { const deep = sideOf(c, r, t), jump = side === 'buy' ? Math.log1p(usd / deep) : box(c, r + Math.log(Math.max(1e-9, 1 - usd / deep)), t) - r; if (Math.abs(jump) < 1e-9) return null; o = { type, at: at + 40 + 20 * list.filter(y => y.type === 'order' && y.at >= at && y.at < at + BEAT).length % 900, r: jump }; }
    else if (type === 'crowd') o = { type, at, x };
    else if (type === 'stop') { halt(); if (!list.some(y => y.stop === at)) return null; }
    else if (type === 'reset') { if (!list.length) return null; const away = held(c, t, driftAt(c, t)); halt(); o = { type, at, ms: Math.round(Math.min(30000, 8000 + 9000 * Math.abs(away))), way: -Math.sign(away) }; }
    if (o) list.push(o); list.sort((a, b) => a.at - b.at); steerWith(c, list, at); return o || { type, at };
  }
  // The market's answer to an order of the player's own. The larger it is for this pool, the more people see it. They go along with it,
  // trade against it or shrug, depending on the mood, on luck, and on how often the player has just done the same. The likelier it is
  // that they go along, the harder it hits when they do not, so on average the price ends up where it was and this is no way to make
  // money. fans: 0 to 1, how many follow the player. call: the player only told them about the coin.
  const NOTICED = .004, LOUD = .05, ECHOES = 60;
  function react(pool, { side, usd = 0, fans = 0, call = false }) {
    const c = byPool(pool); if (!c) return null; const t = now(), r = rootAt(c, t), deep = sideOf(c, r, t), share = usd / deep; if (!call && !(share >= NOTICED)) return null;
    const list = (c.orders || []).slice(), key = Math.round(t / 40), h = k => hash(c.seed + 1300 + k, key), way = call || side === 'buy' ? 1 : -1, kindOf = call ? 'call' : side, again = list.filter(o => o.type === 'echo' && o.side === kindOf && t - o.at < 4 * MIN).length;
    mood(c, t); const pull = Math.max(-1, Math.min(1, way * M.lean)), hot = Math.min(1, M.heat), along = call ? 1 : Math.max(.15, Math.min(.66, .44 + .12 * pull + .05 * hot + .1 * fans - .09 * again)), against = Math.max(.2, Math.min(.6, .33 - .07 * pull + .07 * again));
    const loud = Math.min(1, share / LOUD), sure = call ? 1 : (1 - Math.max(0, 1 - along - against) * (1 - loud)) / (along + against); // the bigger the order, the fewer people miss it
    const x = h(0), kind = x < along * sure ? 'with' : x < (along + against) * sure ? 'against' : 'calm', size = (call ? (.04 + .42 * fans) * Math.min(1, Math.pow(4e4 / deep, .35)) : Math.min(1.1, Math.pow(2 * Math.log1p(share), .8)) * (1 + .35 * fans)) * Math.pow(.62, again) * (.7 + .6 * h(1));
    const push = .5 * size, fair = way > 0 ? -Math.log1p(-Math.min(.75, along / against * Math.expm1(push))) : Math.log1p(-along / against * Math.expm1(-push));
    const a = 2 * (box(c, r + way * (kind === 'with' ? push : kind === 'against' ? -fair : .1 * size * (h(2) - .5)) / 2, t) - r), ms = Math.round((14000 + 24000 * h(3)) * (1 - .35 * hot)), taken = new Set(list.filter(o => o.type === 'echo').map(o => o.at)); let at = (Math.floor(t / BEAT) + 2 + Math.floor(2 * h(4))) * BEAT; while (taken.has(at)) at += BEAT; // its start is also its name
    const o = { type: 'echo', at, a, ms, keep: +(.3 + .4 * h(5)).toFixed(3), ease: Math.round(60000 + 140000 * h(6)), w: +(kind === 'calm' ? .12 : Math.min(1, .3 + size)).toFixed(3), p: 0, side: kindOf, kind };
    const old = list.filter(y => y.type === 'echo'); if (old.length >= ECHOES) list.splice(list.indexOf(old[0]), 1); list.push(o); list.sort((y, z) => y.at - z.at); steerWith(c, list, at);
    // How many of the trades that go this way are an answer: enough to have moved the price, and no more than that.
    if (kind !== 'calm') { crowd(c, at + ms * .6); const need = Math.abs(a) / 2, turn = Math.max(1.35 * need, C.rate * C.bite * thin(c, r) * ms / BEAT); o.p = +Math.max(.1, Math.min(.85, 2 * need / (turn + need))).toFixed(3); }
    return { ...o };
  }
  // What an answer has come to so far: who joined in, for how much, and what the price did.
  function echo(pool, at) {
    const c = byPool(pool), o = c?.orders?.find(y => y.type === 'echo' && y.at === at); if (!o) return null; const t = now(), end = Math.min(t, o.at + o.ms + TAIL), list = end > o.at ? tradesOf(c, o.at, end, 6000).filter(x => x.to === o.at) : [];
    return { side: o.side, kind: o.kind, at: o.at, why: REPLY[o.side]?.[o.kind] || null, trades: list.length, usd: list.reduce((n, x) => n + x.usd, 0), wallets: [...new Set(list.slice(-24).reverse().map(x => x.wallet))].slice(0, 5), people: new Set(list.map(x => x.wallet)).size, moved: end > o.at ? Math.expm1(o.a * swell(o, Math.min(end - o.at, o.ms))) * 100 : 0, // what they alone did to the price
      left: Math.max(0, o.at + o.ms - t), over: t >= o.at + o.ms + TAIL };
  }
  function steerWith(c, list, at) { c.orders = list.length ? list : null; forget(c, at); }
  // What the commands are doing to a coin right now.
  function status(pool) {
    const c = byPool(pool), t = now(); if (!c?.orders) return null; let crowd = 0; const runs = []; for (const o of c.orders) { if (o.type === 'crowd') crowd = o.x; if (o.type === 'reset') crowd = 0; if (o.type === 'echo') continue; const all = lengthOf(o), u = t - o.at; if (all && u < all) runs.push({ type: o.type, at: o.at, up: o.a > 0, x: o.x, to: o.to, then: o.then, phase: o.type === 'reset' ? 'reset' : u < o.ms ? 'run' : u < o.ms + restOf(o) ? 'rest' : 'back', done: Math.max(0, u / all), left: all - Math.max(0, u) }); }
    return { away: Math.exp(2 * held(c, t, driftAt(c, t))), crowd, runs, mine: c.orders.some(o => o.type !== 'echo') };
  }
  // What happened since a moment: every trade counted.
  function story(pool, from) { const c = byPool(pool); if (!c) return null; const t = now(), s = tally(c, Math.max(c.created, from, t - HOUR), t), p = r => priceOf(c, r, t); return { from: p(s.open), high: p(s.hi), low: p(s.lo), price: p(s.close), trades: s.n, buys: s.up, sells: s.n - s.up, bought: s.bought, sold: s.usd - s.bought }; }
  // Commands outlive the page: hand them out as plain data, and take them back.
  const saveAll = () => Object.fromEntries([...new Set([...saved.keys(), ...[...coins.values()].filter(c => c.orders).map(c => c.mint)])].map(m => [m, (coins.has(m) ? coins.get(m).orders : saved.get(m)) || []]).filter(x => x[1].length).map(([m, l]) => [m, l.map(({ d0, d1, ...o }) => o)]));
  function loadAll(all) { const t = now(); for (const [mint, list] of Object.entries(all || {})) { if (!Array.isArray(list)) continue; const good = list.filter(o => o && Number.isFinite(o.at) && ['run', 'order', 'crowd', 'reset', 'echo'].includes(o.type) && ['a', 'r', 'x', 'to', 'ms', 'way', 'stop', 'keep', 'ease', 'w', 'p'].every(k => o[k] === undefined || Number.isFinite(o[k])) && (!['run', 'reset', 'echo'].includes(o.type) || o.ms > 0) && (o.type !== 'echo' || o.ease > 0 && Number.isFinite(o.a + o.keep + o.w + o.p))).map(o => ({ ...o })).sort((a, b) => a.at - b.at); saved.set(mint, good); const c = coins.get(mint); if (c) steerWith(c, good, Math.min(t - 2000, ...good.map(o => o.at).filter(at => at > t - 10000))); } for (const c of coins.values()) if (c.orders && !(all || {})[c.mint]) { saved.delete(c.mint); steerWith(c, [], t - 2000); } }

  const W = { m5: 5 * MIN, h1: HOUR, h6: 6 * HOUR, h24: DAY };
  const holdersAt = (c, t) => !c.curve ? c.holders + Math.round(12 * noise(c.seed + 30, t / HOUR)) : Math.max(1, Math.round((4 + progress(c, t) * 620 * (.7 + hash(c.seed, 12) * .6)) * (1 + .8 * (1 - Math.exp(-Math.max(0, t - c.grad) / (40 * MIN))))));

  function dexPair(c, t = now()) {
    const price = priceAt(c, t), tf = {}; for (const k in W) tf[k] = span(c, t, W[k]);
    const map = f => Object.fromEntries(Object.keys(W).map(k => [k, f(tf[k])])), out = {
      chainId: 'solana', dexId: c.dex, url: 'https://dexscreener.com/solana/' + c.pool.toLowerCase(), pairAddress: c.pool, baseToken: { address: c.mint, name: c.name, symbol: c.symbol }, quoteToken: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL' },
      priceNative: String(price / solPrice(t)), priceUsd: String(price), txns: map(x => ({ buys: x.buys, sells: x.sells })), volume: map(x => +x.vol.toFixed(2)), priceChange: map(x => +x.change.toFixed(2)), fdv: price * 1e9, marketCap: price * 1e9, pairCreatedAt: Math.floor(c.created)
    };
    if (!c.curve || sold(c)) { const side = sideOf(c, rootAt(c, t), t); out.liquidity = { usd: 2 * side, base: side / price, quote: side / solPrice(t) }; }
    if (c.paid) out.info = { imageUrl: pictures ? 'https://cdn.dexscreener.com/cms/images/' + c.mint.slice(0, 12) : null, websites: [{ label: 'Website', url: 'https://example.com/' + c.symbol.toLowerCase() }], socials: [{ type: 'twitter', url: 'https://x.com/search?q=%24' + c.symbol }, { type: 'telegram', url: 'https://t.me/s/' + c.symbol.toLowerCase() }] };
    if (c.boosts) out.boosts = { active: c.boosts };
    return out;
  }
  const solPair = t => ({ chainId: 'solana', dexId: 'orca', pairAddress: address(77), baseToken: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL' }, quoteToken: { address: USDC, name: 'USD Coin', symbol: 'USDC' }, priceNative: String(solPrice(t)), priceUsd: String(solPrice(t)), txns: {}, volume: { h24: 9e8 }, priceChange: { h24: +((solPrice(t) / solPrice(t - DAY) - 1) * 100).toFixed(2) }, liquidity: { usd: 3.4e7, base: 1.7e5, quote: 1.7e7 }, fdv: 5e10, marketCap: 5e10, pairCreatedAt: 1.6e12 });
  function geckoPool(c, t = now()) {
    const price = priceAt(c, t), tf = {}; for (const k in W) tf[k] = span(c, t, W[k]);
    const map = f => Object.fromEntries(Object.keys(W).map(k => [k, f(tf[k])]));
    return { id: 'solana_' + c.pool, type: 'pool', attributes: { address: c.pool, name: c.symbol + ' / SOL', pool_created_at: new Date(c.created).toISOString(), base_token_price_usd: String(price), base_token_price_native_currency: String(price / solPrice(t)), base_token_price_quote_token: String(price / solPrice(t)), fdv_usd: String(price * 1e9), market_cap_usd: null, reserve_in_usd: String(2 * sideOf(c, rootAt(c, t), t)), price_change_percentage: map(x => x.change.toFixed(2)), volume_usd: map(x => x.vol.toFixed(2)), transactions: map(x => ({ buys: x.buys, sells: x.sells, buyers: Math.ceil(x.buys * .7), sellers: Math.ceil(x.sells * .7) })) },
      relationships: { base_token: { data: { id: 'solana_' + c.mint, type: 'token' } }, quote_token: { data: { id: 'solana_' + WSOL, type: 'token' } }, dex: { data: { id: c.dex === 'pumpfun' ? 'pump-fun' : c.dex, type: 'dex' } } } };
  }
  const geckoList = list => ({ data: list.map(c => geckoPool(c)), included: [{ id: 'solana_' + WSOL, type: 'token', attributes: { address: WSOL, name: 'Wrapped SOL', symbol: 'SOL', image_url: null } }, ...list.map(c => ({ id: 'solana_' + c.mint, type: 'token', attributes: { address: c.mint, name: c.name, symbol: c.symbol, decimals: 6, image_url: 'missing.png' } }))] });
  function jupToken(c, t = now()) {
    const s = w => { const x = span(c, t, w); return { priceChange: x.change, buyVolume: (x.vol + x.net) / 2, sellVolume: (x.vol - x.net) / 2, numBuys: x.buys, numSells: x.sells, numTraders: Math.ceil((x.buys + x.sells) * .55), holderChange: +(noise(c.seed + 40, t / w) * 3).toFixed(2) }; }, price = priceAt(c, t);
    return { id: c.mint, name: c.name, symbol: c.symbol, icon: null, decimals: 6, circSupply: 1e9, totalSupply: 1e9, dev: creator(c), launchpad: /pump$/.test(c.mint) ? 'pump.fun' : undefined, firstPool: { id: c.pool, createdAt: new Date(c.created).toISOString() }, holderCount: holdersAt(c, t), audit: { mintAuthorityDisabled: !c.mintOn, freezeAuthorityDisabled: !c.freezeOn, topHoldersPercentage: c.top10, devBalancePercentage: c.dev, devMints: 1 + Math.floor(hash(c.seed, 14) * 9), devMigrations: Math.floor(hash(c.seed, 15) * 3) }, organicScore: +(hash(c.seed, 16) * 90).toFixed(1), organicScoreLabel: hash(c.seed, 16) > .6 ? 'high' : hash(c.seed, 16) > .3 ? 'medium' : 'low', isVerified: false, usdPrice: price, mcap: price * 1e9, fdv: price * 1e9, liquidity: c.stage === 'pool' ? 2 * sideOf(c, rootAt(c, t), t) : null, stats5m: s(W.m5), stats1h: s(W.h1), stats6h: s(W.h6), stats24h: s(W.h24) };
  }
  // Candles of any length, newest first. Recent ones are built from every single trade, older ones from points along the path. A finished candle never changes, so it is only worked out once.
  function candles(c, size, limit, before = null) {
    const end = before ?? now(), last = Math.floor((end - (before ? 1 : 0)) / size) * size, out = [], memo = c.bars ??= new Map(); let budget = 4500; if (memo.size > 3000) memo.clear(); // budget: seconds worked out trade by trade
    for (let i = 0; out.length < limit && i < limit * 6; i++) {
      const t0 = last - i * size, from = Math.max(t0, c.created), to = Math.min(t0 + size, now()), p = r => priceOf(c, r, to), id = size + ':' + t0, had = memo.get(id); if (to <= c.created) break; if (had) { if (had.length) out.push(had); continue; } let bar = [];
      if (to - from <= budget * BEAT) {
        budget -= (to - from) / BEAT; const x = tally(c, from, to); if (x.n || size >= MIN) bar = [t0 / 1000, priceOf(c, x.open, from), p(x.hi), p(x.lo), p(x.close), x.usd]; // no candle if nobody traded in a few seconds
      } else {
        const open = rootAt(c, from), close = rootAt(c, to), tops = [...runsOf(c, to).map(x => x.at + x.up), ...(c.orders || []).flatMap(o => [o.at, o.at + (o.ms || 1000), o.at + lengthOf(o) + 1000])].filter(x => x > from && x < to), at = Array.from({ length: 14 }, (_, j) => from + (j + 1) / 15 * (to - from)), sum = [0, 0, 0]; let hi = Math.max(open, close), lo = Math.min(open, close);
        for (const x of [...tops, ...at]) { const r = path(c, Math.floor(x / BEAT)); crowd(c, x); const w = .45 * C.rate * C.bite; if (r + w > hi) hi = r + w; if (r - w < lo) lo = r - w; }
        const quiet = c.orders ? alone(c) : c; for (let j = 0; j < 4; j++) sum[0] += flowAt(quiet, size / 4, Math.floor(from / (size / 4)) + j)[0] * (to - from) / 4;
        if (c.orders) for (let m = Math.max(Math.floor(from / MIN), Math.floor(c.orders[0].at / MIN)); m * MIN < to; m++) sum[0] += stirred(c, m, Math.max(to, Math.min(now(), (m + 1) * MIN)))[0];
        bar = [t0 / 1000, priceOf(c, open, from), p(hi), p(lo), p(close), Math.max(0, sum[0])];
      }
      if (t0 + size <= now()) memo.set(id, bar); if (bar.length) out.push(bar);
    }
    return out;
  }
  const UNIT = { minute: MIN, hour: HOUR, day: DAY };
  function tape(c, count = 300) {
    const sign = k => address(c.seed + k % 1e6) + address(c.seed + 1 + k % 1e6).slice(0, 43);
    return tradesOf(c, 0, now(), count).reverse().map(t => { const buy = t.side === 'buy', native = solPrice(t.at); return { id: 'solana_' + t.k, type: 'trade', attributes: { tx_hash: sign(t.k), tx_from_address: t.wallet, kind: t.side, volume_in_usd: t.usd.toFixed(4), from_token_amount: String(buy ? t.usd / native : t.tokens), to_token_amount: String(buy ? t.tokens : t.usd / native), price_from_in_usd: String(buy ? native : t.price), price_to_in_usd: String(buy ? t.price : native), block_timestamp: new Date(t.at).toISOString() } }; });
  }
  // For the callers: the pumps that began in a stretch of time, the launch that opened around a moment, and the highest price in between.
  const pumped = new Map();
  function pumps(from, to) { const out = []; for (let i = Math.floor(from / TURN); i * TURN < to; i++) { let list = pumped.get(i); if (!list) { list = []; for (let lane = 0; lane < LANES; lane++) { const h = k => hash(lane * 9973 + 701 + k, i), c = old[Math.floor(Math.pow(h(0), .85) * ESTABLISHED.length)]; if (c) { const r = makeRun(c, (i + .5 * h(1)) * TURN, TURN, h); if (r.a > 0) list.push({ c, at: r.at, a: r.a, up: r.up }); } } pumped.set(i, list); if (pumped.size > 400) pumped.delete(pumped.keys().next().value); } for (const r of list) if (r.at >= from && r.at < to) out.push(r); } return out; }
  function highest(c, from, to) {
    from = Math.max(from, c.created); const step = Math.max(2 * BEAT, (to - from) / 48); let top = 0, at = from; const look = t => { const r = path(c, Math.floor(t / BEAT)), p = priceOf(c, r, t); if (p > top) { top = p; at = t; } };
    for (let t = from; t < to; t += step) look(t); look(to); for (const q of new Set([from, (from + to) / 2, to])) for (const r of runsOf(c, q)) { const t = r.at + r.up; if (r.a > 0 && t > from && t < to) look(t); } return { top, at };
  }
  // Everything that has traded since a moment, so the page can play the open coin trade by trade.
  const since = (c, t) => tradesOf(c, t, now());
  const METAS = [
    ['cats', 'Cat coins', 'Cat memes and keyboard players', '🐈', ['HOODIE', 'VOID', 'KEYS']],
    ['animals', 'Animal memes', 'Animals with an internet following', '🐾', ['ZUKI', 'SMUG', 'PEBBLE', 'HONK', 'YUZU', 'YAP', 'LOOT', 'BEANIE', 'CHUNK', 'OLLIE', 'DUG']],
    ['culture', 'Internet culture', 'Reaction images, doodles and viral jokes', '🎭', ['BOO', 'WDYM', 'UFO', 'RAHH', 'GLOOP', 'WICK']],
    ['art', 'Digital art', 'Pixel art, illustration and prints', '🎨', ['1UP', 'NAMI', 'KEYS', 'SUNNY']],
    ['food', 'Food memes', 'From breakfast to bakery', '🥐', ['AAPLZ', 'SUNNY', 'QUASO']]
  ];
  const old = [...coins.values()].filter(c => !c.curve), est = () => [...old, ...graduates()], rank = f => est().map(c => [f(c), c]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  // Volume for its size counts most, then how much it is up. Everything launched within the hour is up a thousand percent, so past a double
  // more does not help, and a brand-new coin has to be busier than an old one to get the same place.
  const heat = w => c => { const t = now(), x = span(c, t, w); return x.vol / Math.sqrt(capAt(c, t)) * (1 + Math.min(100, Math.max(0, x.change)) / 100) * (t - c.created < HOUR ? .4 : 1); };

  function rpcAnswer({ method, params }) {
    const t = now();
    if (method === 'getAccountInfo') { const c = lookup(params[0]); return { value: c ? { data: { parsed: { type: 'mint', info: { mintAuthority: c.mintOn ? address(c.seed + 9) : null, freezeAuthority: c.freezeOn ? address(c.seed + 9) : null } } } } : null }; }
    if (method === 'getTokenSupply') return { value: { amount: '1000000000000000', decimals: 6, uiAmountString: '1000000000' } };
    if (method === 'getTokenLargestAccounts') { const c = lookup(params[0]); if (!c) return { value: [] }; const list = [c.stage === 'curve' ? (1 - progress(c, t)) * 80 + 20 : c.share * 50]; let left = c.top10; for (let i = 0; i < 19; i++) { const s = i < 10 ? left * (.19 - i * .004) : .4 - i * .01; list.push(Math.max(.05, s)); if (i < 10) left -= s; } return { value: list.map((p, i) => ({ address: address(c.seed * 31 + i), amount: String(Math.round(p * 1e13)), uiAmountString: String(p * 1e7) })) }; }
    if (method === 'getMultipleAccounts') {
      if (params[1].encoding === 'base64') return { value: params[0].map(p => { const c = byPool(p); if (!c || c.stage !== 'curve') return null; const raw = new Uint8Array(82), d = new DataView(raw.buffer), left = (1 - progress(c, t)) * SALE, vt = left + (TOK0 - SALE); [23, 183, 248, 55, 96, 216, 172, 96].forEach((v, i) => { raw[i] = v; }); d.setBigUint64(8, BigInt(Math.round(vt * 1e6)), true); d.setBigUint64(16, BigInt(Math.round(K / vt * 1e9)), true); d.setBigUint64(24, BigInt(Math.round(left * 1e6)), true); d.setBigUint64(32, 0n, true); d.setBigUint64(40, 1000000000000000n, true); return { owner: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', data: [btoa(String.fromCharCode(...raw)), 'base64'] }; }) };
      return { value: params[0].map((a, i) => ({ data: { parsed: { info: { owner: i === 0 ? '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1' : crowdOf(i % 60) } } } })) };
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
      if (p === '/latest/dex/search') { const s = (q.get('q') || '').toLowerCase(); return { pairs: [...new Set([...est(), ...launches()])].filter(c => (c.symbol + ' ' + c.name).toLowerCase().includes(s)).slice(0, 24).map(c => dexPair(c)) }; }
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
      if (r === '/new_pools') return geckoList(cut([...new Set([...launches(), ...est().filter(c => t - c.created < DAY)])].sort((a, b) => b.created - a.created)));
      if (r === '/dexes/pump-fun/pools') return geckoList(cut(launches().filter(c => !sold(c)).map(c => [progress(c, t), c]).sort((a, b) => b[0] - a[0]).map(x => x[1])));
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
  return { identity: (mint, symbol) => coins.get(mint) || artByTicker.get(symbol), fetch: mockFetch, coins, byPool, priceAt, solPrice, outages, WSOL, candles, since, creatorTrades, peak, trades: tradesOf, pair: dexPair, established: () => old, graduates, newest: () => launches()[0], progress, stageOf: c => c.stage, send, plan, status, story, react, echo, pumps, highest, launchAt: t => launch(Math.floor(t / SLOT)), save: saveAll, load: loadAll, CURVE: { K, TOK0, SALE } };
}
