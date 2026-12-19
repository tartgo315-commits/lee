import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const date='2026-03-04';
const snapshot=(date,cny,rate)=>({date,cny,complete:true,fx:{USD:rate,AUD:5}});
const state={complete:true,knownCny:1250,estimated:[]};
function dashboard(){
  const D={navHistory:[snapshot('2025-12-31',950,6.6),snapshot('2026-02-28',1000,6.8),
    snapshot('2026-03-03',1200,6.9)],cashFlows:[{type:'deposit',id:'one',currency:'CNY',amount:200,date:'2026-03-02'}],
    fx:{USD:7,AUD:5},products:[{type:'cash',amount:100,currency:'USD',id:1},{type:'cash',amount:550,currency:'CNY',id:2}],
    movementLog:[]};
  const c=vm.createContext({Intl,Date,D,console});
  c.window=c;
  for(const f of ['calculation-engine','portfolio-metrics','wealth-insights','portfolio-analysis','ocean-overview']){
    const src=fs.readFileSync(f+'.js','utf8');
    assert.equal(src,fs.readFileSync('public/'+f+'.js','utf8'));
    if(f==='portfolio-analysis')c.document={addEventListener(){}};
    vm.runInContext(src,c);
  }
  c.currentIntelligenceRows=()=>D.products.map(product=>({product,valuation:c.WealthMath.productValue(product,D)}));
  c.localStorage={getItem(){return null;}};
  return {D,view:(range,valuation=state)=>c.OceanOverview.period(range,date,valuation),context:c};
}
test('calendar cutoffs, deposit exclusion and FX all use the same opening dates',()=>{
  const {D,view}=dashboard(),before=JSON.stringify(D);
  for(const [range,start,gain,fx] of [['today','2026-03-03',50,10],['month','2026-02-28',50,20],
      ['year','2025-12-31',100,40],[9999,'2025-12-31',100,40]]){
    const r=view(range);
    assert.equal(r.report.date,start);
    assert.equal(r.report.gain,gain);
    assert.equal(r.fx.date,start);
    assert.equal(r.fx.total,fx);
  }
  assert.equal(view(30).report.gain,50);
  assert.equal(view(90).report.gain,100);
  assert.equal(JSON.stringify(D),before);
});
test('partial month, missing yesterday and invalid snapshots do not become full-period figures',()=>{
  const {D,view}=dashboard();
  D.navHistory=[snapshot('2026-03-01',1000,6.8),{...snapshot('2026-03-03',1100,6.7),complete:false},
    snapshot('2026-03-08',99999,9)];
  assert.equal(view('month').partial,true);
  assert.equal(view('year').partial,true);
  assert.equal(view('month').report.date,'2026-03-01');
  assert.equal(view('today').report,null);
  assert.equal(view('today').fx.total,null);
  assert.equal(view('month',{...state,complete:false}).report,null);
  D.navHistory=[];
  for(const range of ['month','year','today',9999])assert.ok(!view(range).report);
});
test('local previous-day valuation is available without writing to the account or browser',()=>{
  const {D,view,context}=dashboard();
  D.navHistory=[];
  const before=JSON.stringify(D);
  context.localStorage={getItem:()=>JSON.stringify({zone:'Asia/Shanghai',last:snapshot('2026-03-03',1210,6.8)})};
  assert.equal(view('today').report.gain,40);
  assert.equal(view('today').fx.total,20);
  assert.equal(JSON.stringify(D),before);
});
test('published entry points and new resources agree',()=>{
  for(const f of ['index.html','ocean-overview.css','ocean-overview.js','market-board.js','portfolio-analysis.js']){
    assert.equal(fs.readFileSync(f,'utf8'),fs.readFileSync('public/'+f,'utf8'));
  }
  assert.equal(fs.readFileSync('index.html','utf8'),fs.readFileSync('lee wealth.html','utf8'));
});
