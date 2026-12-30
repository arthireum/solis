/*
 * MemeLab market data layer.
 *
 * This file runs in two places:
 *   1. on the server, placed ahead of worker/api.js
 *   2. in the browser, placed ahead of worker/ui/js/*
 * so when one side is rate limited the other can ask the same public provider itself.
 *
 * House rules: no DOM, no storage, no keys. Anything a provider did not report stays null.
 */
const Market = (() => {
  const DEX = 'https://api.dexscreener.com';
  const GECKO = 'https://api.geckoterminal.com/api/v2';
  const JUP = 'https://api.jup.ag/tokens/v2';
  const RUG = 'https://api.rugcheck.xyz/v1';
  const SOL = '/networks/solana';

  const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const WSOL = 'So11111111111111111111111111111111111111112';
  const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
  const WINDOWS = { '5m': 'm5', '1h': 'h1', '6h': 'h6', '24h': 'h24' };
  const FAST = { '1s': 1, '5s': 5, '15s': 15, '30s': 30 }; // seconds. No provider serves these for free, so the page builds them from individual trades
  const FRAMES = { '1m': ['minute', 1], '5m': ['minute', 5], '15m': ['minute', 15], '1h': ['hour', 1], '4h': ['hour', 4], '1d': ['day', 1] };

  // Launchpad curves: coins here have not reached a normal pool yet.
  const CURVE_DEX = new Set(['pumpfun', 'pump-fun', 'launchlab', 'raydium-launchlab', 'meteoradbc', 'meteora-dbc', 'moonshot', 'moonit', 'boopfun', 'boop-fun']);
  const LAUNCH_SUFFIX = /(pump|bonk|BAGS|moon|boop)$/;

  // pump.fun's published constants for its standard SOL-paired curve.
  const PUMP = { k: 30 * 1073000000, tokens: 1073000000, forSale: 793100000 };

  const PROVIDER = { 'api.dexscreener.com': 'DEX Screener', 'api.geckoterminal.com': 'GeckoTerminal', 'api.coingecko.com': 'CoinGecko', 'pro-api.coingecko.com': 'CoinGecko', 'api.jup.ag': 'Jupiter', 'api.rugcheck.xyz': 'RugCheck' };

  /* ---------- small helpers ---------- */
  const isAddr = x => ADDR.test(x || '');
  const n = v => { if (v === null || v === undefined || v === '') return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
  const pos = v => { const x = n(v); return x !== null && x > 0 ? x : null; };
  const chunk = (list, size) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };
  const uniq = list => [...new Set(list)];
  const providerName = url => { try { return PROVIDER[new URL(url).host] || new URL(url).host; } catch { return 'Provider'; } };

  function safeUrl(u) {
    try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; }
  }
  // Token logos come from strangers. Only load them from shared CDNs, never from a creator's own server.
  const IMG_HOSTS = [/^(cdn|dd)\.dexscreener\.com$/, /(^|\.)geckoterminal\.com$/, /(^|\.)coingecko\.com$/, /^static\.jup\.ag$/, /^(www\.)?ipfs\.io$/, /^gateway\.pinata\.cloud$/, /^pump\.mypinata\.cloud$/, /^arweave\.net$/, /^images\.pump\.fun$/];
  function safeImg(u) {
    try { const x = new URL(String(u)); return x.protocol === 'https:' && IMG_HOSTS.some(h => h.test(x.host)) ? x.href : null; } catch { return null; }
  }

  function linksFrom(info) {
    const out = [];
    for (const s of info?.socials || []) {
      const type = String(s.type || s.platform || '').toLowerCase(), handle = String(s.handle || '').replace(/^@/, '');
      let url = safeUrl(s.url);
      if (!url && /^\w{1,40}$/.test(handle)) url = type === 'twitter' ? 'https://x.com/' + handle : type === 'telegram' ? 'https://t.me/' + handle : null;
      if (url) out.push({ type: ['twitter', 'telegram', 'discord', 'tiktok'].includes(type) ? type : 'web', url });
    }
    for (const w of info?.websites || []) { const url = safeUrl(w.url || w); if (url) out.push({ type: 'web', url }); }
    return out.slice(0, 6);
  }

  /* ---------- launch curve maths ---------- */
  // Only the standard SOL curve has fixed constants, so only that one can be worked out from price.
  function pumpCurve(x) {
    if (!/^pump-?fun$/.test(x.dex || '') || !x.priceNative || !/^W?SOL$/i.test(x.quote || '')) return null;
    if (!x.supply || Math.abs(x.supply / 1e9 - 1) > 0.02) return null;
    const vTok = Math.sqrt(PUMP.k / x.priceNative), progress = (PUMP.tokens - vTok) / PUMP.forSale;
    if (progress < -0.02 || progress > 1.02) return null;
    return { vTok, progress: Math.min(1, Math.max(0, progress)), src: 'estimate' };
  }
  function withStage(x) {
    x.stage = CURVE_DEX.has(String(x.dex || '').toLowerCase()) ? 'curve' : 'pool';
    x.curve = x.stage === 'curve' ? pumpCurve(x) : null;
    return x;
  }

  /* ---------- provider shapes to one shape ---------- */
  function fromDex(p) {
    const tf = {};
    for (const k of ['m5', 'h1', 'h6', 'h24']) tf[k] = { vol: n(p.volume?.[k]), change: n(p.priceChange?.[k]), buys: n(p.txns?.[k]?.buys), sells: n(p.txns?.[k]?.sells) };
    const price = pos(p.priceUsd), fdv = pos(p.fdv), mc = pos(p.marketCap);
    return withStage({
      pool: p.pairAddress, mint: p.baseToken?.address, symbol: p.baseToken?.symbol || null, name: p.baseToken?.name || null,
      quote: p.quoteToken?.symbol || null, quoteMint: p.quoteToken?.address || null, dex: p.dexId || null,
      price, priceNative: pos(p.priceNative), liq: n(p.liquidity?.usd), cap: mc ?? fdv, capType: mc !== null ? 'market cap' : 'FDV',
      supply: price && fdv ? fdv / price : null, tf,
      vol: tf.h24.vol, v5: tf.m5.vol, change: tf.h24.change, c6: tf.h6.change, c1: tf.h1.change, c5: tf.m5.change, buys: tf.m5.buys, sells: tf.m5.sells,
      created: n(p.pairCreatedAt), boosts: n(p.boosts?.active), icon: safeImg(p.info?.imageUrl), links: linksFrom(p.info), source: 'DEX Screener'
    });
  }

  function fromGecko(p, included = new Map()) {
    const a = p.attributes || {}, rel = p.relationships || {}, id = rel.base_token?.data?.id || '', token = included.get(id) || {}, qt = included.get(rel.quote_token?.data?.id) || {};
    const names = (a.name || '').split(' / '), tf = {};
    for (const k of ['m5', 'h1', 'h6', 'h24']) tf[k] = { vol: n(a.volume_usd?.[k]), change: n(a.price_change_percentage?.[k]), buys: n(a.transactions?.[k]?.buys), sells: n(a.transactions?.[k]?.sells), buyers: n(a.transactions?.[k]?.buyers), sellers: n(a.transactions?.[k]?.sellers) };
    const price = pos(a.base_token_price_usd), fdv = pos(a.fdv_usd), mc = pos(a.market_cap_usd), dex = rel.dex?.data?.id || null;
    const x = withStage({
      pool: a.address, mint: id.replace(/^solana_/, ''), symbol: token.symbol || names[0] || null, name: token.name || names[0] || null,
      quote: qt.symbol || (names[1] || '').split(' ')[0] || null, quoteMint: (rel.quote_token?.data?.id || '').replace(/^solana_/, '') || null, dex,
      price, priceNative: pos(a.base_token_price_quote_token) || pos(a.base_token_price_native_currency), liq: n(a.reserve_in_usd), cap: mc ?? fdv, capType: mc !== null ? 'market cap' : 'FDV',
      supply: price && fdv ? fdv / price : null, tf,
      vol: tf.h24.vol, v5: tf.m5.vol, change: tf.h24.change, c6: tf.h6.change, c1: tf.h1.change, c5: tf.m5.change, buys: tf.m5.buys, sells: tf.m5.sells,
      created: a.pool_created_at ? n(Date.parse(a.pool_created_at)) : null, boosts: null, icon: safeImg(token.image_url), links: [], source: 'GeckoTerminal'
    });
    if (x.stage === 'curve') x.liq = null; // a curve holds virtual reserves, so this figure is not pool liquidity
    return x;
  }

  const authority = v => v === true || v === 'no' ? 'disabled' : v === false || v === 'yes' ? 'enabled' : null;

  function fromJup(t) {
    const au = t.audit || {}, tf = {};
    for (const [k, s] of [['m5', t.stats5m], ['h1', t.stats1h], ['h6', t.stats6h], ['h24', t.stats24h]]) {
      const b = n(s?.buyVolume), v = n(s?.sellVolume);
      tf[k] = { vol: b === null && v === null ? null : (b || 0) + (v || 0), net: b === null && v === null ? null : (b || 0) - (v || 0), change: n(s?.priceChange), buys: n(s?.numBuys), sells: n(s?.numSells), traders: n(s?.numTraders), holders: n(s?.holderChange) };
    }
    const links = [];
    for (const [type, u] of [['twitter', t.twitter], ['telegram', t.telegram], ['discord', t.discord], ['web', t.website]]) { const url = safeUrl(u); if (url) links.push({ type, url }); }
    return {
      mint: t.id, symbol: t.symbol || null, name: t.name || null, icon: safeImg(t.icon), links, price: pos(t.usdPrice), cap: pos(t.mcap) ?? pos(t.fdv), liq: n(t.liquidity), supply: pos(t.totalSupply), tf,
      created: t.firstPool?.createdAt ? n(Date.parse(t.firstPool.createdAt)) : null, pool: isAddr(t.graduatedPool) ? t.graduatedPool : t.firstPool?.id || null,
      facts: {
        holders: n(t.holderCount), top10: n(au.topHoldersPercentage), dev: n(au.devBalancePercentage), devMints: n(au.devMints), devGrads: n(au.devMigrations),
        mint: authority(au.mintAuthorityDisabled), freeze: authority(au.freezeAuthorityDisabled), sus: au.isSus === true, organic: n(t.organicScore), organicLabel: t.organicScoreLabel || null,
        verified: t.isVerified === true, launchpad: typeof t.launchpad === 'string' ? t.launchpad : null, creator: isAddr(t.dev) ? t.dev : null, curvePct: n(t.bondingCurve), net5: tf.m5.net, traders24: tf.h24.traders
      }
    };
  }

  // Fill only the blanks in a from b. Never overwrites something already reported.
  function fill(a, b) {
    if (!b) return a;
    const out = { ...a };
    for (const k of Object.keys(b)) if (out[k] === null || out[k] === undefined || (Array.isArray(out[k]) && !out[k].length)) out[k] = b[k];
    return out;
  }

  // The deepest pool for a mint. A real pool always beats a finished launch curve.
  function bestPair(list, mint) {
    const own = list.filter(x => x.mint === mint && isAddr(x.pool));
    const score = x => x.stage === 'pool' ? (x.liq || 0) + 1 : (x.vol || 0) / 1e9;
    return own.sort((a, b) => score(b) - score(a))[0] || null;
  }
  // True when a pool can no longer be traded: an emptied pool, or a curve that has sold out.
  const isSpent = x => !x || !x.price || (x.stage === 'pool' ? !(x.liq > 1) : !!x.curve && x.curve.progress >= 0.995);

  function lane(x, now = Date.now()) {
    const age = x.created ? now - x.created : null;
    if (x.stage === 'curve') return x.curve && x.curve.progress >= 0.5 ? 'stretch' : age === null || age < 864e5 ? 'fresh' : null;
    if ((x.facts?.launchpad || LAUNCH_SUFFIX.test(x.mint || '')) && age !== null && age < 3 * 864e5) return 'migrated';
    return age !== null && age < 36e5 ? 'fresh' : null;
  }

  /* ---------- evidence ---------- */
  // Six checks, always in this order. "unknown" is a real answer and is shown as one.
  function evidence(x = {}, f = {}) {
    const jup = f.jup || x.facts || {}, rug = f.rug || {}, gk = f.gecko || {}, rpc = f.rpc || {};
    const auth = (id, label, good, bad) => {
      const votes = [['Solana RPC', rpc[id]], ['Jupiter', jup[id]], ['GeckoTerminal', gk[id]]].filter(v => v[1] === 'enabled' || v[1] === 'disabled');
      const on = votes.some(v => v[1] === 'enabled'), off = votes.some(v => v[1] === 'disabled'), sources = votes.map(v => v[0]);
      if (!votes.length) return { id, label, state: 'unknown', value: 'Unknown', detail: 'No source reported this yet.', sources };
      if (on && off) return { id, label, state: 'warn', value: 'Sources disagree', detail: votes.map(v => v[0] + ': ' + (v[1] === 'enabled' ? 'active' : 'revoked')).join(', '), sources };
      return on ? { id, label, state: 'bad', value: 'Still active', detail: bad, sources } : { id, label, state: 'ok', value: 'Revoked', detail: good, sources };
    };
    const first = (...pairs) => pairs.find(p => typeof p[1] === 'number') || null;
    const pctCheck = (id, label, hit, ok, warn, detail) => !hit
      ? { id, label, state: 'unknown', value: 'Unknown', detail: 'No source reported this yet.', sources: [] }
      : { id, label, state: hit[1] <= ok ? 'ok' : hit[1] <= warn ? 'warn' : 'bad', value: (hit[1] < 0.05 && hit[1] > 0 ? '<0.1' : hit[1].toFixed(1)) + '%', detail, sources: [hit[0]] };

    const out = [
      auth('mint', 'Mint', 'No one can create more supply.', 'The creator can still print more supply.'),
      auth('freeze', 'Freeze', 'Wallets cannot be frozen.', 'The creator can freeze wallets and block sells.')
    ];
    if (x.stage === 'curve') out.push({ id: 'lp', label: 'LP', state: 'na', value: 'On launch curve', detail: 'There is no liquidity pool to pull until this coin graduates.', sources: [x.source].filter(Boolean) });
    else if (typeof rug.lp === 'number') out.push({ id: 'lp', label: 'LP', state: rug.lp >= 90 ? 'ok' : rug.lp >= 50 ? 'warn' : 'bad', value: rug.lp.toFixed(0) + '% locked', detail: 'Share of pool tokens burned or locked. The rest could be withdrawn.', sources: ['RugCheck'] });
    else out.push({ id: 'lp', label: 'LP', state: 'unknown', value: 'Unknown', detail: 'No source reported a lock or burn yet.', sources: [] });
    out.push(pctCheck('top10', 'Top 10', first(['Solana RPC, wallets only', rpc.top10Wallets], ['Jupiter', jup.top10], ['GeckoTerminal', gk.top10], ['Solana RPC, includes pools', rpc.top10]), 20, 35, 'Supply held by the ten largest holders.'));
    out.push(pctCheck('dev', 'Dev', first(['Jupiter', jup.dev]), 5, 10, 'Supply still held by the creator wallet.'));
    const deep = depth(x);
    out.push(!deep ? { id: 'depth', label: 'Depth', state: 'unknown', value: 'Unknown', detail: 'No usable liquidity figure, so fills cannot be modelled.', sources: [] }
      : { id: 'depth', label: 'Depth', state: deep.usd >= 25000 ? 'ok' : deep.usd >= 5000 ? 'warn' : 'bad', usd: deep.usd, value: null, detail: deep.model === 'pool' ? 'Dollars on one side of the pool. Thin pools move against you.' : 'Virtual dollars behind the launch curve. Thin curves move against you.', sources: [x.source].filter(Boolean) });
    return out;
  }

  // Dollars on one side of the market, which is what decides price impact.
  function depth(x) {
    if (!x || !(x.price > 0)) return null;
    if (x.curve && x.curve.vTok > 0) return { usd: x.curve.vTok * x.price, model: x.curve.src === 'chain' ? 'curve' : 'curve-estimate' };
    if (x.stage !== 'curve' && typeof x.liq === 'number' && x.liq > 0) return { usd: x.liq / 2, model: 'pool' };
    return null;
  }

  /* ---------- requests ---------- */
  // get(url, ttlSeconds) must resolve to { data, at } where at is when the provider answered.
  function create({ get }) {
    const mapIncluded = r => new Map((r.data?.included || []).map(i => [i.id, i.attributes || {}]));
    const valid = x => isAddr(x.pool) && isAddr(x.mint);

    async function dexByMint(mints, ttl = 20) {
      const parts = await Promise.all(chunk(uniq(mints).filter(isAddr), 30).map(c => get(DEX + '/tokens/v1/solana/' + c.join(','), ttl)));
      return { data: parts.flatMap(r => (Array.isArray(r.data) ? r.data : r.data?.pairs || []).map(p => ({ ...fromDex(p), at: r.at }))).filter(valid), at: Math.min(Date.now(), ...parts.map(r => r.at)) };
    }
    async function dexByPool(pools, ttl = 4) {
      const parts = await Promise.all(chunk(uniq(pools).filter(isAddr), 30).map(c => get(DEX + '/latest/dex/pairs/solana/' + c.join(','), ttl)));
      return { data: parts.flatMap(r => (r.data?.pairs || (r.data?.pair ? [r.data.pair] : [])).map(p => ({ ...fromDex(p), at: r.at }))).filter(valid), at: Math.min(Date.now(), ...parts.map(r => r.at)) };
    }
    // Logos, socials and boosts for a list that came from somewhere else. Optional by design.
    async function decorate(list) {
      try {
        const extra = new Map((await dexByPool(list.slice(0, 60).map(x => x.pool), 20)).data.map(x => [x.pool, x]));
        return list.map(x => { const e = extra.get(x.pool); if (!e) return x; const y = fill(x, e); if (!y.curve && e.curve) y.curve = e.curve; return y; });
      } catch { return list; }
    }
    async function geckoList(path, source, pages = 1) {
      const parts = await Promise.allSettled(Array.from({ length: pages }, (_, i) => get(GECKO + SOL + path + (path.includes('?') ? '&' : '?') + 'include=base_token,quote_token&page=' + (i + 1), 30)));
      const good = parts.filter(p => p.status === 'fulfilled').map(p => p.value);
      if (!good.length) throw parts[0].reason;
      const seen = new Set(), list = good.flatMap(r => { const inc = mapIncluded(r); return (r.data?.data || []).map(p => ({...fromGecko(p, inc), at: r.at})); }).filter(x => valid(x) && !seen.has(x.pool) && seen.add(x.pool));
      return { data: await decorate(list), at: good[0].at, source };
    }
    async function mintList(mints, source, facts = new Map()) {
      const r = await dexByMint(mints), out = [];
      for (const m of uniq(mints)) { const best = bestPair(r.data, m), f = facts.get(m); if (best) out.push(f ? { ...fill(best, f), facts: f.facts } : best); else if (f && isAddr(f.pool) && f.price) out.push(withStage({ ...f, dex: f.facts.launchpad || null, quote: null, source: 'Jupiter' })); }
      return { data: out, at: r.at, source };
    }
    async function jupList(path, source) {
      const r = await get(JUP + '/' + path, 25), list = (Array.isArray(r.data) ? r.data : []).filter(t => isAddr(t.id)).slice(0, 60);
      const quotes = await mintList(list.map(t => t.id), source, new Map(list.map(t => [t.id, { ...fromJup(t), at: r.at }])));
      return { ...quotes, at: Math.min(r.at, quotes.at) };
    }
    async function dexFeed(path, source) {
      const r = await get(DEX + path, 45), list = (Array.isArray(r.data) ? r.data : []).filter(t => t.chainId === 'solana' && isAddr(t.tokenAddress));
      return mintList(list.map(t => t.tokenAddress).slice(0, 60), source);
    }

    async function firstThatWorks(steps) {
      const skipped = [];
      for (const [label, run] of steps) {
        try { const r = await run(); if (r.data.length) return { ...r, skipped }; skipped.push(label + ' returned nothing'); }
        catch (e) { skipped.push(e.message); }
      }
      throw Error(skipped[0] || 'No pools reported');
    }

    async function discover(mode = 'trending', win = '1h') {
      const w = WINDOWS[win] ? win : '1h';
      if (mode === 'top') return firstThatWorks([
        ['GeckoTerminal', () => geckoList('/pools?sort=h24_volume_usd_desc', 'GeckoTerminal top volume', 2)],
        ['Jupiter', () => jupList('toptraded/' + w, 'Jupiter top traded ' + w)]]);
      if (mode === 'new') return firstThatWorks([
        ['GeckoTerminal', () => geckoList('/new_pools', 'GeckoTerminal new pools', 2)],
        ['Jupiter', () => jupList('recent', 'Jupiter newest tokens')],
        ['DEX Screener', () => dexFeed('/token-profiles/latest/v1', 'DEX Screener recent profiles (not every new coin)')]]);
      if (mode === 'boosted') return firstThatWorks([['DEX Screener', () => dexFeed('/token-boosts/top/v1', 'DEX Screener paid boosts')]]);
      return firstThatWorks([
        ['GeckoTerminal', () => geckoList('/trending_pools?duration=' + w, 'GeckoTerminal trending ' + w, 2)],
        ['Jupiter', () => jupList('toptrending/' + w, 'Jupiter trending ' + w)],
        ['DEX Screener', () => dexFeed('/token-boosts/top/v1', 'DEX Screener paid boosts, because trending is unavailable')]]);
    }

    async function trenches() {
      // The newest-pools feed is almost all launches, so graduates need sources of their own.
      const jobs = [
        ['GeckoTerminal new pools', geckoList('/new_pools', '')],
        ['GeckoTerminal pump.fun', geckoList('/dexes/pump-fun/pools?sort=h24_tx_count_desc', '', 2)],
        ['GeckoTerminal PumpSwap', geckoList('/dexes/pumpswap/pools?sort=h24_volume_usd_desc', '')],
        ['Jupiter newest', jupList('recent', '')],
        ['Jupiter trending', jupList('toptrending/5m', '')],
        ['DEX Screener profiles', dexFeed('/token-profiles/latest/v1', '')]
      ];
      const settled = await Promise.allSettled(jobs.map(j => j[1])), byMint = new Map(), sources = [];
      settled.forEach((s, i) => {
        sources.push({ name: jobs[i][0], ok: s.status === 'fulfilled', count: s.status === 'fulfilled' ? s.value.data.length : 0, error: s.status === 'rejected' ? s.reason?.message : null });
        if (s.status !== 'fulfilled') return;
        for (const row of s.value.data) {
          const x = { ...row, at: Math.min(row.at ?? s.value.at, s.value.at) };
          const had = byMint.get(x.mint);
          if (!had) { byMint.set(x.mint, x); continue; }
          const keep = had.stage === 'curve' && x.stage === 'pool' && x.liq > 1 ? [x, had] : [had, x];
          byMint.set(x.mint, { ...fill(keep[0], keep[1]), facts: had.facts || x.facts });
        }
      });
      if (!sources.some(s => s.ok)) throw Error(sources[0].error || 'Launch feeds unavailable');
      const out = { fresh: [], stretch: [], migrated: [] }, now = Date.now();
      for (const x of byMint.values()) { const l = lane(x, now); if (l) out[l].push(x); }
      out.fresh.sort((a, b) => (b.created || 0) - (a.created || 0));
      out.stretch.sort((a, b) => (b.curve?.progress || 0) - (a.curve?.progress || 0));
      out.migrated.sort((a, b) => (b.created || 0) - (a.created || 0));
      return { data: out, at: now, source: sources.filter(s => s.ok).map(s => s.name).join(', '), sources };
    }

    async function search(query) {
      const q = String(query || '').trim().replace(/^\$/, '');
      if (!q || q.length > 100) throw Error('Enter a name, ticker or full address');
      let list = [], at = Date.now();
      if (isAddr(q)) {
        const r = await get(DEX + '/token-pairs/v1/solana/' + q, 15); at = r.at;
        list = (Array.isArray(r.data) ? r.data : []).map(fromDex).filter(x => valid(x) && x.mint === q);
        if (!list.length) { const p = await dexByPool([q], 10); at = p.at; list = p.data; }
        return { data: list.sort((a, b) => (b.liq || 0) - (a.liq || 0)), at, source: 'DEX Screener' };
      }
      const r = await get(DEX + '/latest/dex/search?q=' + encodeURIComponent(q), 15), all = (r.data?.pairs || []).filter(p => p.chainId === 'solana').map(fromDex).filter(valid);
      const mints = uniq(all.map(x => x.mint)), rank = x => (String(x.symbol).toLowerCase() === q.toLowerCase() ? 1e15 : 0) + (x.liq || 0) + (x.vol || 0) / 10;
      list = mints.map(m => ({ ...bestPair(all, m), pools: all.filter(x => x.mint === m).length })).sort((a, b) => rank(b) - rank(a));
      return { data: list, at: r.at, source: 'DEX Screener' };
    }

    async function pools(mint) {
      const r = await get(DEX + '/token-pairs/v1/solana/' + mint, 20);
      return { data: (Array.isArray(r.data) ? r.data : []).map(fromDex).filter(x => valid(x) && x.mint === mint).sort((a, b) => (b.liq || 0) - (a.liq || 0)), at: r.at, source: 'DEX Screener' };
    }

    // ids: [{ pool, mint }]. Returns fresh quotes, plus where a coin went if its old pool is finished.
    async function quotes(ids, force = false) {
      const want = ids.filter(i => isAddr(i.pool)), found = new Map(), moved = {};
      let failure = null;
      try { for (const x of (await dexByPool(want.map(i => i.pool), force ? 0 : 4)).data) found.set(x.pool, x); } catch (e) { failure = e; }
      const recheck = want.filter(i => isAddr(i.mint) && isSpent(found.get(i.pool)));
      if (recheck.length) {
        try {
          const r = await dexByMint(recheck.map(i => i.mint), force ? 0 : 8);
          for (const i of recheck) {
            const same = r.data.find(x => x.pool === i.pool), best = bestPair(r.data, i.mint);
            if (same && !isSpent(same)) found.set(i.pool, { ...same, at: r.at });
            else if (best && best.pool !== i.pool && !isSpent(best)) moved[i.pool] = { ...best, at: r.at };
          }
          failure = null;
        } catch (e) { failure = failure || e; }
      }
      const missing = want.filter(i => !found.has(i.pool) && !moved[i.pool]).slice(0, 30);
      if (missing.length) {
        try {
          const r = await get(GECKO + SOL + '/pools/multi/' + missing.map(i => i.pool).join(',') + '?include=base_token,quote_token', force ? 0 : 15), inc = mapIncluded(r);
          for (const p of r.data?.data || []) { const x = fromGecko(p, inc); if (valid(x)) found.set(x.pool, { ...x, at: r.at }); }
        } catch (e) { failure = failure || e; }
      }
      if (!found.size && !Object.keys(moved).length && failure) throw failure;
      return { data: [...found.values()], moved, at: Date.now(), source: 'DEX Screener' };
    }

    async function sol() {
      try {
        const r = await dexByMint([WSOL], 20), best = r.data.filter(x => x.mint === WSOL && (x.quoteMint === USDC || x.quoteMint === USDT)).sort((a, b) => (b.liq || 0) - (a.liq || 0))[0];
        if (best?.price) return { data: { price: best.price, change: best.change }, at: r.at, source: 'DEX Screener' };
      } catch { /* try the next source */ }
      const r = await get(JUP + '/search?query=' + WSOL, 20), t = (Array.isArray(r.data) ? r.data : []).find(t => t.id === WSOL);
      if (!pos(t?.usdPrice)) throw Error('SOL price unavailable');
      return { data: { price: Number(t.usdPrice), change: n(t.stats24h?.priceChange) }, at: r.at, source: 'Jupiter' };
    }

    async function chart(pool, frame = '5m', { before = null, currency = 'usd', limit = 300 } = {}) {
      if (!FRAMES[frame]) throw Error('Invalid interval');
      const [unit, step] = FRAMES[frame];
      const url = GECKO + SOL + '/pools/' + pool + '/ohlcv/' + unit + '?aggregate=' + step + '&limit=' + Math.min(1000, limit) + '&currency=' + (currency === 'token' ? 'token' : 'usd') + '&token=base' + (before ? '&before_timestamp=' + Math.floor(before) : '');
      const r = await get(url, before ? 600 : 20), rows = (r.data?.data?.attributes?.ohlcv_list || []).map(c => c.map(Number)).filter(c => c.length >= 6 && c.every(Number.isFinite) && c[1] > 0 && c[2] > 0 && c[3] > 0 && c[4] > 0).sort((a, b) => a[0] - b[0]);
      return { data: rows, at: r.at, source: 'GeckoTerminal candles' };
    }

    async function trades(pool) {
      const r = await get(GECKO + SOL + '/pools/' + pool + '/trades', 10);
      const data = (r.data?.data || []).map(x => x.attributes || {}).map(t => {
        const buy = t.kind === 'buy';
        return { id: t.tx_hash || null, at: n(Date.parse(t.block_timestamp)), side: buy ? 'buy' : t.kind === 'sell' ? 'sell' : null, usd: n(t.volume_in_usd), price: pos(buy ? t.price_to_in_usd : t.price_from_in_usd), tokens: n(buy ? t.to_token_amount : t.from_token_amount), wallet: isAddr(t.tx_from_address) ? t.tx_from_address : null };
      }).filter(t => t.at && t.side);
      return { data, at: r.at, source: 'GeckoTerminal trades' };
    }

    async function metas() {
      const r = await get(DEX + '/metas/trending/v1', 120);
      return { data: (Array.isArray(r.data) ? r.data : []).filter(m => /^[\w-]{1,80}$/.test(m.slug || '')).slice(0, 40).map(m => ({ slug: m.slug, name: String(m.name || m.slug), about: String(m.description || ''), icon: m.icon?.type === 'emoji' ? String(m.icon.value).slice(0, 8) : null, cap: n(m.marketCap), vol: n(m.volume), count: n(m.tokenCount), change: { m5: n(m.marketCapChange?.m5), h1: n(m.marketCapChange?.h1), h6: n(m.marketCapChange?.h6), h24: n(m.marketCapChange?.h24) } })), at: r.at, source: 'DEX Screener metas' };
    }
    async function meta(slug) {
      if (!/^[\w-]{1,80}$/.test(slug || '')) throw Error('Unknown meta');
      const r = await get(DEX + '/metas/meta/v1/' + slug, 60), all = (r.data?.pairs || []).filter(p => p.chainId === 'solana').map(fromDex).filter(valid);
      return { data: uniq(all.map(x => x.mint)).map(m => bestPair(all, m)), name: r.data?.name || slug, at: r.at, source: 'DEX Screener metas' };
    }

    /* Evidence, one provider at a time so a single outage never hides the rest. */
    const parts = {
      async jup(mints) {
        const list = [].concat(mints).filter(isAddr).slice(0, 100), r = await get(JUP + '/search?query=' + list.join(','), 60), out = {};
        for (const t of Array.isArray(r.data) ? r.data : []) if (list.includes(t.id)) { const f = fromJup(t); out[t.id] = { ...f.facts, icon: f.icon, links: f.links, tf: f.tf, at: r.at }; }
        return out;
      },
      async rug(mint) {
        const r = await get(RUG + '/tokens/' + mint + '/report/summary', 120), d = r.data || {};
        return { score: n(d.score_normalised), lp: n(d.lpLockedPct), risks: (d.risks || []).slice(0, 12).map(x => ({ name: String(x.name || ''), level: String(x.level || ''), note: String(x.description || ''), value: String(x.value || '') })), at: r.at };
      },
      async gecko(mint) {
        const r = await get(GECKO + SOL + '/tokens/' + mint + '/info', 120), a = r.data?.data?.attributes || {}, h = a.holders || {};
        return { holders: n(h.count), top10: n(h.distribution_percentage?.top_10), mint: authority(a.mint_authority), freeze: authority(a.freeze_authority), score: n(a.gt_score), about: a.description ? String(a.description).slice(0, 600) : null, at: r.at };
      },
      async paid(mint) {
        const r = await get(DEX + '/orders/v1/solana/' + mint, 120), list = Array.isArray(r.data) ? r.data : r.data?.orders || [];
        return { profile: list.some(o => o.type === 'tokenProfile' && o.status === 'approved'), ads: list.some(o => /ad$/i.test(o.type || '') && o.status === 'approved'), takeover: list.some(o => o.type === 'communityTakeover' && o.status === 'approved'), at: r.at };
      }
    };
    async function facts(mint) {
      const names = Object.keys(parts), settled = await Promise.allSettled(names.map(k => parts[k](mint))), out = {}, errors = {};
      settled.forEach((s, i) => { const k = names[i]; if (s.status === 'fulfilled') out[k] = k === 'jup' ? s.value[mint] || null : s.value; else { out[k] = null; errors[k] = s.reason?.message || 'Unavailable'; } });
      return { data: out, errors, at: Date.now() };
    }

    return { discover, trenches, search, pools, quotes, sol, chart, trades, metas, meta, facts, parts };
  }

  return { create, fromDex, fromGecko, fromJup, evidence, depth, lane, bestPair, isSpent, pumpCurve, withStage, fill, safeUrl, safeImg, providerName, isAddr, num: n, ADDR, WSOL, USDC, USDT, WINDOWS, FAST, FRAMES, PUMP, CURVE_DEX, HOSTS: { DEX, GECKO, JUP, RUG } };
})();
