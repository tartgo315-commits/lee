import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {encrypt,decrypt} from './functions/_ledger-sync-service.js';
import {runDailyNav,buildDailyNav} from './functions/_daily-nav.js';
import {refreshDailyQuotes} from './functions/_daily-quotes.js';
import {onRequest,schedulerEvent} from './functions/api/daily-nav.js';
const db=new DatabaseSync(':memory:');
db.exec(fs.readFileSync('migrations/0001_cloud_ledger.sql','utf8'));
const env={SITE_PASSWORD:'fixture',SITE_AUTH_SECRET:'test',LEDGER_SYNC_SECRET:'test-only-'.repeat(4),LEDGER_DB:{prepare:sql=>({bind:(...args)=>({first:async()=>db.prepare(sql).get(...args)})})}};
const now=Date.parse('2026-12-15T14:00:00Z'),date='2026-12-15';
const data={products:[
  {id:1,type:'cash',region:'cn',amount:500,currency:'CNY'},
  {id:2,type:'cash',region:'us',account:'Example',amount:490,currency:'USD'},
  {id:3,type:'stock_us',region:'us',account:'Example',ticker:'EX',currency:'USD',shares:2,currentPrice:50},
  {id:4,type:'other',region:'cn',amount:5000,currency:'CNY',dcaSlot:'first',dcaEstimated:true}],
  fx:{USD:7,AUD:4.5},usAccountMeta:{'us::Example':{idleUsd:10}},cashFlows:[],movementLog:[],navHistory:[{date:'2026-12-13',cny:5500}]};
const seed=async d=>db.prepare('INSERT OR REPLACE INTO cloud_ledger VALUES(?,?,?,?)').run('primary',1,await encrypt(d,env.LEDGER_SYNC_SECRET),new Date(now).toISOString());
const read=async()=>{const r=db.prepare('SELECT * FROM cloud_ledger').get();return {value:await decrypt(r.payload,env.LEDGER_SYNC_SECRET),rev:r.revision}};
const refresh=async d=>({products:d.products.map(p=>p.ticker?{...p,currentPrice:55}:p),fx:d.fx,references:0,quotes:{}});
const run=(delta=0,opts={})=>runDailyNav(env,{clock:()=>now+delta,refresh,...opts});
await seed(data);
assert.equal(await run(-1),'outside');
assert.equal(await run(0,{dry:true}),'validated');
assert.deepEqual(await read(),{rev:1,value:data});
const race=await Promise.all([run(),run()]);
assert.equal(race.filter(x=>x==='saved').length,1);
assert.equal(await run(60000),'exists');
let {value,rev}=await read();
assert.equal(rev,2);
assert.deepEqual(value.products,data.products);
assert.equal(value.navHistory.length,2);
const n=value.navHistory.at(-1);
assert.equal(n.cny,6340);assert.equal(n.byRegion.us,840);assert.equal(n.byType.in_transit,5000);
assert.equal(n.date,date);assert.equal(n.source,'automatic');assert.equal(n.estimated,true);
assert.equal(n.recordedAt,new Date(now).toISOString());
assert.equal(value.dailyNav.reports[0].lines.length,4);
for(const day of [1,2,3])assert.equal(await run(day*86400000),'saved');
value=(await read()).value;
assert.equal(value.navHistory.length,5);assert.equal(value.dailyNav.reports.length,2);
const manual={...data,navHistory:[{date,cny:321}]};
await seed(manual);assert.equal(await run(),'exists');assert.deepEqual((await read()).value,manual);
await seed({...data,dailyNav:{skip:date}});assert.equal(await run(),'exists');
await seed(data);
assert.equal(await run(0,{refresh:async d=>{db.exec('UPDATE cloud_ledger SET revision=2');return refresh(d);}}),'conflict');
assert.deepEqual((await read()).value,data);
await assert.rejects(run(0,{refresh:async d=>({...await refresh(d),fx:{}})}));
assert.deepEqual((await read()).value,data);
const fallback=await refreshDailyQuotes(data,now,async()=>{throw Error('offline')});
assert.ok(fallback.references>=2);assert.equal(buildDailyNav(data,fallback,now).entry.cny,6270);
const market=await refreshDailyQuotes(data,now,async url=>{
 const sym=decodeURIComponent(url.split('/').at(-1).split('?')[0]);
 if(!['EX','CNY=X','AUDUSD=X'].includes(sym))return new Response('',{status:502});
 const meta={symbol:sym,currency:sym==='CNY=X'?'CNY':'USD',regularMarketTime:now/1000-20,regularMarketPrice:({'CNY=X':6.5,'AUDUSD=X':.7,EX:60})[sym]};
 return Response.json({chart:{result:[{meta}]}});
});
assert.equal(market.fx.USD,6.5);assert.equal(market.products[2].currentPrice,60);assert.equal(data.products[2].currentPrice,50);
const aud='https://lee-dmo.pages.dev/api/daily-nav';
assert.equal((await onRequest({request:new Request(aud,{method:'POST'}),env})).status,403);
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);
const jwks=async()=>Response.json({keys:[{...publicKey,kid:'test'}]});
const b64=s=>Buffer.from(JSON.stringify(s)).toString('base64url');
const repo='tartgo315-commits/lee';
async function verify(changes={},otherKey=false){
 const payload={iss:'https://token.actions.githubusercontent.com',aud,repository:repo,repository_id:'1184373083',repository_owner_id:'268928292',ref:'refs/heads/main',workflow_ref:repo+'/.github/workflows/daily-nav.yml@refs/heads/main',iat:now/1000,exp:now/1000+300,event_name:'schedule',...changes};
 const s=b64({alg:'RS256',kid:'test'})+'.'+b64(payload);
 const sig=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,Buffer.from(s)));
 if(otherKey)sig[0]^=1;
 return schedulerEvent('Bearer '+s+'.'+sig.toString('base64url'),now,jwks);
}
assert.equal(await verify(),'schedule');
assert.equal(await verify({event_name:'push'}),'push');
for(const bad of [{event_name:'pull_request'},{ref:'refs/heads/other'},{repository_id:'0'},{aud:'invalid'},{exp:0},{workflow_ref:'wrong'}])assert.equal(await verify(bad),null);
assert.equal(await verify({},true),null);
for(const file of ['functions/api/daily-nav.js','functions/_daily-nav.js','functions/_daily-quotes.js'])assert.equal(fs.readFileSync(file,'utf8'),fs.readFileSync('public/'+file,'utf8'));
console.log('PASS daily cloud snapshot, concurrent writes, manual records, quoted and reference prices, OIDC and read-only checks');
