import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parseIvv,parseQqq} from './functions/_index-funds.js';
const c=vm.createContext({window:{},Date});
for(const f of ['calculation-engine.js','portfolio-metrics.js','index-weights.js','ledger-safety.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);
const {PortfolioMetrics:M,WealthMath:W,LedgerSafety:L}=c;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
const ctx={fx:{USD:7,AUD:4.5}};
const row=(ticker,shares=10,costFxToCny=6.5)=>{
 const product={ticker,type:'stock_us',currentPrice:110,costPrice:100,shares,costFxToCny};
 return {product,valuation:W.productValue(product,ctx)};
};
const rows=[row('VOO'),row('NDQ.AX',10,4.8),row('QQQM'),row('IVV.AX',5,null),row('GOOG'),row('GOOGL',2),row('AAPL',0)];
const before=JSON.stringify(rows),a=M.attribution(rows,ctx);
near(a.positions[0].split.asset,650);near(a.positions[0].split.fx,550);near(a.positions[0].split.total,1200);
near(a.positions[1].split.fx,-330);near(a.asset+a.fx,a.total);
assert.equal(a.count,5);assert.equal(a.positions.length,6);
near(M.reprice({USD:7000},{USD:6},ctx.fx)[0].delta,1000);
assert.equal(M.reprice({USD:7000},{},ctx.fx)[0].delta,null);
console.log('PASS historical and current FX, partial basis and unpriced exposure');
const r=M.overlap(rows,c.window.IndexWeights);
assert.equal(r.pairs.length,6);
assert.equal(r.pairs.filter(x=>x.ratio===1).length,2);
assert.ok(r.shared>0&&r.shared<1);assert.ok(r.common>50);
near(r.companies.reduce((s,p)=>s+p.total,0),r.total);
near(r.companies.find(p=>p.name==='GOOG').direct,9240);
assert.equal(JSON.stringify(rows),before);
assert.throws(()=>parseIvv('Bad file'));assert.throws(()=>parseQqq({cusip:'QQQ',holdings:[]}));
console.log('PASS grouped ETF pairs, aggregate exposure, share class consolidation, no double counting');
const data={navHistory:[{date:'2026-10-31',cny:100},{date:'2026-11-01',cny:150},{date:'2026-11-02',cny:135},{date:'2026-11-03',complete:false,cny:1},{date:'2026-12-01',cny:1}],
performanceTracking:{confirmed:true,startDate:'2026-10-31',openingCny:100},cashFlows:[{type:'deposit',date:'2026-11-01',currency:'CNY',amount:50},{type:'withdrawal',date:'2026-11-03',currency:'USD',amount:5,fxToCny:7}]};
const points=M.series(data,'2026-11-03',{complete:true,knownCny:100});
assert.equal(points.length,4);
near(M.drawdown(points).max,1/3);
near(M.adjusted(data,points).max,.1);
assert.equal(M.adjusted({...data,performanceTracking:null},points),null);
assert.equal(M.adjusted({...data,movementLog:[{reviewRequired:true}]},points),null);
assert.equal(M.drawdown([{cny:1}]),null);
assert.equal(M.drawdown([{cny:0},{cny:1}]),null);
console.log('PASS total and cash-flow-adjusted drawdown, incomplete history and corrections');
const plan={plans:['017641','016452'].map(code=>({code,accounts:4,amount:10,active:true})),opening:5000,years:20,days:242,rates:[-1,0,6]};
const p=M.projection(plan);
near(p.daily,80);near(p.annual,19360);near(p.principal,392200);near(p.paths[1].balance,p.principal);
const factor=1.06**(1/12);
near(p.paths[2].balance,5000*1.06**20+19360/12*(factor**240-1)/(factor-1));
assert.ok(p.paths[0].gain<0);
plan.plans[0].active=false;near(M.projection(plan).annual,9680);
assert.throws(()=>M.projection({...plan,years:0}));
assert.throws(()=>M.projection({...plan,rates:[4,2,8]}));
console.log('PASS plan toggles, zero, negative and positive compounding and invalid inputs');
for(const [date,closed] of [['2026-12-13T10:00',true],['2026-12-14T09:09',true],['2026-12-14T09:10',false],['2026-12-14T22:29',false],['2026-12-14T22:30',true]]){
  const at=date+':00+08:00';
  assert.equal(L.ccbClosed(Date.parse(at)),closed);
  const snap=L.snapshotQuality([{type:'gold',grams:1,goldPrice:790,goldQuote:{price:790,source:'ccb_redemption',quoteAt:at}}],Date.parse(at));
  assert.equal(snap.estimated,closed);assert.equal(snap.quotes[0].status,closed?'closed':'fresh');
}
console.log('PASS CCB weekend and trading hour boundaries in China');
for(const f of ['portfolio-metrics.js','portfolio-analysis.js','portfolio-analysis.css','index-weights.js','functions/_index-funds.js','functions/api/index-funds.js','ledger-safety.js','index.html']){
  assert.deepEqual(fs.readFileSync(f),fs.readFileSync('public/'+f),f);
}
