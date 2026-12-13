(function(root){
'use strict';
const M=PortfolioMetrics,$=id=>document.getElementById('pa-'+id);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,n=2)=>Number(v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n});
const money=(v,n=2)=>v==null?'—':(v<0?'−':'')+'¥'+num(Math.abs(v),n);
const signed=(v,n=2)=>v==null?'—':'<span class="'+(v>=0?'pa-up':'pa-down')+'">'+(v>0?'+':'')+money(v,n)+'</span>';
const pct=v=>Number.isFinite(v)?num(v*100,1)+'%':'—';
const metric=(name,value,note='')=>'<div><span>'+name+'</span><strong>'+value+'</strong><small>'+note+'</small></div>';
const metrics=(...items)=>'<div class="pa-metrics">'+items.join('')+'</div>';
const panel=(title,body,extra='')=>'<section class="pa-panel"><div class="pa-head"><h3>'+title+'</h3>'+extra+'</div>'+body+'</section>';
const note=t=>'<p class="pa-note">'+t+'</p>';
const table=(cols,rows)=>'<div class="pa-scroll" tabindex="0"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const button=(action,text)=>'<button type="button" class="btn btn-ghost btn-sm" data-analysis="'+action+'">'+text+'</button>';

const empty=t=>'<p class="pa-empty">'+t+'</p>';
const NAV=[['gain','收益与汇率'],['funds','ETF 重叠'],['risk','回撤与风险'],['plan','定投计划']];
let unsaved=false,tab='gain',source=root.IndexWeights,sourceStatus='内置数据',request=null,lastChecked=0,fxDate='',draft=null,range='all';
function render(){
  const page=document.getElementById('page-analysis');
  if(!page?.classList.contains('active'))return;
  if(!$('body')){
    page.innerHTML='<div class="pa-wrap"><div class="pa-header"><div><h2>组合分析</h2><p id="pa-sub"></p></div><div id="pa-tabs" role="group" aria-label="分析视图">'+NAV.map(([id,t])=>button(id,t)).join('')+'</div></div><div id="pa-body"></div></div>';
    page.addEventListener('click',handle);
    page.addEventListener('input',e=>{if(tab!=='plan')return;if(e.target.matches('.pa-entry input')){statementDraft[e.target.dataset.field]=e.target.value;checkBalances();}else if(e.target.matches('.pa-planner input'))preview();});
    page.addEventListener('change',e=>{if(e.target===$('fxdate')){fxDate=e.target.value;render();}});
  }
  for(const b of $('tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.analysis===tab));
  $('sub').textContent=today()+'  ·  人民币口径  ·  '+(tab==='plan'?'账户对账与预算，不执行交易':'使用当前账本估值');
  if(tab==='plan'){planView();return;}
  const rows=currentIntelligenceRows(),state=valuationStatus();
  const flags=[];
  if(!state.complete)flags.push('估值不完整，以下金额仅覆盖已知部分。');
  if(state.estimated.length)flags.push('含 '+state.estimated.length+' 项估算或保留报价。');
  $('body').innerHTML=(flags.length?note(flags.join(' ')):'')+(tab==='gain'?gainView(rows):tab==='funds'?fundView(rows):riskView(rows,state));
  if(tab==='funds'&&!request&&Date.now()-lastChecked>12*3600000)updateWeights();
}
function gainView(rows){
  const r=M.attribution(rows,valuationContext()),items=r.positions;
  const snaps=(D.navHistory||[]).filter(s=>s?.complete!==false&&WealthMath.dayIndex(s?.date)!==null&&s.date<=today()&&s.fx?.USD>0&&s.fx?.AUD>0).sort((a,b)=>b.date.localeCompare(a.date));
  const ref=snaps.find(s=>s.date===fxDate)||snaps.find(s=>s.date<today())||snaps[0];
  const choices=ref?'<label>对比快照 <select id="pa-fxdate">'+snaps.map(s=>'<option '+(s===ref?'selected':'')+'>'+s.date+'</option>').join('')+'</select></label>':'';
  const fx=M.reprice(r.exposure,ref?.fx,D.fx),effect=fx.every(v=>v.delta!==null)?fx.reduce((a,b)=>a+b.delta,0):null;
  const fxrows=fx.map(x=>[x.currency,money(x.amount),x.prior?num(x.prior,5):'—',x.current?num(x.current,5):'—',signed(x.delta),signed(x.amount*.01)]);
  const last=D.lastValuationRefresh;
  const total=r.count?r.total:null;
  return metrics(metric('持仓价差与应计利息',signed(r.translated),'已知成本按当前汇率折算'),metric('汇率变动影响',signed(effect),ref?'固定当前持仓，较 '+ref.date:'需要含汇率的快照'),metric('可拆分持仓合计',signed(total),'含汇兑损益 · 覆盖 '+r.count+' / '+items.length+' 项'))+
    panel('汇率变化对当前资产的影响',table(['计价币种','折合人民币','快照汇率','当前汇率','汇率影响','若再升值 1%'],fxrows)+
    note('包含外币现金和定存，按当前原币余额乘两次汇率之差。澳交所 ETF 以澳元计价，美元波动也可能体现在基金价格中。上方三个指标口径不同，不能相加。')+
    (last?.available?note('最近一次刷新 '+h(valuationTime(last.at))+' · 行情 '+signed(last.marketCny)+'　汇率 '+signed(last.fxCny)+'　应计利息 '+signed(last.accrualCny)):''),
    choices)+
    panel('按投入汇率拆分账面盈亏',
    (r.count?'<div class="pa-equation">价格及利息 '+signed(r.asset)+' <span>＋</span> 汇兑 '+signed(r.fx)+' <span>＝</span> 合计 '+signed(r.total)+'</div>':'')+
    note('只统计当前持有的股票、基金、黄金和定存。原币盈亏按投入汇率折算，汇兑按当前原币市值计算。缺少投入汇率的项目仍显示原币盈亏，可在资产编辑中补录。')+
    (items.length?table(['标的 / 账户','原币盈亏','价格及利息 ¥','汇兑 ¥','合计 ¥'],items.sort((a,b)=>b.amount-a.amount).map(p=>[
      h(p.name)+(p.estimated?' *':'')+'<small>'+h(p.account)+'</small>',p.native===null?'—':h(p.currency)+' '+num(p.native),
      p.split.complete?signed(p.split.asset):'—',p.split.complete?signed(p.split.fx):'—',p.split.complete?signed(p.split.total):h(p.split.reason)])):empty('还没有可分析的持仓。'))+
    note('不含已卖出持仓和单独入账的分红。* 表示估算或保留报价。'),button('returns','查看收益核算'));
}
async function updateWeights(){
  if(request)return;
  lastChecked=Date.now();
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),11000);
  sourceStatus='正在核对发行商数据';
  request=(async()=>{
    try{
      const r=await fetch('/api/index-funds',{signal:ctrl.signal,cache:'no-store'});
      if(!r.ok)throw Error();
      const next=await r.json(),kept=[],merged={...source};
      for(const g of ['sp','nd']){
        const day=next[g]?.date;
        if(WealthMath.dayIndex(day)===null||day<source[g].date||day>today()){
          kept.push(g==='sp'?'IVV':'QQQ');continue;
        }
        merged[g]=next[g];
      }
      M.overlap([],merged);
      source=merged;
      sourceStatus=kept.length?kept.join('、')+' 未取得更新，沿用下列日期的权重':'已核对发行商数据';
      try{localStorage.setItem('lee_index_weights_v1',JSON.stringify(next));}catch{}
    }catch{sourceStatus='更新未成功，保留已知权重';}
    finally{clearTimeout(timer);}
  })();
  if(tab==='funds')render();
  await request;request=null;
  if(tab==='funds')render();
}
try{
  const cached=JSON.parse(localStorage.getItem('lee_index_weights_v1'));
  if(cached&&['sp','nd'].every(g=>WealthMath.dayIndex(cached[g].date)!==null&&cached[g].date>=source[g].date&&Date.parse(cached[g].date)<=Date.now()+86400000)){
    M.overlap([],cached);source=cached;sourceStatus='已缓存数据';
  }
}catch{}
function fundView(rows){
  const r=M.overlap(rows,source),etf=r.sp+r.nd;
  const split=etf?'<div class="pa-stack"><b style="width:'+r.sp/etf*100+'%"></b></div><div class="pa-key"><span>标普 500　'+money(r.sp,0)+' · '+pct(r.sp/etf)+'</span><span>纳斯达克 100　'+money(r.nd,0)+' · '+pct(r.nd/etf)+'</span></div>':'';
  const issuer=(url,text)=>'<a rel="noopener noreferrer" target="_blank" href="'+url+'">'+text+' ↗</a>';
  const stale=['sp','nd'].some(k=>Date.now()-Date.parse(source[k].date)>10*86400000);
  const top=r.companies.slice(0,10).reduce((a,c)=>a+c.total,0);
  const line=c=>[h(c.name==='GOOG'?'Alphabet · GOOG/L':c.name),money(c.direct,0),money(c.sp,0),money(c.nd,0),money(c.total,0),'<b>'+pct(c.total/r.total)+'</b>'];
  const companies=r.companies.filter((c,i)=>i<12||c.direct>0);
  return metrics(metric('已识别 ETF 市值',money(etf,0),r.list.map(v=>h(v.name)).join(' · ')||'未持有对应 ETF'),metric('两类指数权重重叠',pct(r.shared),'共同持有 '+r.common+' 家公司 · 代理估算'),metric('前十大持仓占比',pct(top/r.total),'分母为股票及 ETF 市值'))+
    panel('ETF 持仓重叠',split+
    (r.pairs.length?table(['持仓组合','跟踪关系','权重重叠估算'],r.pairs.map(p=>[h(p.a)+'　/　'+h(p.b),p.ratio===1?'同一指数':'跨指数',pct(p.ratio)])):empty('持有两只以上已识别 ETF 时会显示两两对比。'))+
    note('标普 500 使用美国 IVV，纳斯达克 100 使用 QQQ 作为代理。仅对股票权重归一化，合并 Alphabet 两类股票，再逐公司取较小权重相加。同指数按 100% 估算，实际基金会有跟踪误差。')+
    note((stale?'数据已超过 10 天 · ':'')+sourceStatus+'　'+issuer('https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf','IVV '+source.sp.date)+'　'+issuer('https://www.invesco.com/qqq-etf/en/about.html','QQQ '+source.nd.date)),button('weights','更新权重'))+
    panel('直接持有与 ETF 间接持有',note('按合计市值展示前 12 项及所有单独持有的证券。其他未识别 ETF 按单一证券列示。'+(r.missing?'有 '+r.missing+' 项缺少估值。':''))+
    (companies.length?table(['公司 / 代码','直接持有','标普 500','纳指 100','合计市值','占比'],companies.map(line)):''));
}
function plot(lines,labels,mode){
  const list=lines.flat(),min=Math.min(0,...list),max=Math.max(0,...list),span=max-min||1;
  const y=v=>10+(max-v)/span*148,colors=mode==='risk'?['var(--dn)']:['var(--text-3)','var(--accent)','var(--up)'];
  const paths=lines.map((values,i)=>{
    const points=values.map((v,j)=>[j/(values.length-1)*760,y(v)].join(',')).join(' ');
    return '<polyline points="'+points+'" fill="none" stroke="'+colors[i]+'" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>';
  }).join('');
  return '<figure class="pa-chart"><svg viewBox="0 0 760 168" preserveAspectRatio="none" aria-hidden="true">'+[10,47,84,121,158].map(y=>'<path d="M0 '+y+' H760" stroke="var(--border)" stroke-dasharray="4 4"/>').join('')+paths+'</svg><figcaption>'+labels.map(s=>'<span>'+h(s)+'</span>').join('')+'</figcaption></figure>';
}
function riskView(rows,state){
  const points=M.series(D,today(),state),adjusted=M.adjusted(D,points);
  const selected=range==='adjusted'&&adjusted?adjusted:M.drawdown(points);
  const total=state.knownCny,known=rows.filter(r=>r.valuation.complete);
  const stocks=known.filter(r=>r.product.type==='stock_us').reduce((a,r)=>a+r.valuation.cny,0);
  const choices='<div class="pa-choice">'+button('raw','资产总额')+(adjusted?button('adjusted','扣除出入金'):'')+'</div>';
  const basis=range==='adjusted'&&adjusted?'扣除出入金后的估算回撤':'资产总额回撤';
  const risk=selected?metrics(metric('最大回撤',pct(selected.max),selected.max?selected.from+' → '+selected.to:'未出现回落'),metric('区间末回撤',pct(selected.current),'截至 '+selected.path.at(-1).date),metric('可比估值点',selected.path.length+' 个',selected.estimated?'含估算值':'按日期去重'))+
    plot([selected.path.map(p=>-p.loss)],[selected.path[0].date,'回撤最深 '+pct(selected.max),selected.path.at(-1).date],'risk')+
    note('各点按时间顺序等距排列，快照之间的波动无法观测。'+(range==='adjusted'&&adjusted?'按核算起点逐段使用修正迪茨法，以当日末现金流估算收益并连乘。':'含入出金、汇率和账目更正，不能当作投资业绩回撤。')):empty('至少需要两个不同日期的有效估值点，且首笔估值应大于零。');
  const buckets=[['股票及 ETF',stocks],['美元计价资产',0],['澳元计价资产',0],['黄金积存',0]];
  for(const {product:p,valuation:v} of known){
    if(v.currency==='USD')buckets[1][1]+=v.cny;
    if(v.currency==='AUD')buckets[2][1]+=v.cny;
    if(p.type==='gold')buckets[3][1]+=v.cny;
  }
  const shocks=[-.2,-.05,-.05,-.1];
  return panel(basis,risk+(!adjusted?note('尚无可核算的完整区间。确认收益起点、流水和更正记录后，可切换为扣除出入金的估算回撤。')+button('returns','查看核算条件'):''),choices)+
    panel('单项压力测试',table(['假设情景','涉及市值','资产变化','占当前总额'],buckets.map(([k,a],i)=>[k+' 下跌 '+pct(-shocks[i]),money(a,0),signed(a*shocks[i],0),total>0?pct(a*shocks[i]/total):'—']))+note('每行单独测算，其他价格和汇率保持不变。情景有重叠，不可相加。只按计价币种测算汇率风险。'));
}
function initialPlan(){
  return {plans:['017641','016452'].map(code=>({code,amount:10,accounts:2,active:true})),opening:0,days:242,years:20,rates:[3,6,9]};
}
function field(name,key,v,step='1'){
  return '<label>'+name+'<input type="number" step="'+step+'" data-field="'+key+'" value="'+h(v)+'"></label>';
}
let statementBase='',statementDraft={};
function personalView(){
  const s=D.dcaState,r=s?.accounts?M.dcaSummary(s.accounts):null;
  if(statementBase!==JSON.stringify(s||null))statementDraft={};
  statementBase=JSON.stringify(s||null);
  const status=!s?'尚未计入总资产':s.estimated?'本金暂估 · 待首次对账':'已按余额对账';
  const headline=metrics(metric('个人预存本金','¥10,000','A、B 两户各 ¥5,000'),
    metric(!s?'已计入总资产':s.estimated?'暂估资产':'对账总资产',!s?'—':money(r?.total??10000),s?h(s.date):'等待登记'),
    metric('累计盈亏',r?signed(r.gain):'—',r?'按两户本金合计 ¥10,000':'首次对账后计算'));
  const rows=table(['账户','合计','可扣天数','现金','两只基金市值','待确认'],['A','B'].map((key,i)=>{
    const a=r?.accounts[i];
    return ['个人 '+key,a?money(a.total):s?'¥5,000 暂估':'—',a?a.days+' 天':'待对账',money(a?.cash),money(a?.funds),money(a?.pending)];
  }));
  const form=['A','B'].map(key=>'<div class="pa-entry"><strong>个人 '+key+'</strong>'+
    field('剩余现金 ¥',key+'cash',statementDraft[key+'cash']??'','.01')+field('两只基金合计市值 ¥',key+'funds',statementDraft[key+'funds']??'','.01')+field('另计待确认 ¥',key+'pending',statementDraft[key+'pending']??0,'.01')+'</div>').join('');
  const history=(D.movementLog||[]).filter(e=>!e.reversedAt).slice().reverse().flatMap(e=>{
    const a=e.changes?.find(c=>c.ref==='s:dcaState')?.after?.accounts;
    if(!a)return [];
    const t=M.dcaSummary(a);
    return [[h(e.date),...a.map(x=>money(x.total)),money(t.total),signed(t.gain)]];
  });
  const actions=!s?note('仅在原账户已扣除这笔钱时补记。两户共计 ¥10,000，暂不拆分现金和持仓。')+
    '<button type="button" class="btn btn-primary" data-analysis="register">补记两户本金 ¥10,000</button>':
    '<section class="pa-statement"><h3>按月对账</h3>'+
    note('请填今天的余额，未持有的项目填 0。只把现金和基金市值都未包含的待确认款另列。对账会替换上次余额，不追加本金。本表按每户本金 ¥5,000 计算，有额外转入或转出时请先核对本金。')+
    form+'<div id="pa-check" role="status"></div><button type="button" class="btn btn-primary" data-analysis="settle">确认对账并更新总资产</button></section>'+
    (history.length?'<section class="pa-statement"><h3>历次对账</h3>'+table(['日期','个人 A','个人 B','合计','盈亏'],history)+'</section>':'');
  return panel('我的定投账户',headline+rows+note('017641、016452 每户每只 ¥10，每户合计 ¥20，个人两户共 ¥40／扣款日。母亲、公司各一户，每户 ¥20，均不计入个人资产。')+actions+'<div role="status" id="pa-message"></div>','<strong class="pa-status">'+status+'</strong>');
}
function readBalances(){
  const read=key=>$('body').querySelector('[data-field="'+key+'"]').valueAsNumber;
  return ['A','B'].map(k=>({cash:read(k+'cash'),funds:read(k+'funds'),pending:read(k+'pending')}));
}
function checkBalances(){
  try{
    const t=M.dcaSummary(readBalances());
    $('check').innerHTML=note('对账后合计 '+money(t.total)+'　累计盈亏 '+signed(t.gain)+'　可扣款 A '+t.accounts[0].days+' 天 / B '+t.accounts[1].days+' 天');
  }catch(e){$('check').textContent=e.message;}
}
function recordBalances(opening){
  try{
    if(statementBase!==JSON.stringify(D.dcaState||null))throw Error('账户状态已变化，请重新打开定投计划。');
    const next=M.dcaSave(D,opening?null:readBalances(),{date:today(),id:crypto.randomUUID(),timestamp:new Date().toISOString()});
    persistMovementLedger(next);
  }catch(err){$('message').textContent=err.message;return;}
  planView();
  $('message').textContent=opening?'已补记两户本金，实际余额待核对。':'个人定投余额已更新。';
  refreshAfterMovement();
}
function budgetView(p){
  const b=M.dcaBudget(p);
  return panel('个人年度预算',metrics(metric('每个扣款日',money(b.daily),'仅本人出资'),
    metric('预计全年扣款',money(b.annual),p.days+' 个扣款日'),
    metric('预存款'+(b.left<0?'缺口':'预计结余'),money(Math.abs(b.left)),b.days==null?'按预存本金计算':'从存入起可扣 '+b.days+' 天'))+
    note('按两户最初预存的 ¥10,000 计算，已扣款部分也包含在内。实际剩余天数以对账现金为准。'));
}
function planView(){
  if(!draft||!unsaved){
    const saved=D.investmentPlan;
    try{M.projection(saved);draft=JSON.parse(JSON.stringify(saved));}catch{draft=initialPlan();}
  }
  const p=draft;
  const form=p.plans.map((v,i)=>'<div class="pa-row" data-plan="'+i+'"><label>基金代码<input data-field="code" inputmode="numeric" maxlength="6" value="'+h(v.code)+'"></label>'+field('每户每日 ¥','amount',v.amount,'.01')+field('本人户数','accounts',v.accounts)+'<label class="pa-check"><input type="checkbox" data-field="active" '+(v.active?'checked':'')+'>启用</label>'+button('remove','移除')+'</div>').join('');
  $('body').innerHTML=personalView()+'<div id="pa-budget"></div><div class="pa-planner">'+panel('个人定投测算',note('按本人出资的户数填写。方案只用于测算，不改动账本。')+form+button('add','＋ 添加基金')+
  '<div class="pa-inputs">'+field('已投资市值 ¥','opening',p.opening,'.01')+field('每年扣款天数','days',p.days)+field('年限','years',p.years)+p.rates.map((v,i)=>field(['低档年化 %','中档年化 %','高档年化 %'][i],'rate'+i,v,'.1')).join('')+'</div>'+
  note('已投资市值不含待投现金，避免重复计算。扣款天数为假设，实际以成功扣款为准。')+'<div class="pa-footer"><button type="button" class="btn btn-primary" data-analysis="save">保存方案</button>'+button('restore','还原')+'<span id="pa-saved" role="status"></span></div>')+'<div id="pa-result"></div></div>';
  const changed=unsaved;preview();unsaved=changed;
  if(Object.keys(statementDraft).length)checkBalances();
  $('saved').textContent=changed?'未保存':D.investmentPlan?'已载入方案':'默认方案';
}
function readPlan(){
  const read=(key,el=$('body'))=>el.querySelector('[data-field="'+key+'"]');
  const n=(key,el)=>read(key,el).valueAsNumber;
  return {opening:n('opening'),days:n('days'),years:n('years'),rates:[0,1,2].map(i=>n('rate'+i)),
    plans:[...$('body').querySelectorAll('[data-plan]')].map(el=>({code:read('code',el).value.trim(),amount:n('amount',el),accounts:n('accounts',el),active:read('active',el).checked}))};
}
function preview(){
  draft=readPlan();unsaved=true;
  $('saved').textContent='未保存';
  try{
    const {years}=draft,r=M.projection(draft);
    $('budget').innerHTML=budgetView(draft);
    const marks=[...new Set([1,5,10,15,20,30,years].filter(y=>y<=years))].sort((a,b)=>a-b);
    $('result').innerHTML=panel('长期复利测算',metrics(metric('月均投入',money(r.annual/12),'年投入平摊至每月'),metric('期初市值',money(draft.opening),'不含待投现金'),metric(years+' 年本金',money(r.principal,0),'含期初金额'))+
      plot(r.paths.map(p=>p.values),['现在','中档期末 '+money(r.paths[1].balance,0),years+' 年后'],'plan')+
      table(['期限','本金',...r.paths.map(x=>x.rate+'% 年化')],marks.map(y=>[y+' 年',money(draft.opening+y*r.annual,0),...r.paths.map(x=>money(x.values[y],0))]).concat([['期末收益','—',...r.paths.map(x=>signed(x.gain,0))]]))+
      note('灰、蓝、绿线依次代表低、中、高三种情景。按年投入平摊至每月末，使用等效月收益率复利。未单独扣除税费，情景收益不作保证。'));
    return true;
  }catch(e){$('budget').innerHTML='';$('result').innerHTML=empty(h(e.message));return false;}
}
function handle(e){
  const el=e.target.closest('button[data-analysis]');if(!el)return;
  const action=el.dataset.analysis;
  if(NAV.some(([k])=>k===action)){tab=action;render();return;}
  if(action==='register'||action==='settle'){recordBalances(action==='register');return;}
  if(action==='weights'){updateWeights();return;}
  if(action==='returns'){showPage('history',{tab:'returns'});return;}
  if(action==='raw'||action==='adjusted'){range=action;render();return;}
  if(action==='restore'){draft=null;unsaved=false;planView();return;}
  if(action==='add'||action==='remove'){
    draft=readPlan();
    if(action==='add'){
      if(draft.plans.length>=20)return calculationMessage('最多添加 20 项计划');
      draft.plans.push({code:'',amount:10,accounts:1,active:true});
    }else{
      if(draft.plans.length===1)return calculationMessage('至少保留一项计划，可取消启用');
      draft.plans.splice(Number(el.closest('[data-plan]').dataset.plan),1);
    }
    unsaved=true;planView();$('saved').textContent='未保存';return;
  }
  if(action==='save'&&preview()){
    try{persistMovementLedger({...D,investmentPlan:JSON.parse(JSON.stringify(draft))});unsaved=false;$('saved').textContent='方案已保存';}
    catch(err){calculationMessage(err.message);}
  }
}
root.PortfolioAnalysis={render};
})(globalThis);
