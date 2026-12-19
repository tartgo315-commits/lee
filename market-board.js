(() => {
  'use strict';
  const root=document.getElementById('market-board');
  if(!root)return;
  const page=document.getElementById('page-news');
  const home=document.getElementById('page-overview'),summary=document.getElementById('ocean-market');
  const snapshot=document.getElementById('market-review-snapshot');
  const demo=snapshot?JSON.parse(snapshot.textContent):null;
  const names={cpi:'消费价格 CPI',jobs:'非农就业',pce:'消费物价 PCE',gdp:'实际 GDP',retail:'零售销售',fed:'FOMC 利率决议',bonds:'美国国债'};
  const labels={cpi:'BLS',jobs:'BLS',pce:'BEA',gdp:'BEA',retail:'Census',fed:'联储声明',bonds:'美国财政部'};
  const groups=['全部','经济数据','利率','持仓财报'];
  const macro=['cpi','jobs','pce','gdp','retail','fed'];
  const prefix='lee.market.v1.', interval=15*60000;
  const etfs=new Set('VOO QQQ QQQM SPY IVV NDQ VTI VXUS SCHD IWM SGOV SHV BIL GLD TLT VAS VGS VEU VTS VDHG A200 VHY IOZ IAF HNDQ QQQJ VUG VT DIA ARKK'.split(' '));
  const hosts=/^(?:www\.bls\.gov|(?:www|apps)\.bea\.gov|www\.census\.gov|www\.federalreserve\.gov|home\.treasury\.gov|(?:data|www)\.sec\.gov|abc\.xyz|nvidianews\.nvidia\.com|news\.skhynix\.com|www\.asx\.com\.au)$/;
  const data=Object.create(null);
  let symbols=[],filter=0,zone=0,busy=false,folded=false,plot=false,started=0,stocksStarted=0,poll;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const link=(url,title)=>{
    if(!url)return '';
    try{
      const u=new URL(url);
      if(u.protocol==='https:'&&hosts.test(u.host))return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(title)+'</a>';
    }catch { /* unverified link */ }
    return '';
  };
  const fmt=(value,places=1,sign=false)=>Number.isFinite(value)?(sign&&value>0?'+':'')+value.toLocaleString('en-US',{minimumFractionDigits:places,maximumFractionDigits:places}):'—';
  const pc=(value,sign=false,n=1)=>Number.isFinite(value)?fmt(value,n,sign)+'%':'—';
  const zones=['Asia/Shanghai','America/New_York'];
  const formatters=zones.map(timeZone=>new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'}));
  function time(iso,full=false){
    if(!Number.isFinite(Date.parse(iso)))return '时间待确认';
    const p=Object.fromEntries(formatters[zone].formatToParts(new Date(iso)).map(v=>[v.type,v.value]));
    const z=zone?'美东':'北京';
    const date=(full||p.year!==formatters[zone].formatToParts(now()).find(v=>v.type==='year').value?p.year+'/':'')+p.month+'/'+p.day+' '+p.hour+':'+p.minute;
    return '<time datetime="'+esc(iso)+'" title="'+p.year+'/'+p.month+'/'+p.day+' '+p.hour+':'+p.minute+' '+zones[zone]+'">'+date+(full?' '+z:'')+'</time>';
  }
  const refTime=demo?Math.max(...Object.values(demo).map(d=>Date.parse(d.updated)).filter(Number.isFinite)):0;
  const now=()=>refTime||Date.now();
  const past=d=>d?.next?.at?Date.parse(d.next.at)<=now():d?.next?.day&&d.next.day<=new Date(now()).toISOString().slice(0,10);
  const expired=d=>d?.stale||past(d)||now()-Date.parse(d?.updated)>interval*2;
  const flag=d=>expired(d)?'<span class="mk-warn">'+(past(d)||d.reason==='pending'?'旧数据 · 等待新一期':'旧数据 · 更新失败')+'</span>':'';
  const metric=(name,value)=>'<div><small>'+esc(name)+'</small><strong>'+esc(value)+'</strong></div>';
  const metrics=(...items)=>'<div class="mk-values">'+items.join('')+'</div>';
  const meta=(d,extra='')=>'<div class="mk-meta"><span>'+link(d.source,labels[d.key]||'公司财报')+' '+extra+'</span><span>更新 '+time(d.updated)+'</span></div>';
  function next(d){
    const n=past(d)?null:d.next;
    let when=n?.at?(n.approx?'约 ':'')+time(n.at,true):n?.day?esc(n.day)+' · 时间待确认':'待官方确认';
    const from=link(n?.source||d.calendar,n?.tentative?'下次（暂定）':'下次')||'下次';
    if(d.calendarError)when+='<span class="mk-warn"> · '+(n?'日程为旧数据':'日历暂不可用')+'</span>';
    return '<div class="mk-next"><span>'+from+(n?.period?' · '+esc(n.period):'')+'</span><b>'+when+'</b></div>';
  }
  function empty(k,d){
    const issuer=!names[k];
    const lookup=issuer?(k.endsWith('.AX')?'https://www.asx.com.au/markets/company/'+k.split('.')[0]:'https://www.sec.gov/edgar/search/#/q='+k):'';
    return '<article class="mk-cell mk-empty"><h3>'+esc(names[k]||k)+'</h3><div>'+(d?.unsupported?'暂无自动解析 · ':d?.unavailable?'来源暂不可用，暂无已核实数据 ':'正在核对官方发布…')+(d?.unavailable||d?.unsupported?link(lookup,'官方查询'):'')+'</div></article>';
  }
  function dots(d){
    if(!d.sep)return '';
    if(!d.dots)return link(d.sep,'点阵图原文');
    const {cells,years}=d.dots;
    const body=cells.map(row=>'<tr><th>'+fmt(row[0],3)+'%</th>'+row.slice(1).map(n=>'<td aria-label="'+esc(n)+' 人">'+(n>0?'<i>'+('●'.repeat(Math.min(n,25)))+'</i>':'')+'</td>').join('')+'</tr>').join('');
    return '<div class="mk-dots" id="mk-dot-panel"><h3>利率点阵图'+(d.sepError?' · 旧数据':'')+' · '+esc(d.period)+'</h3><table><thead><tr><th>利率</th>'+years.map(y=>'<th>'+esc(y)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table><small>每点代表一位与会者的判断。'+link(d.sep,'美联储原图')+'</small></div>';
  }
  function economic(k){
    const d=data[k];
    if(!d?.values)return empty(k,d);
    const v=d.values;
    let numbers='',note='',extra='';
    if(k==='cpi'||k==='pce'){
      numbers=metrics(metric('同比',pc(v.yoy)),metric('核心同比',pc(v.coreYoy)));
      note='环比 '+pc(v.mom,true)+'　核心环比 '+pc(v.coreMom,true);
    }else if(k==='jobs'){
      numbers=metrics(metric('新增非农 · 人',fmt(v.payroll,0,true)),metric('失业率',pc(v.unemployment)));
      note='平均时薪 $'+fmt(v.hourly,2)+(v.wageMom!=null?'　环比 '+pc(v.wageMom,true):'')+(v.wageYoy!=null?'　同比 '+pc(v.wageYoy,true):'');
    }else if(k==='gdp'){
      numbers=metrics(metric('环比折年率',pc(v.annualized,true)));
      note='剔除价格变动 · 经季节调整';
    }else if(k==='retail'){
      numbers=metrics(metric('环比',pc(v.mom,true)),v.amount!=null?metric('销售额 · 亿美元',fmt(v.amount*10,0)):'');
      note='含餐饮服务 · 季调后初值';
      extra=link(d.feed,'数据');
    }else{
      numbers=metrics(metric('联邦基金利率目标区间',fmt(v.low,2)+'–'+pc(v.high,false,2)));
      note='本次'+esc(v.action)+'目标区间　'+(d.dots?'<button data-action="dots" aria-expanded="'+plot+'">'+(plot?'收起点阵图 ↑':'查看点阵图 ↓')+'</button>':(d.sepError?'点阵图暂不可用 · ':'')+link(d.sep,'点阵图原文'));
      extra=link(d.rule,'时间说明');
    }
    return '<article class="mk-cell" data-feed="'+k+'"><h3>'+names[k]+'<span>'+(k==='fed'?'会议日 ':'')+esc(d.period)+'</span></h3>'+
      '<div class="mk-released">公布 '+time(d.released,true)+' '+flag(d)+'</div>'+numbers+
      '<div class="mk-note">'+note+'</div>'+next(d)+meta(d,extra)+'</article>';
  }
  function bonds(){
    const d=data.bonds;
    if(!d?.values)return empty('bonds',d);
    const v=d.values;
    return '<div class="mk-curve"><h3>美国国债收益率</h3>'+metrics(metric('2 年',pc(v.twoYear,false,2)),metric('10 年',pc(v.tenYear,false,2)),
      metric('10 年 − 2 年',fmt(Math.round((v.tenYear-v.twoYear)*100),0,true)+' bp'))+
      '<div><div class="mk-released">'+flag(d)+' 观测约 '+time(d.observed,true)+'</div>'+meta(d,link(d.method,'口径'))+'</div></div>';
  }
  function company(symbol){
    const d=data[symbol];
    if(!d?.values)return empty(symbol,d);
    const v=d.values;
    const date=d.releasedDay?esc(d.releasedDay)+'（'+esc(d.location||'美国')+'）':'日期未核实';
    const announced=d.announced?.at?link(d.announced.source,d.announced.approx?'公司预告约':'公司预告')+' '+time(d.announced.at,true):'具体时刻未核实';
    const numbers=v.revenueWon!=null?metrics(metric('营收 · 万亿韩元',fmt(v.revenueWon,4)),metric('营业利润 · 万亿韩元',fmt(v.operatingWon,4))):
      metrics(v.revenueThousands!=null?metric('营收 · 千美元',fmt(v.revenueThousands,0)):
        v.revenue!=null?metric(v.revenueLabel||'营收 · 亿美元',fmt(v.revenue,Number.isInteger(v.revenue)?0:2)):'',
        v.eps!=null?metric('稀释每股收益',(v.eps<0?'−$':'$')+fmt(Math.abs(v.eps),2)):'');
    return '<article class="mk-cell" data-feed="'+esc(symbol)+'"><h3>'+esc(symbol)+' <em>'+esc(d.company)+'</em><span>'+esc(d.period)+'</span></h3>'+
      '<div class="mk-released">公布 '+date+' · '+announced+' '+flag(d)+'</div>'+
      (d.accepted?'<div class="mk-released">'+link(d.filing,'SEC 收件')+' '+time(d.accepted,true)+(d.periodEnd&&d.period?.startsWith('FY')?' · 财季截至 '+esc(d.periodEnd):'')+'</div>':'')+
      (v.revenueWon!=null||v.revenue!=null||v.eps!=null?numbers:'<small>财报数据请查阅公司原文</small>')+
      '<div class="mk-note">公司指引　'+esc(v.guidance||'暂无可核实内容')+' '+link(d.guidanceSource,d.guidanceForm)+(d.guidanceError?' <span class="mk-warn">'+(v.guidance?'旧数据 · ':'')+'指引更新失败</span>':'')+'</div>'+
      next(d)+meta(d,link(d.filing,'8-K'))+'</article>';
  }
  function stocks(){
    if(demo)return Object.keys(demo).filter(k=>!names[k]);
    const tickers=new Set();
    for(const p of (typeof D!=='undefined'?D?.products:[])||[]){
      if(p.type!=='stock_us'||!p.ticker||!(Number(p.shares)>0)||p.isETF||/\bETF\b/i.test(p.name||''))continue;
      const t=(typeof WealthMath!=='undefined'?WealthMath.stockIdentity(p).ticker:p.ticker).toUpperCase();
      if(/^[A-Z][A-Z0-9.-]{0,9}$/.test(t)&&!etfs.has(t.replace(/\.AX$/,'')))tickers.add(t);
    }
    if(tickers.has('GOOGL'))tickers.delete('GOOG');
    return [...tickers].sort();
  }
  const needsLogin=()=>Object.values(data).some(d=>d?.login);
  const signInNote='登录已失效，市场数据暂停更新。<a href="/" target="_blank" rel="noopener">重新登录</a>';
  function homeSummary(){
    if(!summary)return;
    const auth=summary.querySelector('#ocean-auth');
    auth.hidden=!needsLogin();
    if(!auth.hidden&&!auth.firstChild)auth.innerHTML=signInNote;
    const tags={cpi:'CPI',jobs:'非农就业',pce:'PCE',retail:'零售销售',fed:'FOMC',gdp:'GDP'};
    const upcoming=macro.filter(k=>Date.parse(data[k]?.next?.at)>now())
      .sort((a,b)=>Date.parse(data[a].next.at)-Date.parse(data[b].next.at));
    const nextButton=summary.querySelector('#ocean-next');
    const uncertain=macro.some(k=>!data[k]?.next?.at||data[k]?.calendarError||data[k]?.unavailable||expired(data[k]));
    if(upcoming.length){
      const when=Date.parse(data[upcoming[0]].next.at);
      const same=upcoming.filter(k=>Date.parse(data[k].next.at)===when);
      const p=Object.fromEntries(formatters[0].formatToParts(when).map(x=>[x.type,x.value]));
      const warning=same.some(k=>expired(data[k])||data[k].calendarError)?' · 旧日程':
        same.some(k=>data[k].next.tentative)?' · 暂定':uncertain?' · 部分待核实':'';
      const periods=same.map(k=>data[k].next.period).filter(Boolean).map(s=>String(s)
        .replace(new RegExp('^'+p.year+'年'),'').replace(new RegExp('^'+p.year+' Q([1-4])'),'第$1季度'));
      const year=p.year===formatters[0].formatToParts(now()).find(v=>v.type==='year').value?'':p.year+' 年 · ';
      const approx=same.some(k=>data[k].next.approx);
      nextButton.innerHTML='<span class="ocean-day"><small>'+Number(p.month)+' 月</small><b>'+p.day+'</b></span><span>'+
        '<small>下次公布 · 北京时间'+warning+'</small><strong>'+(approx?'约 ':'')+p.hour+':'+p.minute+'　'+same.map(k=>tags[k]).join(' / ')+'</strong>'+
        '<small>'+esc(periods.length?year+[...new Set(periods)].join(' · '):p.year+' 年')+'</small></span>';
    }else nextButton.textContent=busy?'正在核对官方日程…':'下次公布时间待确认 · 查看完整日程';
    const reading=(k,title,number)=>{
      const d=data[k],v=d?.values;
      const date=k==='bonds'?(d?.period||'').replace(/^\d{4}-/,'').replace('-','/'):
        (d?.period||'').replace(new RegExp('^'+new Date(now()).getUTCFullYear()+'年'),'');
      const msg=!v?(busy&&!d?.unavailable?'核对中':'暂不可用'):expired(d)?'旧数据':'';
      return '<button type="button" data-market-open="'+k+'"><span>'+title+
        (msg?'<small>'+msg+'</small>':'')+'</span><b>'+(v?number(v):'—')+'</b><span>'+esc(date||'—')+'</span></button>';
    };
    const html='<div><span>最新公布</span><span>统计期 / 观测日</span></div>'+
      reading('cpi','CPI 同比',v=>pc(v.yoy))+reading('jobs','新增非农',v=>fmt(v.payroll,0,true)+(Number.isFinite(v.payroll)?' 人':''))+
      reading('bonds','10 年美债',v=>pc(v.tenYear,false,2));
    const rows=summary.querySelector('#ocean-readings');
    if(rows.innerHTML!==html)rows.innerHTML=html;
  }
  summary?.addEventListener('click',e=>{
    const button=e.target.closest('[data-market-open]');
    if(!button)return;
    const key=button.dataset.marketOpen;
    folded=false;filter=key==='bonds'?2:key?1:0;zone=0;
    showPage('news');draw();
    requestAnimationFrame(()=>{
      const target=key==='bonds'?root.querySelector('.mk-curve'):key?root.querySelector('[data-feed="'+key+'"]'):root;
      (target||root).scrollIntoView({block:'start',behavior:'instant'});
    });
  });
  function draw(){
    homeSummary();
    if(!demo&&!page?.classList.contains('active'))return;
    const focus=root.contains(document.activeElement)?document.activeElement:null;
    const selected=macro.filter(k=>!filter||filter===(k==='fed'?2:1));
    const showRates=!filter||filter===2,showStocks=!filter||filter===3;
    const count=Object.values(data).filter(d=>d?.unavailable||expired(d)).length;
    root.innerHTML='<div class="mk-bar"><h2><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 13h5l3-9 4 16 3-9 2 2h3"/></svg>宏观与市场</h2>'+
      '<div class="mk-tools"><button data-action="zone" title="切换北京时间或美国东部时间">'+(zone?'美东时间':'北京时间')+' ⇄</button>'+
      (demo?'<small>离线快照</small>':'<button data-action="refresh" '+(busy?'disabled':'')+'>'+(busy?'更新中…':'刷新')+'</button>')+
      '<button data-action="fold" aria-expanded="'+!folded+'">'+(folded?'展开':'收起')+'</button></div>'+
      '<div class="mk-tabs" role="group" aria-label="筛选市场数据">'+groups.map((s,i)=>'<button data-action="'+i+'" aria-pressed="'+(i===filter)+'">'+s+'</button>').join('')+'</div></div>'+
      '<div class="mk-status" role="status">'+(needsLogin()?signInNote:count?count+' 项未能获取新数据，已在相应项目标注。':'')+'</div>'+
      (folded?'':(showRates?bonds():'')+(selected.length?'<div class="mk-grid">'+selected.map(economic).join('')+'</div>':'')+
      (plot&&showRates&&data.fed?.dots?dots(data.fed):'')+
      (showStocks?'<div class="mk-section"><h3>持仓公司财报</h3><small>原币 · 仅个股</small></div>'+
        (symbols.length?'<div class="mk-grid mk-stocks">'+symbols.map(company).join('')+'</div>':'<div class="mk-info">暂无可匹配的个股持仓。</div>'):'')+
        '<div class="mk-info">'+(zone?'美东时间 ET，自动切换夏令时':'北京时间 UTC+8')+' · 更新为最近成功获取时间 · 日期栏保留原始统计期'+(demo?'':' · 本页可见时每 15 分钟检查')+'</div>');
    if(focus?.dataset.action)root.querySelector('[data-action="'+focus.dataset.action+'"]')?.focus({preventScroll:true});
  }

  function cached(k){
    try{
      const v=JSON.parse(localStorage.getItem(prefix+k));
      if((v?.symbol||v?.key)===k && v.values && Date.parse(v.updated)<=now())return v;
    }catch { /* browser storage is optional */ }
  }
  async function load(k,force){
    if(k.endsWith('.AX')){data[k]={unsupported:true};return;}
    const prior=data[k]?.values?data[k]:cached(k);
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),40000);
    try{
      const url='/api/market?feed='+(names[k]?k:'earnings&symbol='+encodeURIComponent(k))+(force?'&refresh=1':'');
      const res=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:ctrl.signal});
      if(res.status===401){
        data[k]=prior?{...prior,stale:true,login:true,reason:'login'}:{unavailable:true,login:true};
        return;
      }
      if(!res.ok)throw Error();
      const v=await res.json();
      if((v.symbol||v.key)!==k||!v.values||!Number.isFinite(Date.parse(v.updated)))throw Error();
      if(prior && (prior.updated>v.updated||Date.parse(prior.released||prior.observed||prior.accepted||prior.releasedDay)>Date.parse(v.released||v.observed||v.accepted||v.releasedDay)))throw Error();
      data[k]=v;
      if(!v.stale)try{localStorage.setItem(prefix+k,JSON.stringify(v));}catch { /* memory only */ }
    }catch{
      data[k]=prior?{...prior,stale:true,login:false,reason:'upstream'}:{unavailable:true};
    }finally{clearTimeout(timer);draw();}
  }
  const inNews=()=>page?.classList.contains('active');
  const visible=()=>!document.hidden&&(inNews()||(summary&&home?.classList.contains('active')));
  async function update(force=false){
    if(demo||busy||!visible())return;
    // Both routes use the same seven public feeds. Never request issuers on the overview.
    const feeds=[...macro,'bonds'],nextStocks=inNews()?stocks():symbols;
    const due=keys=>keys.some(k=>past(data[k])&&!data[k]?.stale);
    const retryLogin=needsLogin()&&now()-started>=60000;
    const macroDue=force||retryLogin||now()-started>=interval||due(feeds);
    const stockDue=inNews()&&(force||retryLogin||nextStocks.some(k=>data[k]?.login)||nextStocks.join()!==symbols.join()||now()-stocksStarted>=interval||due(nextStocks));
    if(!macroDue&&!stockDue)return;
    if(stockDue){
      for(const k of symbols)if(!nextStocks.includes(k))delete data[k];
      symbols=nextStocks;stocksStarted=now();
    }
    if(macroDue)started=now();
    for(const k of [...feeds,...symbols])if(!data[k])data[k]=cached(k);
    busy=true;draw();
    try{
      const issuers=async()=>{if(stockDue)for(const s of symbols){
        if(!inNews()){stocksStarted=0;break;}
        await load(s,force);
      }};
      await Promise.all((macroDue?feeds:[]).map(k=>load(k,force)).concat(issuers()));
    }finally{
      busy=false;draw();
      if(inNews()&&(!stocksStarted||stocks().join()!==symbols.join()))update();
    }
  }
  root.addEventListener('click',e=>{
    const a=e.target.closest('button')?.dataset.action;
    if(!a)return;
    if(a==='refresh'){update(true);return;}
    if(a==='zone')zone=1-zone;
    else if(a==='fold')folded=!folded;
    else if(a==='dots')plot=!plot;
    else {filter=Number(a);folded=false;}
    draw();
  });
  if(demo){symbols=stocks();Object.assign(data,demo);draw();return;}
  function wake(){
    clearInterval(poll);
    if(!visible())return;
    draw();
    update();
    poll=setInterval(()=>update(),60000);
  }
  if(page)new MutationObserver(wake).observe(page,{attributes:true,attributeFilter:['class']});
  if(summary&&home)new MutationObserver(wake).observe(home,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',wake);
  window.addEventListener('online',()=>update(true));
  wake();
})();

