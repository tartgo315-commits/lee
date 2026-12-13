// Pure portfolio analytics. No mutation of positions, cash or snapshots.
(function(root){
'use strict';
const m=root.WealthMath;
const sum=(list,fn)=>list.reduce((a,v)=>a+fn(v),0);
const ticker=p=>m.stockIdentity(p).ticker;
const group=t=>['VOO','IVV','IVV.AX','SPY'].includes(t)?'sp':['QQQM','NDQ.AX','QQQ'].includes(t)?'nd':'';
function attribution(rows,context){
  const positions=[],exposure={};
  let missing=0;
  for(const row of rows){
    const p=row.product,v=row.valuation;
    if(!v.complete){missing++;continue;}
    if(!v.amount)continue;
    const c=v.currency;
    exposure[c]=(exposure[c]||0)+v.cny;
    if(!['stock_us','fund_cn','gold','term_deposit'].includes(p.type))continue;
    const name=p.type==='stock_us'?ticker(p):p.name||p.fundCode||p.account||'其他';
    const unit=m.number(p.type==='stock_us'?p.costPrice:p.type==='fund_cn'?p.fundCost:p.type==='gold'?p.goldCost:m.depositTerms(p).principal);
    const cost=unit>0?unit*(v.quantity??1):null;
    const split=cost!==null?m.gainSplit(p,context):{complete:false,reason:'缺少成本'};
    positions.push({name,account:p.account,currency:c,amount:v.cny,estimated:v.estimated||p.fundQuoteType==='estimate',
      native:cost===null?null:v.amount-cost,translated:cost===null?null:(v.amount-cost)*v.rate,split});
  }
  const covered=positions.filter(p=>p.split.complete);
  return {positions,exposure,missing,count:covered.length,asset:m.sum(covered.map(p=>p.split.asset)),fx:m.sum(covered.map(p=>p.split.fx)),total:m.sum(covered.map(p=>p.split.total)),
    translated:positions.some(p=>p.translated!==null)?sum(positions,p=>p.translated||0):null};
}
function reprice(exposure,before,after){
  return ['USD','AUD'].map(currency=>{
    const amount=exposure[currency]||0,prior=m.fxRate(currency,before),current=m.fxRate(currency,after);
    return {currency,amount,prior,current,delta:prior&&current?amount*(1-prior/current):null};
  });
}
function normalize(source){
  const result=new Map(),entries=Object.entries(source.weights);
  const total=sum(entries,r=>r[1]);
  if(!Number.isFinite(total)||total<96||total>103||entries.some(([key,v])=>!/^[A-Z][A-Z0-9.]{0,10}$/.test(key)||!(v>0&&v<30)))throw Error('成分权重不完整');
  for(const [key,w] of entries){
    const name=key==='GOOGL'?'GOOG':key;
    result.set(name,(result.get(name)||0)+w/total);
  }
  return result;
}
function overlap(rows,sources){
  const sp=normalize(sources.sp),nd=normalize(sources.nd),funds=new Map(),direct=new Map();
  let total=0,missing=0;
  for(const {product:p,valuation:v} of rows){
    if(p.type!=='stock_us'||!(p.shares>0))continue;
    if(!v.complete){missing++;continue;}
    const symbol=ticker(p),id=symbol==='GOOGL'?'GOOG':symbol;
    const map=group(id)?funds:direct;
    map.set(id,(map.get(id)||0)+v.cny);total+=v.cny;
  }
  const list=[...funds].map(([name,value])=>({name,value,group:group(name)}));
  const amount=g=>sum(list.filter(f=>f.group===g),f=>f.value);
  const a=amount('sp'),b=amount('nd'),companies=[];
  let common=0,shared=0;
  for(const name of new Set([...sp.keys(),...nd.keys(),...direct.keys()])){
    const sw=sp.get(name)||0,nw=nd.get(name)||0;
    if(sw&&nw){common++;shared+=Math.min(sw,nw);}
    const s=a*sw,n=b*nw,d=direct.get(name)||0;
    if(s+n+d>0)companies.push({name,sp:s,nd:n,direct:d,total:s+n+d});
  }
  const pairs=list.flatMap((f,i)=>list.slice(i+1).map(t=>({a:f.name,b:t.name,ratio:f.group===t.group?1:shared})));
  return {list,sp:a,nd:b,total,missing,common,shared,pairs,companies:companies.sort((a,b)=>b.total-a.total)};
}
function series(data,asOf,current){
  const byDate=new Map();
  for(const r of data.navHistory||[]){
    if(r?.complete===false||m.dayIndex(r?.date)===null||r.date>asOf||m.number(r.cny)===null||r.cny<0)continue;
    byDate.set(r.date,{date:r.date,cny:Number(r.cny),estimated:!!r.estimated});
  }
  if(current?.complete&&Number.isFinite(current.knownCny)&&current.knownCny>=0)byDate.set(asOf,{date:asOf,cny:current.knownCny,estimated:!!current.estimated?.length});
  return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function drawdown(points){
  if(points.length<2||!(points[0].cny>0))return null;
  let peak=points[0],from=peak.date,to=peak.date,max=0;
  const path=points.map(p=>{
    if(p.cny>peak.cny)peak=p;
    const loss=1-p.cny/peak.cny;
    if(loss>max){max=loss;from=peak.date;to=p.date;}
    return {...p,loss};
  });
  return {path,from,to,max,current:path.at(-1).loss,estimated:path.some(p=>p.estimated)};
}
// Chain Modified Dietz returns across snapshot intervals, treating flows as end-of-day.
function adjusted(data,points){
  const t=data.performanceTracking,last=points.at(-1);
  if(!last||!t?.confirmed||!m.performance(t,data.cashFlows||[],last.cny,last.date,true,data.movementLog||[]).available)return null;
  const flows=(data.cashFlows||[]).filter(f=>f.date>=t.startDate&&f.date<=last.date&&!(t.includedFlowIds||[]).includes(f.id));
  const dates=points.filter(p=>p.date>t.startDate);
  let prev={date:t.startDate,cny:Number(t.openingCny)},index=100;
  if(!(prev.cny>0)||!dates.length)return null;
  const out=[{date:prev.date,cny:index}];
  for(const p of dates){
    const duration=m.dayIndex(p.date)-m.dayIndex(prev.date);
    let net=0,weighted=0;
    for(const f of flows){
      if(f.date>p.date||f.date<prev.date||f.date===prev.date&&prev.date!==t.startDate)continue;
      const amount=m.multiply(f.amount,m.fxRate(f.currency,{[f.currency]:f.fxToCny}))*(f.type==='deposit'?1:-1);
      net+=amount;weighted+=amount*(m.dayIndex(p.date)-m.dayIndex(f.date))/duration;
    }
    const base=prev.cny+weighted;
    if(!(base>0))return null;
    index*=1+(p.cny-prev.cny-net)/base;
    if(!Number.isFinite(index)||index<0)return null;
    out.push({...p,cny:index});prev=p;
  }
  return drawdown(out);
}
function projection(input){
  const {plans,opening,days,years,rates}=input;
  const within=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi;
  if(!Array.isArray(plans)||!plans.length||plans.length>20||plans.some(p=>!/^\d{6}$/.test(p.code)||!within(p.amount,0.01,1e7)||!Number.isInteger(p.accounts)||!within(p.accounts,1,100))||
    !within(opening,0,1e11)||!Number.isInteger(days)||!within(days,1,366)||!Number.isInteger(years)||!within(years,1,60)||
    !Array.isArray(rates)||rates.length!==3||rates.some((r,i)=>!within(r,-99,50)||(i&&r<rates[i-1])))throw Error('请核对基金代码、金额、整数账户数、天数和期限。三档年化收益率应从低到高，范围为 −99% 至 50%。');
  const daily=sum(plans.filter(p=>p.active),p=>p.accounts*p.amount),annual=daily*days;
  const paths=rates.map(rate=>{
    const factor=(1+rate/100)**(1/12);
    let balance=opening;
    const values=[balance];
    for(let i=1;i<=years*12;i++){
      balance=balance*factor+annual/12;
      if(i%12===0)values.push(balance);
    }
    return {rate,values,balance,gain:balance-opening-annual*years};
  });
  return {daily,annual,principal:opening+annual*years,paths};
}
// The budget measures capacity. Only explicit statement balances can change the ledger.
const slots=['A','B'];
function dcaBudget(plan){
  const {daily,annual}=projection(plan);
  const perAccount=daily/2,principal=10000;
  const equal=plan.plans.every(p=>!p.active||p.accounts===2);
  return {daily,annual,principal,left:m.round(principal-annual),
    perAccount:equal?perAccount:null,days:equal&&daily>0?Math.floor(principal*100/Math.round(daily*100)):null};
}
function dcaSummary(rows){
  if(!Array.isArray(rows)||rows.length!==2)throw Error('请填写两个个人账户。');
  const accounts=rows.map(({cash,funds,pending},i)=>{
    if(![cash,funds,pending].every(v=>Number.isFinite(v)&&v>=0&&v<=1e10&&m.round(v)===v))
      throw Error('请核对个人 '+slots[i]+' 的现金、市值和待确认金额，最多填两位小数。');
    const total=m.sum([cash,funds,pending]);
    return {cash,funds,pending,total,days:Math.floor(cash/20),gain:m.round(total-5000)};
  });
  const total=m.sum(accounts.map(a=>a.total));
  return {accounts,total,cash:m.sum(accounts.map(a=>a.cash)),gain:m.round(total-10000)};
}
function dcaSave(data,rows,{date,id,timestamp}){
  const prior=data.dcaState||null,opening=!prior,changes=[];
  if(!id||!timestamp||m.dayIndex(date)===null||date<prior?.date)throw Error('请核对对账日期。');
  if(opening!==(rows===null))throw Error('账户状态已变化，请重新打开定投计划。');
  const accounts=opening?null:dcaSummary(rows).accounts;
  const tagged=data.products.filter(p=>p.dcaSlot);
  if(tagged.length!==(opening?0:prior.estimated?2:4))throw Error('关联项目数量有变，请先检查中国区定投账户。');
  let nextId=Math.max(Number(data.nextId)||1,...data.products.map(p=>(Number(p.id)||0)+1));
  slots.forEach((slot,i)=>{
    const account='个人定投 '+slot;
    if(data.products.some(p=>p.account===account&&p.dcaSlot!==slot))
      throw Error(account+' 已有其他项目，请先核对余额。');
    for(const type of opening?['other']:['other','cash']){
      const before=tagged.find(p=>p.dcaSlot===slot&&p.type===type)||null;
      const value=x=>type==='cash'?x.cash:m.sum([x.funds,x.pending]);
      const exists=!opening&&(type==='other'||!prior.estimated);
      if(exists!==!!before||before&&(before.account!==account||before.currency!=='CNY'||before.region!=='cn'||
        before.amount!==(prior.estimated?5000:value(prior.accounts[i]))))
        throw Error(account+' 已在其他位置变更，请先核对。');
      const after={...before,id:before?.id??nextId++,region:'cn',currency:'CNY',account,dcaSlot:slot,type,
        name:opening?'定投本金暂估 · 待对账':type==='cash'?'待投现金':'基金市值及待确认款',
        amount:opening?5000:value(accounts[i]),dcaEstimated:opening,createdAt:before?.createdAt||date,updatedAt:date,
        note:opening?'含已扣款部分，实际市值待核对':type==='cash'?'每月在定投计划中对账':'两只基金合计，含待确认 '+accounts[i].pending.toFixed(2)+' 元'};
      changes.push({ref:'p:'+after.id,before,after});
    }
  });
  const state={date,estimated:opening,accounts};
  if(JSON.stringify(state)===JSON.stringify(prior))throw Error('今天的相同余额已保存。');
  changes.push({ref:'s:dcaState',before:prior,after:state});
  return root.WealthMovements.apply(data,{id,date,timestamp,changes,kind:opening?'opening':'reconciliation',
    reason:opening?'补记个人定投本金，每户 5000 元暂估，待首次对账':'个人定投月度余额对账',currency:'CNY',
    ...(!opening?{balanceConfirmedAt:timestamp}:{}),reviewRequired:opening});
}
root.PortfolioMetrics={dcaBudget,dcaSummary,dcaSave,attribution,reprice,overlap,series,drawdown,adjusted,projection};
})(globalThis);
