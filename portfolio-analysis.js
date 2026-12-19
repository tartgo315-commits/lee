(function(root){
'use strict';
const M=PortfolioMetrics,$=id=>document.getElementById('pa-'+id);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,n=2)=>Number(v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n});
const money=(v,n=2)=>v==null?'—':(v<0?'−':'')+'¥'+num(Math.abs(v),n);
const signed=(v,n=2)=>v==null?'—':'<span class="'+(v>=0?'pa-up':'pa-down')+'">'+(v>0?'+':'')+money(v,n)+'</span>';
const pct=v=>Number.isFinite(v)?num(v*100,1)+'%':'—';
const returnPct=v=>Number.isFinite(v)?'<span class="wi-rate '+(v<0?'pa-down':'pa-up')+'">'+
  (v>0?'+':v<0?'−':'')+num(Math.abs(v)*100,2)+'%</span>':'—';
const metric=(name,value,note='')=>'<div><span>'+name+'</span><strong>'+value+'</strong><small>'+note+'</small></div>';
const metrics=(...items)=>'<div class="pa-metrics">'+items.join('')+'</div>';
const panel=(title,body,extra='')=>'<section class="pa-panel"><div class="pa-head"><h3>'+title+'</h3>'+extra+'</div>'+body+'</section>';
const note=t=>'<p class="pa-note">'+t+'</p>';
const table=(cols,rows)=>'<div class="pa-scroll" tabindex="0"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const button=(action,text)=>'<button type="button" class="btn btn-ghost btn-sm" data-analysis="'+action+'">'+text+'</button>';

const empty=t=>'<p class="pa-empty">'+t+'</p>';
const I=root.WealthInsights;
const dayKey='lee_reports_day_v1';
function dailyBase(rows,state,date,remember=false){
  // Local comparison points never add trades, snapshots or cloud writes.
  try{
    const store=JSON.parse(localStorage.getItem(dayKey)||'{}');
    if(!rows.length){if(remember)localStorage.removeItem(dayKey);return {};}
    const zone=D.settings?.accountingTimeZone||'Asia/Shanghai';
    if(store.zone!==zone){store.prev=null;store.last=null;store.year=null;store.zone=zone;}
    if(remember&&state.complete&&!document.hidden){
      const now=new Date().toISOString();
      if(!store.last||store.last.date!==date||Date.parse(now)-Date.parse(store.last.recordedAt)>45000||store.last.cny!==state.knownCny){
        if(store.last?.date<date)store.prev=store.last;
        if(store.last?.date===String(Number(date.slice(0,4))-1)+'-12-31')store.year=store.last;
        store.last={date,cny:state.knownCny,complete:true,fx:{USD:D.fx.USD,AUD:D.fx.AUD},estimated:!!state.estimated.length,recordedAt:now,report:I.capture(rows,D,date)};
        localStorage.setItem(dayKey,JSON.stringify(store));
      }
    }
    return {prev:store.last?.date<date?store.last:store.prev,year:store.year};
  }catch{return {};}
}
function performance(rows,state,remember=false){
  const date=today(),local=dailyBase(rows,state,date,remember);
  return I.periods(D,rows,state,date,local.prev,local.year);
}
function actionChip(a,label,kind=''){
  return '<button class="wi-chip '+kind+'" type="button" data-insight="'+a+'">'+h(label)+'</button>';
}
function jump(a){
  if(a==='currency'){
    jump('gain');
    requestAnimationFrame(()=>$('currency')?.scrollIntoView({block:'start',behavior:'instant'}));
    return;
  }
  if(a==='returns')return showPage('history',{tab:'returns'});
  if(a==='goal')return openGoalEdit();
  if(a==='btc')return refreshBtcPrice(true);
  if(a==='holdings'){
    showPage('overview');document.getElementById('ov-regions')?.scrollIntoView({block:'center'});return;
  }
  if(!NAV.some(([k])=>k===a))return;
  tab=a;showPage('analysis');render();window.scrollTo({top:0,behavior:'instant'});
}
// Keep the trend above the extra figures on phones. On larger displays the
// currency comparison fits under the USD/AUD totals in the existing panel.
const wideOverview=root.matchMedia?.('(min-width:741px)');
function placeCurrency(){
  if(document.getElementById('ocean-contributions'))return;
  const button=document.querySelector?.('#ov-dash .wi-currency');
  const hero=document.querySelector?.('#ov-dash .term-nav-hero');
  const foot=document.querySelector?.('#wi-home .wi-foot');
  if(!button||!hero||!foot)return;
  if(wideOverview?.matches)hero.append(button);
  else foot.before(button);
}
wideOverview?.addEventListener?.('change',placeCurrency);
function currencySummary(list){
  if(!list?.length)return '';
  const active=list.filter(r=>r.total!=null);
  const fixed=active.some(r=>!r.historical),mixed=fixed&&active.some(r=>r.historical);
  const basis=!active.length?'暂无可比数据':mixed?'快照估算 · * 按现持仓估算':'按'+(fixed?'现持仓':'快照')+'估算';
  return '<button type="button" class="wi-currency" data-insight="currency">'+
    '<span class="wi-fx-label">汇率影响 <small>'+basis+'</small><span>明细 ↗</span></span>'+
    list.map(r=>{
      const mark=mixed&&r.total!=null&&!r.historical?'*':'';
      const start=r.partial?(r.date.slice(0,4)===today().slice(0,4)?r.date.slice(5):r.date)+' 起':'';
      return '<span class="wi-fx-value"><span>'+r.label+mark+(start?' <small>'+h(start)+'</small>':'')+
        '</span><strong>'+(r.total==null?'—':signed(r.total))+'</strong></span>';
    }).join('')+'</button>';
}
function cashSummary(rows,state){
  const ready=rows.length&&!rows.some(r=>r.product.type==='cash'&&!r.product.dcaSlot&&!r.valuation.complete);
  const cash=ready?I.income(D,rows,today()).spendable:null;
  const share=cash!=null&&state.complete&&state.knownCny>0?' · '+pct(cash/state.knownCny):'';
  return '<button class="wi-cash" type="button" data-insight="life" title="查看现金储备，已扣除定投专款">可用现金 <b>'+
    money(cash,0)+'</b>'+share+' ↗</button>';
}
function dashboard(){
  const box=document.getElementById('wi-home'),strip=document.getElementById('wi-strip');
  if(!box||!strip||!I)return;
  const rows=currentIntelligenceRows(),state=valuationStatus(),p=performance(rows,state,true);
  const pts=M.series(D,today(),state),adjusted=M.adjusted(D,pts),dd=adjusted||M.drawdown(pts);
  const qa=I.checks(D,rows,state,today(),source);
  const card=(title,value,desc,link,rate)=>'<button type="button" data-insight="'+link+'"><span>'+title+'</span><strong>'+value+'</strong><small>'+
    (rate===undefined?'':'<span class="wi-rate-wrap" aria-label="区间收益率">'+returnPct(rate)+'</span> ')+h(desc)+'</small></button>';
  const {latest,year,total}=p.display;
  const show=(r,label)=>{
    if(!r)return card(label,'暂无基准',state.complete?'等待可比估值':'当前估值不完整','gain');
    const date=r.date.slice(0,4)===today().slice(0,4)?r.date.slice(5):r.date;
    return card(r.title+(r.estimated?' · 估算':''),signed(r.gain),date+' 起','gain',r.rate);
  };
  const footer=latest?'较 '+h(latest.date)+' 资产变化 '+signed(latest.delta)+'　净入金 '+signed(latest.net)+
    (latest.principal?'　补记本金 '+money(latest.principal):''):'保留本机每日估值，下一次有可比记录时自动计算';
  document.querySelector?.('#ov-dash .term-nav-hero .wi-currency')?.remove();
  box.innerHTML='<div class="wi-caption"><b>收益与风险</b><span>'+today()+' · 人民币'+(state.estimated.length?' · 含暂估':'')+'</span>'+cashSummary(rows,state)+'</div><div class="wi-stats">'+
    show(latest,'今日收益')+show(year,'今年收益')+show(total,'累计收益')+
    card(adjusted?'最大回撤':'资产总额回撤',dd?pct(dd.max):'—',!dd?'需两个估值点':adjusted?'已调整出入金':'含资金进出','risk')+'</div>'+
    currencySummary(p.fxPeriods)+'<div class="wi-foot">'+footer+actionChip('gain','查看计算明细 ↗')+'</div>';
  placeCurrency();
  strip.innerHTML='<div class="wi-row"><b>资产体检</b>'+actionChip('health',qa.length?qa.length+' 项待查看':'查看全部',qa.some(a=>a.severity===2)?'wi-warn':'')+
    (qa.length?qa.slice(0,2).map(a=>actionChip(a.action,a.title)).join(''):'<span>暂无触发的提醒</span>')+'</div>'+
    '<div class="wi-row">'+actionChip('plan','定投对账')+actionChip('funds','持仓穿透')+actionChip('risk','压力测试')+actionChip('life','生活费与目标')+'</div>';
  for(const el of [box,strip,document.querySelector?.('#ov-dash .term-nav-hero')])if(el&&!el.dataset.bound){el.addEventListener('click',e=>{const a=e.target.closest('[data-insight]');if(a)jump(a.dataset.insight)});el.dataset.bound='1';}
}
function currencyDetail(list){
  if(!list?.length)return '';
  return '<div id="pa-currency">'+panel('汇率影响估算 · 人民币',
    table(['区间','基准日','合计','美元贡献','澳元贡献','计算依据'],list.map(r=>[
      r.label==='全年'?'全年（截至今日）':r.label,h(r.date||'—')+(r.partial?'<small>仅覆盖部分区间</small>':''),
      signed(r.total),signed(r.usd),signed(r.aud),h(r.reason||(r.historical?'分段按快照余额':'固定当前持仓'))]))+
    note('今日、本月、全年分别对比昨日、上月末和上年末。全部从收益核算起点算起，未设置时从最早可比快照算起。缺少月初或年初基准时，仅显示有记录的时段。')+
    note('有历史明细时，按每段期初的美元、澳元余额乘以该段人民币汇率变化，再逐段相加。段内交易按期末处理。缺少持仓明细时，固定今天的外币余额估算整段影响，无法还原实际汇兑盈亏。')+
    note('金额包含外币现金和定存。澳股 ETF 按澳元计价，人民币基金的汇率因素留在净值里。各区间相互重叠，汇率影响无需再加到收益中。'))+'</div>';
}
function dailyPanel(rows,state){
  const p=performance(rows,state),d=p.recent;
  const periods=Object.values(p.display).filter(Boolean);
  const latest=p.display.latest;
  if(!periods.length)return panel('收益明细',note(state.complete?'尚无可比估值。保留本机每天最近一次打开时的估值，用于下次比较。':'当前估值不完整，保留已有快照。'))+currencyDetail(p.fxPeriods);
  let detail=note('截至 '+h(today())+'，总资产 '+money(state.knownCny)+'。区间收益 = 当前总资产 − 期初资产 − 已记净入金 − 另计补记本金。净入金为入金减去出金。')+
    table(['区间','区间收益','收益率','起始日','期初资产','资产变化','已记净入金','另计本金','加权本金'],periods.map(r=>[
      h(r.title)+(r.estimated?' · 估算':''),signed(r.gain),returnPct(r.rate),h(r.date),money(r.opening),signed(r.delta),signed(r.net),money(r.principal),money(r.capital)]))+
    note('区间收益率按修正迪茨法估算，用区间收益除以加权本金。入出金和另计本金按日末发生、区间剩余天数加权。加权本金不为正或数据不足时显示「—」。这里显示区间回报，未做年化。');
  if(latest?.span>1)detail+=note('没有昨天的完整估值，首栏显示自 '+latest.date+' 起的 '+latest.span+' 天合计。取得昨日估值后自动显示今日收益。');
  if(p.display.year?.partial)detail+=note('缺少年初估值，今年从 '+p.display.year.date+' 起计算，未推算更早月份。');
  const opening=periods.find(r=>r.principal);
  if(opening)detail+=note('两户定投补记的 '+money(opening.principal)+' 暂作本金，在跨过补记日的区间扣除一次。若原账户已扣减且未另记出金，相应区间收益可能低估 '+money(opening.principal)+'。这里只做估算，不改账。');
  if(periods.some(r=>r.pending))detail+=note('未单独登记为出入金的券商持仓和现金更正按账内变动处理。未记流水和历史更正会影响估算。');
  detail+=note('各区间有重叠，不能相加。旧快照按当日结束时的余额计算。本机保留每天最近一次可用估值，跨设备使用账本快照。');
  if(d?.fx!=null&&d.gain!=null)detail+=table(['变动来源','人民币'],[...Object.entries(d.groups).map(([k,v])=>[h(k),signed(v)]),['持仓数量未变部分的汇率影响',signed(d.fx)],['交易、分红、对账及其他差额',signed(d.other)]])+note('持有数量未变的资产按当前汇率拆分价差，期初原币余额用于计算汇率影响。数量变动、手工对账等计入其他差额。');
  return panel('收益计算明细',detail,button('returns','查看核算记录'))+currencyDetail(p.fxPeriods);
}
function stressPanel(rows,state){
  const total=state.knownCny;
  const reports=I.scenarios.map(s=>I.stress(rows,s));
  const format=(a,b,fn)=>a===b?fn(a):fn(a)+' 至 '+fn(b);
  const grid=table(['假设情景','资产变化','剩余资产','最差跌幅','30% 参考线'],reports.map(({lo,hi},i)=>{
    const loss=total>0?Math.max(0,-lo/total):NaN;
    return [h(I.scenarios[i][0]),format(lo,hi,v=>signed(v,0)),format(total+lo,total+hi,v=>money(v,0)),pct(loss),
      !Number.isFinite(loss)?'—':loss>=.3?'<strong class="wi-warn">触及</strong>':reports[i].unknown||!state.complete?'覆盖不全':'未触及'];
  }));
  const assumptions=table(['变化 %','标普 / 美股','纳指','其他澳股','黄金','美元','澳元'],I.scenarios.map(s=>s.map(String)));
  return panel('联合压力测试',grid+note('股价与汇率按乘法叠加，每项持仓只计算一次。已识别的美股指数产品按未对冲美元风险模拟。未拆分的两只定投基金给出全标普和全纳指两端结果。')+
    (reports[0].unknown?note('另有 '+money(reports[0].unknown)+' 未拆分本金或未识别基金，未假设价格变化。'):'')+
    button('assumptions','查看或收起情景参数')+'<div id="pa-shocks" hidden>'+assumptions+'</div>'+note('30% 是你的损失承受参考值。这里展示假设情景的即时损失，不能预测未来最大回撤。'));
}
function breakdown(rows,r){
  const sum=items=>WealthMath.sum(items);
  const buckets=I.exposures(rows);
  const cols=[['美股指数与美股','us sp nd blend'],['其他澳股','asx'],['黄金','gold'],['其他基金和待核对','fund unclear'],['现金、定存及其他','other']];
  const stats=cols.map(([k,t])=>[k,sum(buckets.filter(x=>t.split(' ').includes(x.kind)).map(x=>x.cny))]);
  const denom=sum(stats.map(x=>x[1]));
  const nominal=cc=>sum(buckets.filter(x=>x.currency===cc).map(x=>x.cny));
  return panel('底层市场与计价币种',table(['底层分类','折合人民币','占已估值资产'],stats.map(([k,v])=>[k,money(v),denom>0?pct(v/denom):'—']))+
    note('按计价货币汇总　'+['CNY','AUD','USD'].map(cc=>cc+' '+money(nominal(cc),0)).join('　'))+
    note('IVV.AX 和 NDQ.AX 以澳元交易，017641 与 016452 以人民币计价，底层都按美股指数代理。其他证券按交易市场分类，不代表发行人收入来源。')+
    (r.unsplit?note('定投基金 '+money(r.unsplit)+' 已计入美股市场合计。补填其中 017641 的市值后可拆到具体公司。')+button('plan','补充定投明细'):''));
}
let expenseDraft=null;
function lifeView(rows,state){
  const expense=expenseDraft??D.livingBudget?.monthly??'';
  const b=I.budget(D,rows,state,today(),Number(expense));
  const forecast=b.plan?.available?table(['收益假设','预计时间','还需月数'],b.plan.scenarios.map(s=>[num(s.rate,1)+'%',s.date?(s.months===0?'已达到':h(s.date.slice(0,7))):'100 年内未达到',s.months??'—'])):note('先设置资产目标、每月净投入与三档年化假设。估值不完整时暂停预测。');
  return panel('生活费与现金储备',metrics(metric('可用现金',money(b.spendable),'扣除定投专用现金'),metric('今年已记被动收入',money(b.annual),b.count+' 笔可核实记录'),metric('今年月均',money(b.monthly),'按年初至本月平均'))+
    '<div class="pa-footer"><label>每月生活费（人民币）<input type="number" id="pa-expense" step="0.01" min="0.01" value="'+h(expense)+'"></label>'+button('expense','保存生活费')+'<span id="pa-expenseMsg" role="status"></span></div><div id="pa-coverage"></div>'+
    note('可用现金包含普通账面现金及券商闲置资金，不含定存、在途款和定投专款。被动收入仅统计本年单独入账的利息、分红和有实收金额的到期利差，按当前汇率换算。无流水时留空。'+(b.skipped?'另有 '+b.skipped+' 笔暂未核实。':'')))+
    panel('目标进度',metrics(metric('资产目标',money(b.target)),metric('距离目标',money(b.gap)),metric('每月净投入',money(D.goalPlan?.confirmed?D.goalPlan.monthlyContribution:null)))+
      forecast+note('基于当前账面总额和已设置的每月新增资金推算。用已有现金购买基金不计作新增资金。收益率仅为假设。'),button('goal','编辑目标与假设'));
}
function coverage(){
  const n=$('expense').valueAsNumber;
  expenseDraft=$('expense').value;
  const b=I.budget(D,currentIntelligenceRows(),valuationStatus(),today(),n);
  $('coverage').innerHTML=!(n>0)?note('填入月支出后显示可覆盖时长。'):metrics(metric('现金可覆盖',num(b.months,1)+' 个月','按当前月支出'),metric('每年生活费',money(n*12)),metric('已记收入覆盖率',b.monthly===null?'—':pct(b.monthly/n),'月均被动收入 ÷ 月支出'));
}
function healthView(rows,state){
  const alerts=I.checks(D,rows,state,today(),source);
  const counts=rows.filter(r=>r.valuation.complete&&r.valuation.cny>0).length;
  return panel('资产体检',metrics(metric('有估值的项目',counts+' 项'),metric('估算或保留价格',state.estimated.length+' 项'),metric('待查看',alerts.length+' 项'))+
    (alerts.length?alerts.map(a=>'<div class="wi-check"><span class="'+(a.severity===2?'wi-warn':'')+'">'+h(a.title)+'</span>'+actionChip(a.action,'查看 ↗')+'</div>').join(''):note('目前没有触发提醒。'))+
    note('每次打开或刷新总览时检查。提醒包括临近到期、行情时点、疑似重复、定投余量、单一证券集中度及收益口径。只提示，不自动改账。'))+
    panel('检查标准',table(['项目','提示条件'],[['定投现金','不足 30 个完整扣款日'],['定存','30 天内到期或已逾期'],['股票及基金报价','记录日期超过 5 天'],['BTC','最近报价超过 2 分钟'],['集中度','单一公司或证券超过已分析部分的 15%'],['重复项目','同账户、同名、同类、同币种且金额相同']]));
}
const NAV=[['gain','收益与汇率'],['funds','ETF 重叠'],['risk','回撤与风险'],['plan','定投计划'],['life','财务目标'],['health','资产体检']];
let unsaved=false,tab='gain',source=root.IndexWeights,sourceStatus='内置数据',request=null,lastChecked=0,fxDate='',draft=null,range='all';
function render(){
  const page=document.getElementById('page-analysis');
  if(!page?.classList.contains('active'))return;
  if(!$('body')){
    page.innerHTML='<div class="pa-wrap"><div class="pa-header"><div><h2>组合分析</h2><p id="pa-sub"></p></div><div id="pa-tabs" role="group" aria-label="分析视图">'+NAV.map(([id,t])=>button(id,t)).join('')+'</div></div><div id="pa-body"></div></div>';
    page.addEventListener('click',handle);
    page.addEventListener('input',e=>{if(e.target===$('expense')){coverage();return;}if(tab!=='plan')return;if(e.target.matches('.pa-statement [data-field]')){statementDraft[e.target.dataset.field]=e.target.value;checkBalances();}else if(e.target.matches(' .pa-planner input,.pa-planner select'))preview();});
    page.addEventListener('change',e=>{if(e.target===$('fxdate')){fxDate=e.target.value;render();}});
  }
  for(const b of $('tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.analysis===tab));
  $('sub').textContent=today()+'  ·  人民币口径  ·  '+(tab==='plan'?'账户对账与预算，不执行交易':'使用当前账本估值');
  if(tab==='plan'){planView();return;}
  const rows=currentIntelligenceRows(),state=valuationStatus();
  const flags=[];
  if(!state.complete)flags.push('估值不完整，以下金额仅覆盖已知部分。');
  if(state.estimated.length)flags.push('含 '+state.estimated.length+' 项估算或保留报价。');
  $('body').innerHTML=(flags.length?note(flags.join(' ')):'')+(tab==='gain'?dailyPanel(rows,state)+gainView(rows):tab==='funds'?fundView(rows):tab==='life'?lifeView(rows,state):tab==='health'?healthView(rows,state):riskView(rows,state));
  if(tab==='life')coverage();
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
      try{localStorage.setItem('lee_index_weights_v1',JSON.stringify(merged));}catch{}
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
  return metrics(metric('已识别指数产品',money(etf,0),r.list.map(v=>h(v.name)).join(' · ')||'未持有对应 ETF'),metric('两类指数权重重叠',pct(r.shared),'共同持有 '+r.common+' 家公司 · 代理估算'),metric('前十大持仓占比',pct(top/r.total),'已分析的股票及基金'))+
    breakdown(rows,r)+panel('指数产品持仓重叠',split+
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
  const stocks=WealthMath.sum(I.exposures(known).filter(r=>['asx','us','nd','sp','blend'].includes(r.kind)).map(r=>r.cny));
  const choices='<div class="pa-choice">'+button('raw','资产总额')+(adjusted?button('adjusted','扣除出入金'):'')+'</div>';
  const basis=range==='adjusted'&&adjusted?'扣除出入金后的估算回撤':'资产总额回撤';
  const risk=selected?metrics(metric('最大回撤',pct(selected.max),selected.max?selected.from+' → '+selected.to:'未出现回落'),metric('区间末回撤',pct(selected.current),'截至 '+selected.path.at(-1).date),metric('可比估值点',selected.path.length+' 个',selected.estimated?'含估算值':'按日期去重'))+
    plot([selected.path.map(p=>-p.loss)],[selected.path[0].date,'回撤最深 '+pct(selected.max),selected.path.at(-1).date],'risk')+
    note('各点按时间顺序等距排列，快照之间的波动无法观测。'+(range==='adjusted'&&adjusted?'按核算起点逐段使用修正迪茨法，以当日末现金流估算收益并连乘。':'含入出金、汇率和账目更正，不能当作投资业绩回撤。')):empty('至少需要两个不同日期的有效估值点，且首笔估值应大于零。');
  const buckets=[['股票及指数基金',stocks],['美元计价资产',0],['澳元计价资产',0],['黄金积存',0]];
  for(const {product:p,valuation:v} of known){
    if(v.currency==='USD')buckets[1][1]+=v.cny;
    if(v.currency==='AUD')buckets[2][1]+=v.cny;
    if(p.type==='gold')buckets[3][1]+=v.cny;
  }
  const shocks=[-.2,-.05,-.05,-.1];
  return panel(basis,risk+(!adjusted?note('尚无可核算的完整区间。确认收益起点、流水和更正记录后，可切换为扣除出入金的估算回撤。')+button('returns','查看核算条件'):''),choices)+
    stressPanel(rows,state)+panel('单项压力测试',table(['假设情景','涉及市值','资产变化','占当前总额'],buckets.map(([k,a],i)=>[k+' 下跌 '+pct(-shocks[i]),money(a,0),signed(a*shocks[i],0),total>0?pct(a*shocks[i]/total):'—']))+note('每行单独测算，其他价格和汇率保持不变。情景有重叠，不可相加。只按计价币种测算汇率风险。'));
}
function initialPlan(){
  return {plans:['017641','016452'].map(code=>({code,amount:10,accounts:2,active:true})),opening:0,days:242,years:30,rates:[3,6,9]};
}
function field(name,key,v,step='1'){
  return '<label>'+name+'<input type="number" step="'+step+'" data-field="'+key+'" value="'+h(v)+'"></label>';
}
let statementBase='',statementDraft={};
function originView(){
  const e=(D.movementLog||[]).find(e=>!e.reversedAt&&e.kind==='opening'&&e.reviewRequired&&e.changes?.some(c=>c.ref==='s:dcaState'));
  if(!e||D.performanceTracking?.movementBaselineIds?.includes(e.id))return '';
  return '<div class="wi-origin">'+button('review','核对首次本金来源')+'<span>　不改变当前余额，仅影响历史收益</span>'+
    '<div id="pa-origin" hidden>'+note('如果原账户的资金已在账内，且已扣除，请选内部划转。如果整笔资金来自账外且尚未登记流水，请按实际日期补录。已记过外部入金请勿重复添加。分次转入或期初漏记可在收益核算中逐项核实。')+
    '<div class="pa-footer"><select aria-label="本金来源" id="pa-originMode"><option value="">选择来源</option><option value="internal">账内划转，或已记入金</option><option value="external">账外整笔入金，尚未登记</option></select><label>账外入金日期<input id="pa-originDate" type="date" max="'+h(e.date)+'"></label>'+button('confirmOrigin','确认来源')+button('returns','查看收益核算')+'</div><div role="status" id="pa-originMsg"></div></div></div>';
}
function detailView(r){
  if(!r)return '';
  const details=r.accounts.flatMap((a,i)=>{
    if(a.nd==null)return [];
    return [[a.nd,a.ndCost],[WealthMath.sum([a.funds,-a.nd]),a.spCost]].map(([value,cost],j)=>[
      'AB'[i]+' · '+['017641','016452'][j],money(value),money(cost),cost==null?'—':signed(value-cost),cost>0?pct(value/cost-1):'—']);
  });
  return details.length?table(['基金','市值','持仓成本','账面盈亏','持仓收益率'],details)+note('按当前持仓成本计算，已卖出部分和另付分红不在其中。'):'';
}
function personalView(){
  const s=D.dcaState,pos=M.dcaPosition(D),plan=D.investmentPlan;
  const r=s?.accounts?M.dcaSummary(s.accounts.map((a,i)=>({...a,cash:pos.cash[i],principal:pos.amounts[i]})),plan):null;
  const basis=JSON.stringify([s,pos]);
  if(statementBase!==basis)statementDraft={};
  statementBase=basis;
  const status=!s?'尚未计入总资产':s.estimated?'本金暂估 · 待首次对账':pos.adjustments.some(Boolean)?'本金已变动 · 待对账':'已按余额对账';
  const headline=metrics(metric('个人净投入',money(r?.principal??10000),'A '+money(pos.amounts[0])+'　B '+money(pos.amounts[1])),
    metric(!s?'计入总资产':s.estimated?'暂估资产':'账户总资产',!s?'—':money(r?.total??10000),s?'上次记录 '+h(s.date):'等待登记'),
    metric('累计盈亏',r?signed(r.gain):'—',r?'已扣除净投入':'首次对账后计算'));
  const rows=table(['账户','合计','可扣天数','现金','两只基金市值','待确认','日扣款'],['A','B'].map((key,i)=>{
    const a=r?.accounts[i],rate=M.dcaRate(plan,i);
    const days=!a?'待对账':rate===0?'已暂停':rate===null?'待分配':a.days+' 天';
    return ['个人 '+key,a?money(a.total):s?'¥5,000 暂估':'—',a?.days!=null&&a.days<30?'<strong class="wi-warn">'+days+'</strong>':days,money(a?.cash),money(a?.funds),money(a?.pending),money(rate)];
  }));
  const input=(title,k,val='')=>field(title,k,statementDraft[k]??val,'.01');
  const form=['A','B'].map(key=>'<div class="pa-entry"><strong>个人 '+key+'</strong>'+
    input('剩余现金 ¥',key+'cash')+input('两只基金合计市值 ¥',key+'funds')+input('另计待确认 ¥',key+'pending',0)+'</div>').join('');
  const deep=['A','B'].map(key=>'<div class="pa-entry"><strong>个人 '+key+'</strong>'+
    input('其中 017641 市值',key+'nd')+input('017641 持仓成本',key+'ndCost')+input('016452 持仓成本',key+'spCost')+'</div>').join('');
  const history=(D.movementLog||[]).filter(e=>!e.reversedAt).slice().reverse().flatMap(e=>{
    const a=e.changes?.find(c=>c.ref==='s:dcaState')?.after?.accounts;
    if(!a)return [];
    const t=M.dcaSummary(a);
    return [[h(e.date),...a.map(x=>money(x.total)),money(t.principal),money(t.total),signed(t.gain)]];
  });
  const sources=D.products.filter(p=>p.type==='cash'&&p.currency==='CNY'&&!p.dcaSlot).map(p=>['p:'+p.id,(p.account||'未分类')+' · '+p.name+' '+money(p.amount)]);
  const choices=[['','选择变动来源或去向'],['external','账外资金，同时登记外部流水'],['booked','另一端已手动更新，不再扣款'],...sources];
  const extra='<div class="pa-footer">'+button('funding','追加或取出本金')+button('split','填写基金明细（选填）')+'</div>'+
    '<div class="wi-extra" id="pa-funding" '+(statementDraft.fundingOpen?'':'hidden')+'>'+
    note('只填本次新增或取出的本金。转入填正数，取出填负数。上方现金和市值按变动后的实际余额填。已在账本转到定投现金的款项会自动计入，请勿重复。')+
    '<div class="pa-inputs">'+input('A 本金变动 ¥','Achange',0)+input('B 本金变动 ¥','Bchange',0)+
    '<label>资金来源 / 去向<select data-field="funding">'+choices.map(([v,k])=>'<option value="'+h(v)+'" '+(statementDraft.funding===v?'selected':'')+'>'+h(k)+'</option>').join('')+'</select></label>'+
    '<label>外部流水日期<input type="date" data-field="flowDate" max="'+today()+'" value="'+h(statementDraft.flowDate||today())+'"></label></div>'+
    note('选择账内现金账户会同步扣减或退回相应金额。当天合并登记一笔外部流水，不同日期请分别对账。')+'</div>'+
    '<div class="wi-extra" id="pa-split" '+(statementDraft.splitOpen?'':'hidden')+'>'+note('填其中一只的市值即可拆分两只基金。持仓成本选填，用于收益对比。留空将只保留本次合计，旧明细不沿用。')+deep+'</div>';
  const actions=!s?note('原账户已扣除这笔钱后再补记。两户共计 ¥10,000，暂不拆分现金和持仓。')+
    '<button type="button" class="btn btn-primary" data-analysis="register">补记两户本金 ¥10,000</button>':
    originView()+'<section class="pa-statement"><h3>按月对账</h3>'+
    note('填今天的余额，未持有填 0。待确认款只填前两栏尚未包含的部分。若本月有本金变动，请展开下方选项。')+
    form+extra+'<div id="pa-check" role="status"></div><button type="button" class="btn btn-primary" data-analysis="settle">确认对账并更新总资产</button></section>'+
    (history.length?'<section class="pa-statement"><h3>历次对账</h3>'+table(['日期','个人 A','个人 B','净投入','合计','盈亏'],history)+'</section>':'');
  return panel('我的定投账户',headline+rows+detailView(r)+note('只统计本人出资的两户。可扣天数按对账现金和已保存的扣款方案计算，未自动推算成交。')+actions+'<div role="status" id="pa-message"></div>','<strong class="pa-status">'+status+'</strong>');
}
function readBalances(){
  const el=key=>$('body').querySelector('[data-field="'+key+'"]');
  const read=key=>el(key).valueAsNumber;
  const optional=key=>$('split').hidden||!el(key).value?null:read(key);
  const rows=['A','B'].map(k=>({cash:read(k+'cash'),funds:read(k+'funds'),pending:read(k+'pending'),nd:optional(k+'nd'),ndCost:optional(k+'ndCost'),spCost:optional(k+'spCost')}));
  return {rows,options:{adjust:$('funding').hidden?[0,0]:[read('Achange'),read('Bchange')],funding:el('funding').value,flowDate:el('flowDate').value,date:today()}};
}
function checkBalances(){
  try{
    const {rows,options}=readBalances(),{result:t,changes,flow}=M.dcaReconcile(D,rows,options);
    const extra=flow?' · 外部'+(flow.type==='deposit'?'入金':'取出')+' '+money(flow.amount):changes.length?' · 同步后对方余额 '+money(changes[0].after.amount):'';
    $('check').innerHTML=note('合计 '+money(t.total)+'　净投入 '+money(t.principal)+'　累计盈亏 '+signed(t.gain)+extra);
  }catch(e){$('check').textContent=e.message;}
}
function recordBalances(opening){
  try{
    if(statementBase!==JSON.stringify([D.dcaState,M.dcaPosition(D)]))throw Error('账户状态已变化，请重新打开定投计划。');
    const {rows,options}=opening?{rows:null,options:{}}:readBalances();
    const next=M.dcaSave(D,rows,{...options,date:today(),id:crypto.randomUUID(),timestamp:new Date().toISOString()});
    if(rows){
      const prev=D.dcaState.accounts?M.dcaSummary(D.dcaState.accounts).gain:0;
      const change=M.dcaSummary(next.dcaState.accounts).gain-prev;
      if(Math.abs(change)>=300&&!confirm('本次盈亏变动 '+money(change)+'。请确认已单独登记所有追加或取出的本金。继续保存？'))return;
    }
    persistMovementLedger(next);
  }catch(err){$('message').textContent=err.message;return;}
  statementDraft={};planView();
  $('message').textContent=opening?'已补记两户本金，实际余额待核对。':'个人定投余额已更新。';
  refreshAfterMovement();
}
function budgetView(p){
  const b=M.dcaBudget(p,M.dcaPosition(D).amounts);
  return panel('个人年度预算',metrics(metric('每个扣款日',money(b.daily),'仅本人出资'),
    metric('预计全年扣款',money(b.annual),p.days+' 个扣款日'),
    metric('预存款'+(b.left<0?'缺口':'预计结余'),money(Math.abs(b.left)),b.days==null?'按预存本金计算':'按本金可扣 '+b.days+' 天'))+
    note('按两户净投入 '+money(b.principal)+' 做全年测算。实际余量见上方可扣天数。'+(b.leftByAccount.some(v=>v<0)?' 其中至少一户的预算不足。':'')));
}
function planView(){
  if(!draft||!unsaved){
    const saved=D.investmentPlan;
    try{M.projection(saved);draft=JSON.parse(JSON.stringify(saved));}catch{draft=initialPlan();}
  }
  const p=draft;
  const form=p.plans.map((v,i)=>'<div class="pa-row" data-plan="'+i+'"><label>基金代码<input data-field="code" inputmode="numeric" maxlength="6" value="'+h(v.code)+'"></label>'+field('每户每日 ¥','amount',v.amount,'.01')+'<label>扣款账户<select data-field="accounts">'+[['both','A 和 B'],['A','仅 A'],['B','仅 B']].map(([key,t])=>'<option value="'+key+'" '+((v.accounts===2?'both':v.slot||'A')===key?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+'<label class="pa-check"><input type="checkbox" data-field="active" '+(v.active?'checked':'')+'>启用</label>'+button('remove','移除')+'</div>').join('');
  $('body').innerHTML=personalView()+'<div id="pa-budget"></div><div class="pa-planner">'+panel('个人定投测算',note('选择本人实际扣款账户。保存后更新可扣天数和预算，不执行交易。')+form+button('add','＋ 添加基金')+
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
    plans:[...$('body').querySelectorAll('[data-plan]')].map(el=>({code:read('code',el).value.trim(),amount:n('amount',el),accounts:read('accounts',el).value==='both'?2:1,slot:read('accounts',el).value,active:read('active',el).checked}))};
}
function preview(){
  draft=readPlan();unsaved=true;
  $('saved').textContent='未保存';
  try{
    const {years}=draft,r=M.projection(draft);
    if(draft.plans.some(p=>WealthMath.round(p.amount)!==p.amount))throw Error('每日金额最多保留两位小数。');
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
  const link=e.target.closest('[data-insight]');if(link)return jump(link.dataset.insight);
  const el=e.target.closest('button[data-analysis]');if(!el)return;
  const action=el.dataset.analysis;
  if(NAV.some(([k])=>k===action)){tab=action;render();return;}
  if(['split','funding','assumptions','review'].includes(action)){
    const id=action==='assumptions'?'shocks':action==='review'?'origin':action;
    $(id).hidden=!$(id).hidden;
    if(['split','funding'].includes(action)){statementDraft[id+'Open']=!$(id).hidden;checkBalances();}
    return;
  }
  if(action==='goal')return openGoalEdit();
  if(action==='expense'){
    const monthly=$('expense').valueAsNumber;
    if(!(monthly>0&&monthly<1e10&&monthly===WealthMath.round(monthly)))return $('expenseMsg').textContent='请填写正数，最多两位小数。';
    try{persistMovementLedger({...D,livingBudget:{monthly}});$('expenseMsg').textContent='已保存';expenseDraft=null;}
    catch(err){$('expenseMsg').textContent=err.message;}return;
  }
  if(action==='confirmOrigin'){
    try{
      const method=$('originMode').value,when=$('originDate').value;
      const next=M.confirmOrigin(D,{method,when,id:crypto.randomUUID(),date:today(),timestamp:new Date().toISOString()});
      if(!confirm(method==='external'?'确认补记 '+when+' 的 10,000 元外部入金流水？当前余额保持不变。':'确认原有资金已计入账本，且没有遗漏外部入金？当前余额保持不变。'))return;
      persistMovementLedger(next);planView();refreshAfterMovement();$('message').textContent='已核对本金来源。';
    }catch(e){if($('originMsg'))$('originMsg').textContent=e.message;}return;
  }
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
    try{persistMovementLedger({...D,investmentPlan:JSON.parse(JSON.stringify(draft))});unsaved=false;planView();$('saved').textContent='方案已保存';dashboard();}
    catch(err){calculationMessage(err.message);}
  }
}
// ALL follows the saved calculation start, even when the raw asset graph goes back further.
function rangeReturn(days,base,state){
  if(!state.complete||!I)return null;
  if(days===9999)return performance(currentIntelligenceRows(),state).display.total;
  if(!base||base.date>=today())return null;
  return I.estimatePeriod(D,state,today(),base);
}
function overviewComparisons(state,date){
  const rows=currentIntelligenceRows(),local=dailyBase(rows,state,date);
  return {...I.periods(D,rows,state,date,local.prev,local.year),local};
}
root.PortfolioAnalysis={render,dashboard,rangeReturn,overviewComparisons};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&document.getElementById('page-overview')?.classList.contains('active'))dashboard();});
})(globalThis);
