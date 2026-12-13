import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fetchBtcUsd } from './functions/_btc-quote.js';
import { fetchFundNav } from './functions/_fund-nav.js';

const now = Date.now(), iso = new Date(now).toISOString();
const sample = {last:'48901.21',timestamp:now/1000,percent_change_24:'-1.03',market_type:'SPOT'};
const quote = await fetchBtcUsd(async url=>{
  assert.match(url,/ticker\/btcusd\//);
  return Response.json(sample);
},()=>now);
assert.deepEqual(quote,{pair:'BTC/USD',usd:48901.21,source:'bitstamp',quoteAt:now,change24hPct:-1.03});
for(const patch of [{last:'0'},{last:'NaN'},{timestamp:null},{timestamp:now/1000-121},{timestamp:now/1000+61},{market_type:'PERPETUAL'}]){
  const next=await fetchBtcUsd(async url=>Response.json(url.includes('coinbase')?
    {price:'48905',time:iso}:{...sample,...patch}),()=>now);
  assert.equal(next.source,'coinbase');
  assert.equal(next.change24hPct,null);
}
const third=await fetchBtcUsd(async url=>{
  if(!url.includes('coingecko'))throw Error('offline');
  return Response.json({bitcoin:{usd:48909,usd_24h_change:0,last_updated_at:now/1000}});
},()=>now);
assert.equal(third.change24hPct,0);
assert.equal(third.source,'coingecko');
assert.equal(await fetchBtcUsd(async()=>Response.json({lastPrice:49000,symbol:'BTCUSDT'})),null);
console.log('PASS USD sources, provider timestamps, outages, wrong markets and invalid data');

const html=fs.readFileSync('index.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const nodes={},events={},label={};
for(const id of ['btc-price-usd','btc-change','btc-price-cny','topbar-btc']){
  nodes[id]={classList:{toggle(){}},setAttribute(){},querySelector:()=>label};
}
const D={btcQuote:{usd:93000,updatedAt:now,source:'binance'},products:[{amount:21}],fx:{USD:7},navHistory:[1]};
let requests=0,interval,handler;
const c=vm.createContext({Date,AbortController,setTimeout,clearTimeout,D,FX_RATES:{USD_TO_CNY:7},location:{protocol:'https:'},
  document:{hidden:false,getElementById:id=>nodes[id],addEventListener:(k,v)=>events[k]=v},
  window:{addEventListener:(k,v)=>events[k]=v},setInterval:(fn,ms)=>{interval=ms;handler=fn;},
  fetch:async()=>{requests++;return Response.json(quote);}});
vm.runInContext(section('const BTC_SOURCES=', 'const TROY_OZ_GRAMS'),c);
c.renderBtcTicker();
assert.equal(nodes['btc-price-usd'].textContent,'—');
await Promise.all([c.refreshBtcPrice(),c.refreshBtcPrice()]);
assert.equal(requests,1);
assert.equal(nodes['btc-price-usd'].textContent,'$48,901.21');
assert.match(nodes['topbar-btc'].title,/北京时间/);
const saved=JSON.stringify(D);
c.renderBtcTicker();
for(const q of [null,{...quote,quoteAt:now-1},{...quote,pair:'BTC/USDT'},{...quote,source:'binance'}]){
  assert.equal(c.updateBtcTicker(q),false);
  assert.equal(JSON.stringify(D),saved);
}
assert.match(label.textContent,/刷新失败/);
D.btcQuote.quoteAt=Date.now()-125000;
c.renderBtcTicker();
assert.match(label.textContent,/已过期/);
c.startBtcAutoRefresh();
assert.equal(interval,30000);
c.document.hidden=true; handler();assert.equal(requests,1);
c.document.hidden=false; events.visibilitychange();await c.refreshBtcPrice();assert.equal(requests,2);
assert.equal(JSON.stringify(D),saved);
console.log('PASS redraw, stale state, legacy cache, concurrent requests, visibility and unchanged balances');

const code='017641', date='2026-01-05';
const nav=await fetchFundNav(code,async url=>{
  assert.match(url,/lsjz/);
  return Response.json({Data:{LSJZList:[{FSRQ:date,DWJZ:'1.52'}]}});
});
assert.equal(nav.type,'official');
assert.equal(await fetchFundNav(code,async()=>new Response('<html>404</html>')),null);
const est=await fetchFundNav(code,async url=>url.includes('lsjz')?Response.json({}):
  new Response('jsonpgz('+JSON.stringify({fundcode:code,gsz:1.48,gztime:date+' 14:45'})+');'));
assert.equal(est.type,'estimate');
vm.runInContext('const QUOTE_AUTO_MAX_JUMP_PCT=0.03;'+section('function commitLiveQuotePrice','let __ovLiveDirty')+
  section('const fundRequests=', 'async function refreshFunds()')+section('function applyFxRatesIfStable','function commitLiveQuotePrice'),c);
const f={type:'fund_cn',fundCode:code,fundShares:20,fundCost:1};
assert.ok(c.applyFundNav(f,est));
assert.match(c.fundNavLabel(f),/估算净值/);
assert.ok(c.applyFundNav(f,nav,true));
for(const q of [est,{...nav,date:'2025-12-30'},{...nav,code:'016452'},{...nav,date:'2100-01-01'},{...nav,price:Infinity}]){
  assert.equal(c.applyFundNav(f,q,true),false);
}
assert.match(c.fundNavLabel(f),/2026-01-05 单位净值/);
assert.equal(f.fundPrice,1.52);
D.fxMeta={quoteAt:iso};
assert.equal(c.applyFxRatesIfStable({USD:7.2,AUD:4.8,_meta:{quoteAt:'2025-01-01'}},true),false);
assert.equal(D.fx.USD,7);
console.log('PASS official NAV preference, rollback prevention, date and currency data');
for(const file of ['index.html','functions/_btc-quote.js','functions/_fund-nav.js','functions/api/btc-price.js','functions/api/fund-price.js','api/btc-price.js','api/fund-price.js','functions/_middleware.js','holding-details.js','cloud-sync.js','ledger-safety.js','valuation-explainer.js']){
  assert.deepEqual(fs.readFileSync('public/'+file),fs.readFileSync(file),file);
}
console.log('PASS published file parity');
