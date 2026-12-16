/* Reporting only. All values are CNY unless the row explicitly says otherwise. */
(function(root){
'use strict';
const W=root.WealthMath,M=root.PortfolioMetrics;
const sum=(arr,fn)=>W.sum(arr.map(fn));
const days=(a,b)=>W.dayIndex(a)-W.dayIndex(b);
const live=e=>e&&!e.reversedAt;
function parts(p,v){
  if(p.type!=='other'||!p.dcaSlot)return [[p.type,v.cny]];
  if(p.dcaEstimated)return [['in_transit',v.cny]];
  const pending=p.dcaPending;
  if(pending==null||W.sum([p.dcaFunds,pending])!==v.cny)return [['other',v.cny]];
  return [['fund_cn',p.dcaFunds],['in_transit',pending]];
}
function rowType(p){
  if(p.type==='stock_us')return W.stockIdentity(p).market==='ASX'?'澳股及 ETF':'美股及 ETF';
  return ({fund_cn:'国内基金',gold:'黄金',term_deposit:'定存应计'})[p.type]||null;
}
function capture(rows,data,date){
  const lines=rows.filter(r=>r.valuation.complete).map(({product:p,valuation:v,key})=>({
    k:key||'asset:'+p.id,g:rowType(p),c:v.currency,n:v.quantity??null,a:W.round(v.amount),v:v.cny,
    symbol:p.type==='stock_us'?W.stockIdentity(p).ticker:p.fundCode||p.type
  }));
  return {date,lines,events:(data.movementLog||[]).filter(live).map(e=>e.id),
    flows:(data.cashFlows||[]).filter(f=>f.date<=date).map(f=>[f.id,f.date,f.type,f.amount,f.currency,f.fxToCny])};
}
function flowValue(f){
  const rate=W.fxRate(f.currency,{[f.currency]:f.fxToCny});
  if(!(rate>0)||!(W.number(f.amount)>0)||!['deposit','withdrawal'].includes(f.type))return null;
  return W.multiply(f.amount,rate)*(f.type==='deposit'?1:-1);
}
function snapshotReport(data,base){
  return base.report||(base.source==='automatic'?data.dailyNav?.reports?.find(r=>r.date===base.date&&r.recordedAt===base.recordedAt):undefined);
}
function change(data,rows,state,date,base){
  if(!base||!state.complete||base.complete===false||W.dayIndex(base.date)==null||base.date>=date||W.number(base.cny)==null)return null;
  const old=snapshotReport(data,base),delta=W.sum([state.knownCny,-base.cny]),blocked=reason=>({date:base.date,delta,reason});
  if(old&&(!Array.isArray(old.lines)||!Array.isArray(old.events)||!Array.isArray(old.flows)))return blocked('快照明细不完整');
  const log=(data.movementLog||[]).filter(live),flows=data.cashFlows||[];
  if(flows.some(f=>W.dayIndex(f.date)===null))return blocked('流水日期有误');
  const events=log.filter(e=>old?!old.events.includes(e.id):e.date>base.date||e.date===base.date&&(!base.recordedAt||!e.timestamp||e.timestamp>base.recordedAt));
  if(old?.events.some(id=>!log.some(e=>e.id===id))||old?.flows.some(line=>!flows.some(f=>JSON.stringify([f.id,f.date,f.type,f.amount,f.currency,f.fxToCny])===JSON.stringify(line))))
    return blocked('快照中的流水或变动已被更改');
  if(events.some(e=>e.reviewRequired&&!e.reviewedAt||['correction','opening'].includes(e.kind)))return blocked('区间含补记或更正，请核实起点');
  if(!old&&flows.some(f=>f.date===base.date))return blocked('旧快照当天有流水，无法确认先后');
  if(old&&flows.some(f=>f.date<base.date&&!old.flows.some(([id])=>id===f.id)))return blocked('有补录的历史流水');
  const amounts=flows.filter(f=>f.date<=date&&(old?!old.flows.some(([id])=>f.id===id):f.date>base.date)).map(flowValue);
  if(amounts.includes(null))return blocked('流水金额或汇率不完整');
  const net=W.sum(amounts),gain=W.sum([delta,-net]),groups={};
  let fx=0;
  if(old){
    const current=capture(rows,data,date),map=new Map(old.lines.map(x=>[x.k,x]));
    for(const x of current.lines){
      const o=map.get(x.k);
      if(!o||x.symbol!==o.symbol||x.c!==o.c||x.n!==o.n||x.g!==o.g)continue;
      const prior=W.fxRate(x.c,base.fx),rate=W.fxRate(x.c,data.fx);
      if(!(prior&&rate))continue;
      const impact=W.round(o.a*(rate-prior));fx=W.sum([fx,impact]);
      if(x.g)groups[x.g]=W.sum([groups[x.g]||0,x.v,-o.v,-impact]);
    }
  }
  return {date:base.date,delta,net,gain,fx:old?fx:null,groups,other:W.sum([gain,-fx,...Object.values(groups).map(v=>-v)]),estimated:!!base.estimated||state.estimated.length>0};
}
// Comparisons for display only. Never confirm, rewrite, or synthesize ledger events.
// A tracking balance is pre-flow; a legacy snapshot is treated as end of day.
// A detailed snapshot records exactly which same-day movements it already saw.
function estimatePeriod(data,state,date,base,tracking=false){
  if(!state.complete||W.number(state.knownCny)==null||!base||base.complete===false||
     W.dayIndex(base.date)==null||base.date>date||W.number(base.cny)==null||base.cny<0)return null;
  const flows=data.cashFlows||[],log=data.movementLog||[],report=snapshotReport(data,base);
  if(!Array.isArray(flows)||!Array.isArray(log)||flows.some(f=>!f||W.dayIndex(f.date)==null))return null;
  if(report&&(!Array.isArray(report.events)||!Array.isArray(report.flows)||report.flows.some(f=>!Array.isArray(f))))return null;
  const seenFlows=new Set(tracking?data.performanceTracking?.includedFlowIds||[]:report?.flows.map(f=>f[0])||[]);
  const seenEvents=new Set(tracking?data.performanceTracking?.movementBaselineIds||[]:report?.events||[]);
  const inside=(day,id,seen)=>day<=date&&!seen.has(id)&&(day>base.date||day===base.date&&(tracking||!!report));
  const selected=flows.filter(f=>inside(f.date,f.id,seenFlows));
  const amounts=selected.map(flowValue);
  if(amounts.includes(null))return null;
  const net=W.sum(amounts);
  // Modified Dietz: external flows enter at day-end. A confirmed opening is
  // before its first day, unlike the closing balance of a saved snapshot.
  const length=days(date,base.date)+(tracking?1:0);
  const weighted=(amount,day)=>amount*days(date,day)/(length||1);
  let capital=W.round(base.cny)+amounts.reduce((v,a,i)=>v+weighted(a,selected[i].date),0);
  let pending=0;
  const added=[];
  for(const e of log){
    if(!live(e)||!inside(e.date,e.id,seenEvents)||!e.reviewRequired||e.kind==='trade'&&e.reviewedAt)continue;
    pending++;
    // Only the dedicated recurring-fund opening has a known principal.
    // Other trades/price/cash corrections are not additional external flows.
    if(e.kind!=='opening'||!Array.isArray(e.changes)||!e.changes.some(c=>c.ref==='s:dcaState'))continue;
    if(flows.some(f=>f.movementId===e.id||f.id==='movement:'+e.id||e.flow?.id&&e.flow.id===f.id))continue;
    for(const c of e.changes){
      const p=c.after;
      if(!c.before&&p?.dcaSlot&&p.currency==='CNY'&&W.number(p.amount)>0){
        added.push(p.amount);
        capital+=W.dayIndex(e.date)==null?NaN:weighted(W.round(p.amount),e.date);
      }
    }
  }
  const principal=W.sum(added),delta=W.sum([state.knownCny,-base.cny]);
  return {date:base.date,opening:W.round(base.cny),delta,net,principal,count:amounts.length,pending,
    gain:W.sum([delta,-net,-principal]),capital:length>0&&Number.isFinite(capital)&&capital>=.005?capital:null,estimated:true};
}
function comparisons(data,state,date,history,ref,yearBase,recent,annual,perf){
  const year=date.slice(0,4),t=data.performanceTracking;
  const start=t?.confirmed&&W.dayIndex(t.startDate)!=null&&t.startDate<=date&&W.number(t.openingCny)!=null&&t.openingCny>=0
    ?{date:t.startDate,cny:t.openingCny}:null;
  const first=history.at(-1),firstYear=history.filter(s=>s.date.startsWith(year+'-')).at(-1);
  const earliest=[firstYear,start?.date.startsWith(year+'-')?start:null].filter(Boolean).sort((a,b)=>a.date.localeCompare(b.date))[0];
  const yBase=yearBase||(start?.date===year+'-01-01'?start:earliest);
  function make(base,exact,mode){
    if(!base)return null;
    const tracking=base===start;
    const r=estimatePeriod(data,state,date,base,tracking);
    if(!r)return null;
    if(exact?.gain!=null){
      if(r.net!==exact.net||r.principal!==0)r.capital=null;
      r.gain=exact.gain;r.net=exact.net;r.principal=0;
      r.estimated=!!exact.estimated||!!r.pending;
    }
    const partial=mode==='year'&&base!==yearBase&&!(tracking&&base.date===year+'-01-01');
    const span=days(date,base.date);
    const title=mode==='latest'?(span===1?'今日收益':'近'+span+'天收益'):
      mode==='year'?(partial?'本年已记录收益':'今年收益'):'累计收益';
    const rate=r.capital!=null?r.gain/r.capital:null;
    return {...r,rate,mode,title,partial,span};
  }
  const exact=perf.available?{gain:perf.profit,net:W.sum([perf.deposits,-perf.withdrawals]),estimated:!!state.estimated?.length}:null;
  const total=make(start||first,exact,'total');
  const yearView=make(yBase,yBase===start?exact:annual,'year');
  const latest=make(ref,recent,'latest');
  return {latest,year:yearView,total};
}
function periods(data,rows,state,date,local,yearEnd){
  const history=(data.navHistory||[]).filter(p=>p&&W.number(p.cny)!=null&&p.cny>=0&&p.date<date&&p.complete!==false&&W.dayIndex(p.date)!=null).sort((a,b)=>b.date.localeCompare(a.date));
  const year=Number(date.slice(0,4)),prior=year-1+'-12-31';
  const prev=history[0],ref=local&&local.complete&&W.number(local.cny)!=null&&local.cny>=0&&W.dayIndex(local.date)!=null&&local.date<date&&(!prev||local.date>prev.date||local.date===prev.date&&local.recordedAt>prev.recordedAt)?local:prev;
  const recent=change(data,rows,state,date,ref);
  const tracking=data.performanceTracking;
  const perf=W.performance(tracking,data.cashFlows||[],state.knownCny,date,state.complete,data.movementLog||[]);
  const yearBase=history.find(x=>x.date===prior)||[yearEnd,local].find(b=>b?.date===prior&&b.complete!==false&&W.number(b.cny)!=null&&b.cny>=0);
  const y=change(data,rows,state,date,yearBase);
  const display=comparisons(data,state,date,history,ref,yearBase,recent,y,perf);
  return {display,recent,daily:recent&&days(date,recent.date)===1?recent:null,annual:y?.gain??(perf.available&&tracking.startDate===year+'-01-01'?perf.profit:null),perf,
    fxPeriods:currencyPeriods(data,rows,state,date,[local,yearEnd])};
}

// Translate USD and AUD balances to CNY. Never derive currency amounts from
// account regions (an Australian account may hold securities quoted in USD).
function currencyPeriods(data,rows,state,date,local=[]){
  const currencies=['USD','AUD'];
  const before=day=>new Date((W.dayIndex(day)-1)*86400000).toISOString().slice(0,10);
  const dates=new Map();
  for(const s of [...(data.navHistory||[]),...local]){
    if(!s||s.complete===false||W.dayIndex(s.date)==null||s.date>=date||W.number(s.cny)==null||s.cny<0)continue;
    const existing=dates.get(s.date);
    if(!existing||(s.recordedAt||'')>(existing.recordedAt||''))dates.set(s.date,s);
  }
  const points=[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const t=data.performanceTracking;
  const start=t?.confirmed&&W.dayIndex(t.startDate)!=null&&t.startDate<=date&&W.number(t.openingCny)!=null&&t.openingCny>=0?t.startDate:points[0]?.date;
  const ranges=[['今日',before(date)],['本月',before(date.slice(0,7)+'-01')],['全年',before(date.slice(0,4)+'-01-01')],['全部',start]];
  const balances=lines=>Object.fromEntries(currencies.map(c=>[c,lines.reduce((n,x)=>n+(String(x.c).toUpperCase()===c?Number(x.a):0),0)]));
  const current=balances(rows.map(({valuation:v})=>({c:v.currency,a:v.amount})));
  const history=points.map(s=>{
    const lines=snapshotReport(data,s)?.lines;
    const valid=Array.isArray(lines)&&lines.length&&lines.every(x=>x&&x.c&&W.number(x.a)!=null&&W.number(x.v)!=null)
      &&sum(lines,x=>x.v)===W.round(s.cny);
    return {date:s.date,fx:s.fx,amounts:valid?balances(lines):null};
  });
  const canPrice=(fx,amounts)=>currencies.every(c=>!amounts[c]||W.fxRate(c,fx)!=null);
  const hasRate=fx=>currencies.some(c=>W.fxRate(c,fx)!=null);
  const impact=(c,a,b,amount)=>amount?amount*(W.fxRate(c,b)-W.fxRate(c,a)):0;
  return ranges.map(([label,target])=>{
    const missing=reason=>({label,reason,total:null});
    if(!state.complete||!rows.length||rows.some(({valuation:v})=>!v.complete||W.number(v.amount)==null))return missing('当前估值不完整');
    const i=history.findIndex(s=>s.date>=target&&hasRate(s.fx)&&canPrice(s.fx,s.amounts||current));
    if(i<0)return missing(label==='今日'?'缺昨日汇率':'缺可比汇率');
    const base=history[i],partial=base.date!==target;
    // Use the same method throughout a period. Older daily snapshots can
    // retain rates after their individual position reports have expired.
    const segments=history.slice(i);
    const endFx=j=>j+1<segments.length?segments[j+1].fx:data.fx;
    const historical=segments.every((s,j)=>s.amounts&&canPrice(s.fx,s.amounts)&&canPrice(endFx(j),s.amounts));
    if(!historical&&(!canPrice(base.fx,current)||!canPrice(data.fx,current)))return missing('汇率不完整');
    if(!historical&&!currencies.some(c=>current[c]))return missing('缺历史外币余额');
    const values=currencies.map(c=>{
      const raw=historical?segments.reduce((v,s,j)=>v+impact(c,s.fx,endFx(j),s.amounts[c]),0)
        :impact(c,base.fx,data.fx,current[c]);
      // Avoid losing a cent at a half-cent boundary from binary FX subtraction.
      return W.round(raw.toFixed(8));
    });
    return {label,date:base.date,partial,historical,usd:values[0],aud:values[1],total:W.sum(values)};
  });
}
function underlying(p){
  if(p.type==='stock_us'){
    const t=W.stockIdentity(p).ticker;
    if(['NDQ.AX','QQQ','QQQM'].includes(t))return 'nd';
    if(['IVV.AX','IVV','VOO','SPY'].includes(t))return 'sp';
    return W.stockIdentity(p).market==='ASX'?'asx':'us';
  }
  if(p.type==='fund_cn')return ({'017641':'nd','016452':'sp'})[p.fundCode]||'fund';
  return p.type==='gold'?'gold':'other';
}
function exposures(rows){
  const result=[];
  for(const {product:p,valuation:v} of rows){
    if(!v.complete||!v.cny)continue;
    const add=(kind,cny,currency=v.currency)=>{if(cny)result.push({kind,cny,currency})};
    if(p.type==='other'&&p.dcaSlot){
      if(p.dcaEstimated){add('unclear',v.cny);continue;}
      const funds=p.dcaFunds??v.cny;
      if(p.dcaNd==null)add('blend',funds);
      else{add('nd',p.dcaNd);add('sp',W.sum([funds,-p.dcaNd]));}
      add('other',W.sum([v.cny,-funds]));
    }else add(underlying(p),v.cny);
  }
  return result;
}
const scenarios=[
  ['美股普跌',-10,-10,0,0,0,0],['科技股承压',-15,-35,0,0,0,0],
  ['金融危机',-45,-50,-30,0,0,0],['澳元贬值',0,0,0,0,0,-15],
  ['股汇金齐跌',-30,-40,-25,-15,-8,-12]
];
function stress(rows,scenario){
  const [,us,nd,asx,gold,usd,aud]=scenario;
  const legs=exposures(rows);
  function result(which){
    return sum(legs,l=>{
      const k=l.kind==='blend'?which:l.kind;
      const move=({sp:us,us,nd,asx,gold})[k]||0;
      const currency=['sp','nd','us'].includes(k)?'USD':l.currency;
      const fx=currency==='USD'?usd:currency==='AUD'?aud:0;
      return W.round(l.cny*((1+move/100)*(1+fx/100)-1));
    });
  }
  const a=result('sp'),b=result('nd');
  return {lo:Math.min(a,b),hi:Math.max(a,b),unknown:sum(legs.filter(x=>['unclear','fund'].includes(x.kind)),x=>x.cny)};
}
function income(data,rows,date){
  const first=date.slice(0,4)+'-01-01';
  const paid=(data.movementLog||[]).filter(e=>live(e)&&e.date>=first&&e.date<=date&&(e.kind==='interest'||e.maturity));
  const receipts=paid.map(e=>{
    const cur=e.maturity?.currency||e.currency,fx=W.fxRate(cur,data.fx);
    const net=e.maturity?W.sum([e.maturity.proceeds,-e.maturity.principal]):W.number(e.delta);
    return fx&&net!=null&&!e.maturity?.estimated?W.multiply(net,fx):null;
  });
  const spendable=sum(rows.filter(r=>r.product.type==='cash'&&!r.product.dcaSlot&&r.valuation.complete),r=>r.valuation.cny);
  const covered=receipts.filter(v=>v!==null),annual=covered.length?W.sum(covered):null;
  return {annual,monthly:annual===null?null:annual/Number(date.slice(5,7)),spendable,skipped:receipts.length-covered.length,count:covered.length};
}
function budget(data,rows,state,date,expense){
  const cash=income(data,rows,date),goal=data.goal,fx=W.fxRate(goal?.currency||'CNY',data.fx);
  const target=fx&&goal?.amount>0?W.multiply(goal.amount,fx):null;
  return {...cash,months:expense>0?cash.spendable/expense:null,target,
    gap:state.complete&&target!==null?Math.max(0,W.sum([target,-state.knownCny])):null,
    plan:state.complete?W.forecast(state.knownCny,target,data.goalPlan,date):null};
}
function checks(data,rows,state,date,weights){
  const alerts=[],add=(title,action,severity=1)=>alerts.push({title,action,severity});
  if(!state.complete)add(state.missing.length+' 项估值不完整','gain',2);
  const positions=rows.filter(r=>r.valuation.complete&&r.valuation.cny>0);
  let due=0,expired=0,duplicate=0,old=0,estimated=0;
  const keys=new Set();
  for(const {product:p,valuation:v} of positions){
    if(p.type==='term_deposit'){
      const end=p.tdContractEnd||p.tdEnd;
      if(W.dayIndex(end)!==null){const left=days(end,date);if(left<0)expired++;else if(left<=30)due++;}
    }
    if(v.estimated&&!p.dcaSlot)estimated++;
    if(['fund_cn','stock_us'].includes(p.type)&&W.dayIndex(p.updatedAt)!==null&&days(date,p.updatedAt)>5)old++;
    if(!p.dcaSlot){
      const token=p.type==='stock_us'?W.stockIdentity(p).ticker:p.fundCode||p.name;
      if(!token)continue;
      const key=JSON.stringify([p.region,p.account,p.type,token,v.currency,v.cny]);
      if(keys.has(key))duplicate++;keys.add(key);
    }
  }
  if(duplicate)add(duplicate+' 项同账户同名同额，检查是否重复','holdings',2);
  if(expired)add(expired+' 笔定存已过期','holdings',2);
  if(due)add(due+' 笔定存将在 30 天内到期','holdings');
  if(old)add(old+' 项行情日期超过 5 天','holdings');
  if(estimated)add(estimated+' 项采用估算或保留价格','gain');
  if(data.btcQuote?.quoteAt&&Date.now()-data.btcQuote.quoteAt>120000)add('BTC 报价已过期','btc');
  const s=data.dcaState;
  if(s?.estimated)add('两户定投待首次对账','plan');
  const tagged=(data.products||[]).filter(p=>p.dcaSlot&&p.type==='other');
  if(tagged.length&&positions.some(r=>r.product.type==='fund_cn'&&['016452','017641'].includes(r.product.fundCode)))
    add('定投和单独基金同时存在，请排查重复持仓','holdings',2);
  if(s?.accounts){
    const result=M.dcaSummary(s.accounts,data.investmentPlan);
    if(days(date,s.date)>=30)add('定投余额已满 30 天未核对','plan');
    const pos=M.dcaPosition(data);
    result.accounts.forEach((a,i)=>{
      const rate=M.dcaRate(data.investmentPlan,i);
      if(rate>0&&pos.cash[i]<rate*30)add('个人 '+slotsName(i)+' 可扣不足 30 天','plan',2);
    });
  }
  const t=data.performanceTracking;
  if((data.movementLog||[]).some(e=>live(e)&&e.reviewRequired&&!e.reviewedAt&&!t?.movementBaselineIds?.includes(e.id)))add('有补记或更正待确认收益口径','returns');
  if(weights){
    const r=M.overlap(rows,weights),top=r.companies[0];
    if(top&&r.total&&top.total/r.total>.15)add(top.name+' 占已分析股票及基金超过 15%','funds');
  }
  return alerts.sort((a,b)=>b.severity-a.severity);
}
function slotsName(i){return i===0?'A':'B'}
// The input is the plotted series in date order. Equal values keep their first date.
function extrema(points){
  if(!points.length)return null;
  let high=0,low=0;
  points.forEach((p,i)=>{
    if(p.cny>points[high].cny)high=i;
    if(p.cny<points[low].cny)low=i;
  });
  return {high,low};
}
function relativeNav(last,base){
  if(!(base>0))return '—';
  const magnitude=Math.abs(last-base)/base*100;
  if(magnitude===0)return '0.00%';
  return (last<base?'−':'+')+(magnitude<.005?magnitude.toPrecision(2):magnitude.toFixed(2))+'%';
}
function renderExtremes(el,points,saved=points,hasLive=false){
  if(!el)return;
  const last=points.at(-1),limits=extrema(points);
  el.hidden=points.length<2;
  if(el.hidden){el.innerHTML='';el.title='';return;}
  const price=v=>'¥'+v.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const source=hasLive?'今日估值':'最新快照';
  const prior=hasLive?extrema(saved):null;
  const notes=[];
  function record(key,name,label){
    const p=points[limits[key]],isToday=hasLive&&p===last;
    const previous=prior&&saved[prior[key]];
    if(previous&&p.cny!==previous.cny){
      notes.push('较'+name.slice(0,2)+'快照 '+price(previous.cny)+'（'+previous.date+'）'+relativeNav(last.cny,previous.cny));
    }
    const pct=relativeNav(last.cny,p.cny);
    return '<div class="nav-extreme nav-'+key+'"><div class="nav-date"><span>'+name+'</span>'+
      '<time>'+p.date+'</time>'+(isToday?'<em>今日估值</em>':'')+'</div>'+
      '<div class="nav-amount"><strong>'+price(p.cny)+'</strong><span class="nav-relative'+
      (last.cny===p.cny||!p.cny?' neutral':'')+'">'+label+' '+pct+'</span></div></div>';
  }
  const cards=record('high','最高点','回撤')+record('low','最低点','上涨');
  // Show the move between the two records when it differs from both latest comparisons.
  const high=points[limits.high],low=points[limits.low];
  if(last.cny<high.cny&&last.cny>low.cny){
    notes.push(limits.high<limits.low?'高点至低点回撤 '+relativeNav(low.cny,high.cny):'低点至高点上涨 '+relativeNav(high.cny,low.cny));
  }
  if(!hasLive)notes.push('按 '+last.date+' 最新快照计算');
  el.innerHTML=cards+(notes.length?'<div class="nav-compare">'+notes.join(' · ')+'</div>':'');
  el.title='以 '+last.date+' '+source+' '+price(last.cny)+' 分别除以区间最高点和最低点后减 1。总资产变化包含出入金和汇率影响。';
  return limits;
}
function extremeMarkers(limits,count,line,dark){
  const radius=count<30?3:0;
  if(!limits||limits.high===limits.low)return {pointRadius:radius,pointBackgroundColor:line};
  const colors=Array(count).fill(line),sizes=Array(count).fill(radius);
  sizes[limits.high]=sizes[limits.low]=4.5;
  colors[limits.high]=dark?'#40dbac':'#087c60';
  colors[limits.low]=dark?'#ff8a8c':'#c23a48';
  return {pointRadius:sizes,pointBackgroundColor:colors};
}
root.WealthInsights={renderExtremes,extremeMarkers,capture,parts,change,periods,estimatePeriod,income,budget,scenarios,stress,checks,exposures,currencyPeriods};
})(globalThis);

// Keep the existing data labels and plots usable during a CDN outage.
if(typeof window!=='undefined'&&typeof document!=='undefined'&&!window.Chart){
  window.Chart=class LocalChart{
    constructor(target,config){
      this.canvas=target.canvas||target;this.data=config.data;this.options=config.options||{};this.type=config.type;
      this.watch=new ResizeObserver(()=>this.update());this.watch.observe(this.canvas.parentElement);
      this.update();
    }
    destroy(){this.watch.disconnect();this.canvas.getContext('2d').clearRect(0,0,this.canvas.width,this.canvas.height);}
    resize(){this.update();}
    update(){
      const c=this.canvas,ctx=c.getContext('2d'),ds=this.data.datasets[0],v=ds.data.map(Number);
      if(!c.clientWidth||!v.length)return;
      const ring=this.type==='doughnut',w=c.clientWidth,h=ring?Math.min(w,c.clientHeight||w):c.clientHeight||130;
      const scale=window.devicePixelRatio||1;
      c.style.width='100%';c.style.height=ring?'100%':h+'px';
      c.width=Math.round(w*scale);c.height=Math.round(h*scale);ctx.scale(scale,scale);
      if(ring){
        const total=v.reduce((a,b)=>a+b,0);if(!(total>0))return;
        const radius=Math.min(w,h)*.41;let start=-Math.PI/2;
        v.forEach((value,i)=>{
          const end=start+Math.PI*2*value/total;
          ctx.strokeStyle=ds.backgroundColor[i];ctx.lineWidth=radius*.35;
          ctx.beginPath();ctx.arc(w/2,h/2,radius,start,end);ctx.stroke();start=end;
        });
      }else{
        const max=Math.max(...v),min=Math.min(...v);
        ctx.strokeStyle=ds.borderColor||'#4778ca';ctx.lineWidth=2;
        ctx.beginPath();
        const xy=(x,i)=>[6+(w-12)*i/Math.max(1,v.length-1),max===min?h/2:8+(max-x)*(h-16)/(max-min)];
        v.forEach((x,i)=>ctx.lineTo(...xy(x,i)));
        ctx.stroke();
        if(Array.isArray(ds.pointRadius))v.forEach((x,i)=>{
          if(!ds.pointRadius[i])return;
          ctx.beginPath();ctx.arc(...xy(x,i),ds.pointRadius[i],0,Math.PI*2);
          ctx.fillStyle=ds.pointBackgroundColor[i];ctx.fill();
        });
      }
      c.title=this.data.labels.map((k,i)=>k+'  '+v[i].toLocaleString('zh-CN')).join('\n');
    }
  };
}
