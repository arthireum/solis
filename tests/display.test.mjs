import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMockMarket } from '../scripts/demo/mock-market.mjs';
import { loadLedger } from './helpers.mjs';
import { site } from '../scripts/assemble.mjs';

const read = path => readFileSync(new URL('../worker/ui/' + path, import.meta.url), 'utf8');
const { Ledger } = await loadLedger();
const fixtures = createMockMarket();
const sample = { ...fixtures.established()[0], icon: 'https://static.jup.ag/HOODIE.png' };

function ui({ privacy = false, april = false, demo = false, blocked = false } = {}) {
  const storage = { getItem: key => {
    if (blocked) throw Error('no storage');
    return (key === 'solis-hide-coin-names' ? privacy : april) ? '1' : '0';
  }};
  const run = new Function('window','document','matchMedia','localStorage','DEMO','Ledger',
    read('js/00-util.js') + '\n' + read('js/15-display.js') +
    '\nreturn {ticker,coinName,coinPic,faceOf,logText,modeText,cashError,display,coinAddress,exportTrades}');
  return run({SolisPractice: fixtures}, {addEventListener() {}}, () => ({}), storage, demo, Ledger);
}

test('all established tokens and a full cycle of launches have distinct tickers and a stable art index', () => {
  const pace = 12000, epoch = 1800000000000; let t = epoch;
  const m = createMockMarket({pace, epoch, now:()=>t}), active = m.established(), launches = [];
  for (let i = 0; i < 200; i++) { launches.push(m.newest()); t += pace; }
  assert.equal(new Set(active.map(x=>x.art)).size,25);
  assert.equal(new Set([...active,...launches].map(x=>x.symbol)).size,225);
  for (let i = 0; i < 151; i++) assert.equal(new Set(launches.slice(i,i+50).map(x=>x.art)).size,50);
  for (const x of launches) {
    assert.ok(x.art >= 25 && x.art < 75 && x.name && x.symbol);
    assert.equal(fixtures.identity(x.mint, x.symbol).art, x.art, 'historical cards also know the tile');
  }
});

test('live names come from providers and demo records are resolved by mint', () => {
  const old = {...sample, symbol:'SNORF', name:'Snorf the Anteater'};
  const live = ui(), demo = ui({demo:true});
  assert.equal(live.ticker(old),'SNORF'); assert.equal(live.coinName(old),old.name);
  assert.ok(String(live.coinPic(old)).includes(sample.icon));
  assert.equal(demo.ticker(old),'HOODIE'); assert.equal(demo.coinName(old),sample.name);
  assert.equal(demo.faceOf(old),0);
  assert.ok(!String(demo.coinPic(old)).includes(sample.icon));
  assert.equal(old.symbol,'SNORF');
});

test('identity masking survives pool changes and removes identifying artwork, titles and URLs', () => {
  const v = ui({privacy:true}), code = v.ticker(sample);
  assert.match(code,/^#[0-9A-Z]{5}$/);
  assert.equal(v.coinName(sample),''); assert.equal(v.coinAddress(sample.mint),'Hidden');
  assert.equal(v.ticker({...sample,pool:'other'}),code);
  assert.equal(ui({privacy:true,april:true,demo:true}).ticker(sample),code);
  assert.notEqual(v.ticker(fixtures.established()[1]),code);
  const pic = String(v.coinPic(sample,42,.45));
  assert.match(pic,/private-art/); assert.match(pic,/class="ring"/);
  for (const field of ['<img',sample.symbol,sample.name,sample.mint,sample.icon]) assert.ok(!pic.includes(field));
  assert.equal(v.ticker({all:true,symbol:'My portfolio'}),'My portfolio');
});

test('interleaved privacy and April Fools switches only change presentation', () => {
  for (const privacy of [true,false]) for (const april of [true,false]) {
    const v = ui({privacy,april});
    assert.equal(v.ticker(sample) === sample.symbol,!privacy);
    assert.equal(v.modeText('Demo market','Markets'),april ? 'Markets' : 'Demo market');
    assert.equal(v.cashError('Not enough paper cash.'),april ? 'Not enough cash.' : 'Not enough paper cash.');
    assert.equal(v.cashError('Quote expired.'),'Quote expired.');
  }
  assert.deepEqual(ui({privacy:true,april:true,blocked:true}).display,{privacy:false,april:false});
});

test('activity, notifications and CSV use aliases without overwriting original positions or notes', () => {
  const masked = ui({privacy:true}), normal = ui();
  const t = {...sample,time:Date.now(),note:'my HOODIE entry',side:'buy'}, id = masked.ticker(t);
  for (const text of ['Bought $100 of HOODIE','HOODIE reached $3','Order canceled: HOODIE']) {
    assert.equal(masked.logText({...t,text}), text.replace('HOODIE',id));
    assert.equal(normal.logText({...t,text}),text);
  }
  assert.equal(masked.logText({...t,symbol:'B',text:'Bought $100 of B'}),'Bought $100 of '+id);
  const csv = masked.exportTrades([t]); assert.ok(csv.includes(id));
  for (const key of ['mint','pool','symbol','note']) {
    assert.ok(!csv.includes(t[key])); assert.ok(normal.exportTrades([t]).includes(t[key]));
  }
});

test('the static site caches the new sprite and supports every selected tab icon', () => {
  const {files}=site(), svg=read('assets/icons.svg');
  for(const icon of ['compass','rocket','pie','candles']) for (const on of ['','-on']) assert.ok(svg.includes('id="i-'+icon+on+'"'));
  for(const icon of ['eye','hide','dots','jester']) assert.ok(svg.includes('id="i-'+icon+'"'));
  const sprite = Object.keys(files).find(k => k.endsWith('.webp'));
  assert.ok(files[sprite].equals(readFileSync(new URL('../worker/ui/assets/avatars.webp',import.meta.url))));
  const css = files[Object.keys(files).find(k=>k.endsWith('.css'))].toString();
  assert.ok(css.includes('url('+sprite.split('/').pop()+')'));
  assert.ok(files['sw.js'].toString().includes(sprite));
});

test('the neutral local feed URL retains the same market and never opens a live account', () => {
  const source=read('js/20-store.js').split('const practiceReady')[0];
  const run=new Function('location','history','display','document',source+'\nreturn {KEY,DEMO,mode}');
  for(const [market,april] of [['local',true],['practice',true],['local',false],['practice',false],['live',true]]) {
    let url = new URL('https://example.test/solis/?market='+market+'#portfolio');
    const v = run(url,{replaceState(a,b,href){ url=new URL(href); }},{april},{documentElement:{hasAttribute:()=>false}});
    assert.equal(v.DEMO,market!=='live');
    assert.equal(v.KEY,market==='live' ? 'memelab-v1' : 'memelab-practice-v3');
    assert.equal(url.searchParams.get('market'),market==='live'?'live':april?'local':'practice');
    assert.equal(url.hash,'#portfolio');
  }
});
