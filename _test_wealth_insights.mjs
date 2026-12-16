import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {fetchBtcUsd} from './functions/_btc-quote.js';
const c=vm.createContext({Date,Intl,console});
c.window=c;
for(const f of ['calculation-engine','movement-engine','ledger-workflows','portfolio-metrics','wealth-insights','index-weights']){
  const src=fs.readFileSync(f+'.js','utf8');
  assert.equal(src,fs.readFileSync('public/'+f+'.js','utf8'));
  vm.runInContext(src,c);
}
const {WealthMath:W,WealthMovements:V,LedgerWorkflows:L,PortfolioMetrics:M,WealthInsights:I}=c;
const meta=(id,date='2026-12-14')=>({id,date,today:date,timestamp:date+'T09:30:00Z',reason:'Test'});
const plan={plans:['017641','016452'].map(code=>({code,amount:10,accounts:2,active:true})),days:242,years:30,opening:0,rates:[3,6,9]};
const start={products:[{type:'cash',id:1,currency:'CNY',amount:30000,region:'cn',account:'cash'}],movementLog:[],cashFlows:[],navHistory:[],fx:{AUD:5,USD:7},investmentPlan:plan,performanceTracking:{startDate:'2026-12-01',confirmed:true,openingCny:30000}};
const rows=d=>d.products.map(product=>({product,valuation:W.productValue(product,d)}));
const info=d=>W.summary(d.products,d);
const gain=d=>W.performance(d.performanceTracking,d.cashFlows,info(d).knownCny,'2026-12-31',true,d.movementLog);
const opened=M.dcaSave(start,null,meta('open','2026-12-12'));
assert.equal(gain(opened).available,false);
assert.equal(I.parts(opened.products[1],info(opened).rows[1])[0][0],'in_transit');
const confirmed=M.confirmOrigin(opened,{...meta('resolve'),method:'external',when:'2026-12-10'});
assert.equal(info(confirmed).knownCny,40000);
assert.equal(gain(confirmed).profit,0);
assert.equal(gain(V.reverse(confirmed,'resolve','now')).available,false);
assert.equal(M.confirmOrigin(opened,{...meta('internal'),method:'internal'}).cashFlows.length,0);
assert.throws(()=>M.confirmOrigin(confirmed,{...meta('again'),method:'internal'}));
const a={cash:4600,funds:420,pending:0,nd:200,ndCost:190,spCost:210},b={cash:4600,funds:415,pending:0,nd:195};
const checked=M.dcaSave(confirmed,[a,b],meta('one'));
assert.equal(gain(checked).profit,35);
assert.equal(L.accountStatus(checked,'2026-12-14').filter(a=>a.status==='已核对').length,2);
assert.equal(M.dcaSummary(checked.dcaState.accounts).gain,35);
assert.equal(I.income(checked,rows(checked),'2026-12-14').spendable,30000);
const addA={...a,cash:5600};
const later={...meta('two','2026-12-15'),adjust:[1000,0],flowDate:'2026-12-15'};
const external=M.dcaSave(checked,[addA,b],{...later,funding:'external'});
assert.equal(gain(external).profit,35);
assert.equal(external.cashFlows.length,2);
assert.equal(M.dcaSummary(external.dcaState.accounts).gain,35);
assert.equal(M.dcaSummary(external.dcaState.accounts).principal,11000);
const fromCash=M.dcaSave(checked,[addA,b],{...later,funding:'p:1'});
assert.equal(fromCash.products[0].amount,29000);
assert.equal(gain(fromCash).profit,35);
assert.equal(fromCash.cashFlows.length,1);
const back=V.reverse(fromCash,'two','now');
assert.equal(back.products[0].amount,30000);
assert.equal(M.dcaSummary(back.dcaState.accounts).gain,35);
const withdraw=M.dcaSave(external,[a,b],{...meta('three','2026-12-16'),adjust:[-1000,0],funding:'external',flowDate:'2026-12-16'});
assert.equal(gain(withdraw).profit,35);
assert.equal(M.dcaSummary(withdraw.dcaState.accounts).principal,10000);
assert.throws(()=>M.dcaSave(checked,[addA,b],later));
assert.throws(()=>M.dcaSave(checked,[{...a,nd:421},b],later));
assert.throws(()=>M.dcaSave(checked,[addA,b],{...later,adjust:[31000,0],funding:'p:1'}));
const p=checked.products.find(p=>p.type==='cash'&&p.dcaSlot==='A');
const funded=V.apply(checked,V.prepare(checked,'p:'+p.id,{...p,amount:5600},{...later,kind:'deposit',confirmed:true}));
const linked=M.dcaSave(funded,[addA,b],meta('linked','2026-12-16'));
assert.equal(M.dcaSummary(linked.dcaState.accounts).gain,35);
assert.equal(linked.cashFlows.length,2);
const paused=structuredClone(plan);paused.plans[0].active=false;
assert.equal(M.dcaSummary([a,b],paused).accounts[0].days,460);
paused.plans[1].accounts=1;paused.plans[1].slot='B';
assert.equal(M.dcaSummary([a,b],paused).accounts[0].days,null);
assert.equal(M.dcaBudget(paused).days,500);
const etf=M.overlap(rows(checked),c.IndexWeights);
assert.equal(etf.total,835);
assert.equal(etf.nd,395);
assert.equal(etf.sp,440);
assert.equal(I.stress(rows(checked),I.scenarios[0]).lo,-83.5);
const merged=M.dcaSave(confirmed,[{cash:4600,funds:400,pending:10},b],meta('x'));
assert.equal(M.overlap(rows(merged),c.IndexWeights).unsplit,400);
assert.equal(I.stress(rows(merged),I.scenarios[1]).lo,-(400*.35+195*.35+220*.15));
assert.ok(I.checks(checked,rows(checked),info(checked),'2027-02-01',c.IndexWeights).some(x=>x.action==='plan'));
assert.ok(W.productValue({type:'fund_cn',fundShares:1,fundPrice:1,fundQuoteType:'estimate'},{}).estimated);
console.log('PASS principal, funding paths, review, undo, schedules, look-through and liquidity');
const data={...start,products:[{id:1,type:'stock_us',ticker:'VOO',currentPrice:100,shares:1},{id:2,type:'cash',currency:'CNY',amount:2000}]};
const base={date:'2026-12-13',complete:true,cny:2700,fx:data.fx,report:I.capture(rows(data),data,'2026-12-13')};
const now={...data,fx:{USD:7.1,AUD:5},products:[{...data.products[0],currentPrice:110},{...data.products[1],amount:3000}],cashFlows:[{id:'f',currency:'CNY',type:'deposit',amount:1000,date:'2026-12-14'}]};
const periods=I.periods(now,rows(now),info(now),'2026-12-14',base);
assert.equal(periods.daily.gain,81);
assert.equal(periods.daily.fx,10);
assert.equal(periods.daily.groups['美股及 ETF'],71);
assert.equal(periods.daily.other,0);
assert.equal(I.periods(now,rows(now),info(now),'2026-12-15',base).daily,null);
assert.equal(I.periods(now,rows(now),info(now),'2026-12-14',{...base,complete:false}).daily,null);
assert.equal(I.budget(now,rows(now),info(now),'2026-12-14',1000).months,3);
assert.equal(I.stress(rows(now),I.scenarios[4]).lo,W.round(781*(.70*.92-1)));
const interest={...now,movementLog:[{kind:'interest',currency:'USD',delta:10,date:'2026-12-14'}]};
assert.equal(I.income(interest,rows(interest),'2026-12-14').annual,71);
console.log('PASS daily bridge, no invented history, budget and correlated shocks');
{
  const cash=(currency,amount)=>({type:'cash',id:currency,currency,amount});
  const snap=(date,usd,aud,u,a)=>{
    const d={fx:{USD:usd,AUD:aud},products:[cash('USD',u),cash('AUD',a)]};
    return {date,cny:info(d).knownCny,fx:d.fx,report:I.capture(rows(d),d,date)};
  };
  const first=snap('2025-08-22',7,4.5,500,200);
  const year=snap('2025-12-31',7.1,4.5,100,300);
  const month=snap('2026-11-30',7.2,4.4,200,100);
  const prior=snap('2026-12-13',7.3,4.6,250,100);
  const d={products:[cash('USD',1000),cash('AUD',200),cash('CNY',800)],fx:{USD:7.2,AUD:4.7},
    navHistory:[prior,year,month,first,{...first,date:'2026-12-14'},{...first,date:'2099-02-01'}]};
  const fx=(ledger,day='2026-12-14',local=[])=>I.currencyPeriods(ledger,rows(ledger),info(ledger),day,local);
  const frozen=JSON.stringify(d);
  const values=fx(d);
  assert.deepEqual(Array.from(values,x=>x.label),['今日','本月','全年','全部']);
  assert.deepEqual(Array.from(values,x=>x.total),[-15,25,5,55]);
  assert.equal(values[0].usd,-25);
  assert.equal(values[0].aud,10);
  assert.ok(values.every(x=>x.historical&&!x.partial&&x.total===W.sum([x.usd,x.aud])));
  const legacy={...d,navHistory:[{...year,report:null},month,prior]};
  const alt=fx(legacy);
  assert.ok(alt[0].historical&&alt[1].historical&&!alt[2].historical);
  assert.equal(alt[2].total,140);
  assert.equal(alt[3].date,year.date);
  assert.equal(fx({...legacy,performanceTracking:{confirmed:true,startDate:month.date,openingCny:1}})[3].total,25);
  const short=fx({...d,navHistory:[prior]});
  assert.ok(short[1].partial&&short[2].partial&&!short[0].partial);
  assert.equal(fx({...d,navHistory:[month]})[0].total,null);
  assert.equal(fx({...d,navHistory:[]},'2026-12-14',[prior])[0].total,-15);
  const auto={...prior,report:undefined,source:'automatic',recordedAt:'2026-12-13T14:00:00Z'};
  const automatic={...d,navHistory:[auto],dailyNav:{reports:[{...prior.report,recordedAt:auto.recordedAt}]}};
  assert.equal(fx(automatic)[0].total,-15);
  assert.equal(fx({...d,navHistory:[{...prior,fx:{USD:7}}]})[0].total,null);
  assert.equal(fx({...d,navHistory:[{...prior,complete:false}]})[0].total,null);
  assert.ok(fx({...d,fx:{USD:7.2}}).every(r=>r.total==null));
  assert.ok(fx({...d,navHistory:[]}).every(r=>r.total==null));
  assert.equal(fx({...d,fx:prior.fx})[0].total,0);
  assert.equal(fx({...d,navHistory:[snap(prior.date,7.1,4.7,.15,0)]})[0].usd,.02);
  assert.deepEqual(Array.from(fx(d,'2026-01-01'),x=>x.total),[70,70,70,120]);
  const leap=fx({...d,navHistory:[{...month,date:'2024-02-29'}]},'2024-03-01');
  assert.equal(leap[0].total,30);assert.equal(leap[1].total,30);
  assert.equal(JSON.stringify(d),frozen);
  console.log('PASS four FX periods, changing balances, historical and fixed holdings, partial and missing baselines');
}
{
  const d={...start,performanceTracking:{confirmed:true,openingCny:100000,startDate:'2026-06-01'},
    products:[{...start.products[0],amount:135000}],cashFlows:[
      {date:'2026-06-06',type:'withdrawal',currency:'CNY',amount:2000,id:'w'},
      {date:'2026-06-11',type:'deposit',currency:'CNY',amount:20000,id:'d'}
    ],navHistory:[{date:'2026-05-31',cny:100000}]};
  const summary=data=>I.periods(data,rows(data),info(data),'2026-06-30').display;
  for(const period of Object.values(summary(d))){
    assert.equal(period.gain,17000);
    assert.equal(W.round(period.capital),111066.67);
    assert.equal(W.round(period.rate*100),15.31);
  }
  assert.equal(periods.display.latest.rate,81/2700);
  assert.equal(summary({...d,cashFlows:[],performanceTracking:null,navHistory:[{date:'2026-06-29',cny:0}]}).total.rate,null);
  const excluded={...d,performanceTracking:{...d.performanceTracking,includedFlowIds:['d']}};
  assert.equal(summary(excluded).total.capital,98400);
  console.log('PASS flow-weighted period returns, zero denominator, tracking and snapshot boundaries');
}
const ts=Date.now();
async function price(values){
  return fetchBtcUsd(async u=>{
    if(u.includes('coinbase'))return Response.json({price:values[1],time:new Date(ts).toISOString()});
    if(u.includes('coingecko'))return Response.json({bitcoin:{usd:values[2],last_updated_at:ts/1000}});
    return Response.json({timestamp:ts/1000,last:values[0]});
  },()=>ts);
}
const tick=await price([56000,50100,50000]);
assert.equal(tick.confirmedBy.length,2);
assert.ok(tick.usd<=50100);
assert.equal(await price([56000,50100,0]),null);
assert.equal((await price([50000,50010,50005])).usd,50005);
console.log('PASS BTC consensus and divergence');

// Simulated irregular ledger. The comparison view never unblocks formal performance.
const reviewed=structuredClone(opened);
reviewed.navHistory=[{date:'2026-03-02',cny:20000},{date:'2026-12-02',cny:30000}];
reviewed.cashFlows=[{id:'a',type:'deposit',amount:300,currency:'AUD',fxToCny:4.5,date:'2026-12-05'},
  {id:'b',type:'withdrawal',amount:500,currency:'CNY',date:'2026-12-13'}];
reviewed.products[0].amount=30900;
reviewed.movementLog.push({id:'cost',kind:'correction',date:'2026-12-06',reviewRequired:true,changes:[]});
const compare=(ledger,local,date='2026-12-14')=>I.periods(ledger,rows(ledger),info(ledger),date,local);
const frozen=JSON.stringify(reviewed);
const res=compare(reviewed);
assert.equal(JSON.stringify(reviewed),frozen);
assert.equal(res.perf.available,false);
assert.equal(res.daily,null);
assert.equal(res.annual,null);
assert.equal(res.display.latest.title,'近12天收益');
assert.equal(res.display.latest.gain,50);
assert.equal(res.display.year.title,'本年已记录收益');
assert.equal(res.display.year.gain,10050);
assert.equal(res.display.year.date,'2026-03-02');
assert.equal(res.display.total.date,'2026-12-01');
assert.equal(res.display.total.gain,50);
for(const r of Object.values(res.display)){
  assert.equal(r.net,850);assert.equal(r.principal,10000);assert.ok(r.estimated);
  assert.equal(r.gain,W.sum([40900,-r.opening,-r.net,-r.principal]));
}
const priorDay={date:'2026-12-13',cny:40898.25,complete:true,fx:reviewed.fx,report:I.capture(rows(reviewed),reviewed,'2026-12-13')};
const tomorrow=compare(reviewed,priorDay).display.latest;
assert.equal(tomorrow.title,'今日收益');
assert.equal(tomorrow.gain,1.75);
assert.equal(tomorrow.principal,0);
assert.equal(tomorrow.net,0);
assert.equal(compare(confirmed).display.total.principal,0);
assert.equal(compare(confirmed).display.total.gain,0);
assert.equal(compare(confirmed).display.total.net,10000);
const linkedFlow=structuredClone(reviewed);
linkedFlow.cashFlows.push({id:'movement:open',date:'2026-12-12',type:'deposit',currency:'CNY',amount:10000});
assert.equal(compare(linkedFlow).display.total.principal,0);
assert.equal(compare(linkedFlow).display.total.gain,50);
const yearly=structuredClone(reviewed);yearly.navHistory.push({date:'2025-12-31',cny:18000});
assert.equal(compare(yearly).display.year.gain,12050);
assert.equal(compare(yearly).display.year.title,'今年收益');
const reverted=V.reverse(opened,'open','now');
assert.equal(compare(reverted).display.total.principal,0);
assert.equal(compare(reverted).display.total.gain,0);
const noStart={...reviewed,performanceTracking:null};
assert.equal(compare(noStart).display.total.date,'2026-03-02');
assert.equal(compare({...noStart,navHistory:[]}).display.total,null);
assert.equal(I.periods(reviewed,rows(reviewed),{...info(reviewed),complete:false},'2026-12-14').display.year,null);
assert.equal(compare({...reviewed,cashFlows:[{...reviewed.cashFlows[0],fxToCny:null}]}).display.latest,null);
const restarted=structuredClone(reviewed);
restarted.performanceTracking={confirmed:true,startDate:'2026-12-13',openingCny:40900,includedFlowIds:['b'],movementBaselineIds:['open','cost']};
assert.equal(compare(restarted).display.total.gain,0);
assert.equal(compare(restarted).display.total.net,0);
assert.equal(compare(restarted).display.total.estimated,true); // DCA holdings still estimated
assert.equal(compare(start).display.total.estimated,false);
console.log('PASS missing dates, tracked start, DCA principal, resolved/reversed flows and strict isolation');

// Render a mock homepage, including the day rollover on a device with no manual snapshot.
let day='2026-12-14';
const dom=Object.fromEntries(['wi-home','wi-strip','pa-tabs','pa-body','pa-sub','page-analysis'].map(id=>[id,{dataset:{},classList:{contains:()=>true},querySelectorAll:()=>[],addEventListener(){}}]));
const store=new Map();
Object.assign(c,{D:reviewed,document:{getElementById:id=>dom[id],addEventListener(){}},
 localStorage:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)},
 today:()=>day,currentIntelligenceRows:()=>rows(reviewed),valuationStatus:()=>info(reviewed),valuationContext:()=>reviewed});
vm.runInContext(fs.readFileSync('public/portfolio-analysis.js','utf8'),c);
c.PortfolioAnalysis.dashboard();
const cards=dom['wi-home'].innerHTML;
assert.match(cards,/可用现金.*¥30,900.*75.6%/);
assert.match(cards,/wi-rate.*汇率影响.*今日.*本月.*全年.*全部/);
for(const term of ['近12天收益 · 估算','本年已记录收益 · 估算','累计收益 · 估算','+¥50.00','+¥10,050.00','补记本金 ¥10,000.00'])assert.ok(cards.includes(term),term);
c.PortfolioAnalysis.render();
assert.match(dom['pa-body'].innerHTML,/收益计算明细/);
assert.match(dom['pa-body'].innerHTML,/起始日/);
assert.match(dom['pa-body'].innerHTML,/收益率.*加权本金.*汇率影响估算.*美元贡献.*澳元贡献/);
assert.equal(JSON.stringify(reviewed),frozen);
day='2026-12-15';reviewed.products[0].amount+=18;
c.PortfolioAnalysis.dashboard();
assert.match(dom['wi-home'].innerHTML,/今日收益/);
assert.match(dom['wi-home'].innerHTML,/\+¥18.00/);
console.log('PASS dashboard rendering, calculation details, local rollover and no ledger mutations');

const html=fs.readFileSync('public/index.html','utf8');
for(const file of ['index.html','lee wealth.html'])assert.equal(html,fs.readFileSync(file,'utf8'));
for(const name of ['ov-nav-lbl','ov-range-gain','perf-start','perf-opening'])dom[name]={style:{}};
Object.assign(c,{calculationMessage:()=>{},fc:(n,cur,d)=>'¥'+n.toFixed(d)});
for(const fn of ['renderNavMiniChart','useSnapshotOpening']){
 const start=html.indexOf('function '+fn+'(');
 assert.ok(start>=0);
 vm.runInContext(html.slice(start,html.indexOf('\n}',start)+2),c);
}
const preserved=JSON.stringify(reviewed);
c.renderNavMiniChart(9999);
assert.match(dom['ov-range-gain'].textContent,/ALL 累计收益估算 · 2026-12-01 起 \+¥68.00/);
assert.match(dom['ov-nav-lbl'].textContent,/2026-03-02 \+¥20918.00/);
for(const days of [30,90]){
 c.renderNavMiniChart(days);
 assert.match(dom['ov-range-gain'].textContent,/区间收益估算 · 2026-12-02 起 \+¥68.00/);
 assert.match(dom['ov-nav-lbl'].textContent,/2026-12-02 \+¥10918.00/);
}
dom['perf-start'].value='2025-03-02';
dom['perf-opening'].value='30000';
c.useSnapshotOpening(true);
assert.equal(dom['perf-opening'].value,'');
dom['perf-start'].value='2026-03-02';
c.useSnapshotOpening(true);
assert.equal(dom['perf-opening'].value,'20000.00');
assert.equal(JSON.stringify(reviewed),preserved);
const sameStart=structuredClone(reviewed);
sameStart.performanceTracking={confirmed:true,startDate:'2026-03-02',openingCny:20000};
c.D=sameStart;
c.renderNavMiniChart(9999);
const same=compare(sameStart,null,day).display;
assert.equal(same.total.gain,same.year.gain);
assert.equal(same.total.gain,10068);
assert.match(dom['ov-range-gain'].textContent,/2026-03-02 起 \+¥10068.00/);
c.valuationStatus=()=>({...info(sameStart),complete:false});
c.renderNavMiniChart(9999);
assert.equal(dom['ov-range-gain'].hidden,true);
assert.equal(dom['ov-range-gain'].textContent,'');
console.log('PASS ALL uses saved start, partial ranges use snapshots, asset deltas stay separate, stale date amounts clear');

// Exercise the real overview and history renderers with synthetic balances.
{
  const pt=(date,cny)=>({date,cny});
  const records=[pt('2026-12-10',100),pt('2026-12-02',80),pt('2026-10-15',120),
    pt('2026-03-30',160),pt('2026-03-31',160),pt('2026-12-11',''),pt('2026-12-16',9999),
    {...pt('2026-12-12',10),complete:false},pt('2026-12-14',-2),pt('2026-02-31',1)];
  const before=JSON.stringify(records);
  const ov=dom['ov-extremes']={},hist=dom['nav-extremes']={};
  const canvas={style:{},getContext:()=>({createLinearGradient:()=>({addColorStop(){}})})};
  dom['chart-ov']=canvas;dom['nav-chart-wrap']={};dom['nav-history-chart']=canvas;
  c.document.body={classList:{contains:()=>false}};
  const charts=[];
  let current=100;
  Object.assign(c,{D:{navHistory:records},PortfolioAnalysis:null,valuationStatus:()=>({complete:true,knownCny:current}),
    ovChart:null,__ovChartDays:null,__ovChartDark:null,_navChartInst:null,_navChartRange:'ALL',
    Chart:class{constructor(el,config){this.data=config.data;charts.push(this)}update(){}destroy(){}}});
  const navStart=html.indexOf('function renderNavChart(');
  vm.runInContext(html.slice(navStart,html.indexOf('\n}',navStart)+2),c);
  c.renderNavMiniChart(9999);
  assert.match(ov.innerHTML,/2026-03-30.*¥160\.00.*回撤 −37\.50%.*2026-12-02.*¥80\.00.*上涨 \+25\.00%/);
  assert.deepEqual([...charts.at(-1).data.datasets[0].pointRadius],[4.5,3,3,4.5,3,3]);
  c.renderNavMiniChart(90);
  assert.match(ov.innerHTML,/2026-10-15.*回撤 −16\.67%/);
  c.renderNavMiniChart(30);
  assert.match(ov.innerHTML,/2026-12-10.*回撤 0\.00%/);
  current=60;
  c.renderNavMiniChart(30);
  assert.equal(charts.length,3);
  assert.match(ov.innerHTML,/回撤 −40\.00%.*今日估值.*上涨 0\.00%.*较最低快照 ¥80\.00（2026-12-02）−25\.00%/);
  assert.deepEqual([...charts.at(-1).data.datasets[0].pointRadius],[3,4.5,4.5]);
  current=125;
  c.renderNavMiniChart(30);
  assert.match(ov.innerHTML,/今日估值.*回撤 0\.00%.*上涨 \+56\.25%.*较最高快照 ¥100\.00（2026-12-10）\+25\.00%/);
  assert.deepEqual([...charts.at(-1).data.datasets[0].pointRadius],[4.5,3,4.5]);
  c.valuationStatus=()=>({complete:false,knownCny:1});
  c.renderNavMiniChart(30);
  assert.doesNotMatch(ov.innerHTML,/今日估值/);
  assert.match(ov.innerHTML,/上涨 \+25\.00%.*2026-12-10 最新快照/);
  c.renderNavChart('ALL');
  assert.match(hist.innerHTML,/回撤 −37\.50%.*上涨 \+25\.00%.*2026-12-10 最新快照/);
  assert.match(hist.innerHTML,/高点至低点回撤 −50\.00%/);
  c.renderNavChart('3M');
  assert.match(hist.innerHTML,/2026-10-15.*回撤 −16\.67%/);
  const rising={};
  I.renderExtremes(rising,[pt('2026-06-01',80),pt('2026-07-01',120),pt('2026-08-01',100)]);
  assert.match(rising.innerHTML,/低点至高点上涨 \+50\.00%/);
  assert.equal(JSON.stringify(records),before);
  c.D={navHistory:[pt('2026-12-14',0),pt('2026-12-15',80)]};
  c.valuationStatus=()=>({complete:true,knownCny:100});
  c.renderNavMiniChart(30);
  assert.match(ov.innerHTML,/上涨 —.*较最高快照 ¥80\.00（2026-12-15）\+25\.00%/);
  assert.equal(c.D.navHistory[1].cny,80);
  c.D={navHistory:[pt('2026-12-10',100)]};
  c.renderNavMiniChart(30);
  assert.match(ov.innerHTML,/回撤 0\.00%.*上涨 0\.00%/);
  c.renderNavChart('3M');
  assert.equal(hist.hidden,true);
  assert.equal(hist.innerHTML,'');
  c.D={navHistory:[]};
  c.renderNavMiniChart(30);
  assert.equal(ov.hidden,true);
  assert.equal(ov.innerHTML,'');
  console.log('PASS asset range records, latest ratios, chart refresh, ties, zero base, incomplete and same-day valuations');
}
