import test from 'node:test';
import assert from 'node:assert/strict';
import {supplyData,latestFiling,circleRequest} from './functions/api/circle-monitor.js';
const now=Date.parse('2026-12-19T15:00:00Z'),day=86400000;
function rows(mult){
 return Array.from({length:366},(_,i)=>({date:String((Date.parse('2026-12-19')-(365-i)*day)/1000),totalCirculating:{peggedUSD:mult*(100+i)}}));
}
const total=rows(4),usdc=rows(1),sec={filings:{recent:{form:['4','10-Q'],reportDate:['2026-12-10','2026-09-30'],filingDate:['2026-12-11','2026-11-04'],accessionNumber:['0001876042-26-000312','0001876042-26-000311'],primaryDocument:['form4.xml','report.htm']}}};
test('matched observations, 365-day changes and exact share',()=>{
 const x=supplyData(total,usdc,now);
 assert.equal(x.history.length,366);assert.equal(x.observed,'2026-12-19');assert.equal(x.latest.share,25);assert.equal(x.changes[30].share,0);assert.ok(x.changes[365].usdc>0);
});
test('incomplete or old observations rejected',()=>{
 assert.throws(()=>supplyData([],usdc,now));assert.throws(()=>supplyData(total.slice(0,100),usdc,now));
});
test('periodic filing is identified rather than insider transaction',()=>{
 assert.equal(latestFiling(sec,now).date,'2026-09-30');
});
test('independent source failure and stale data recovery',async()=>{
 const get=async u=>u.includes('data.sec.gov')?Promise.reject(Error()):u.includes('?')?usdc:total;
 const req=new Request('https://circle-regression.test/api/circle-monitor');
 const data=await (await circleRequest(req,{get,now,cache:null})).json();
 assert.equal(data.supply.latest.share,25);assert.equal(data.filing.unavailable,true);
 const stale=await (await circleRequest(req,{get:async()=>{throw Error()},now:now+16*60000,cache:null})).json();
 assert.equal(stale.supply.stale,true);assert.equal(stale.supply.latest.share,25);
 assert.equal((await circleRequest(new Request(req.url,{method:'POST'}),{get,now,cache:null})).status,405);
});
