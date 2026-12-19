(() => {
  'use strict';
  const root=document.getElementById('circle-monitor'),page=document.getElementById('page-news');
  if(!root||!page||document.getElementById('market-review-snapshot'))return;
  const $=s=>root.querySelector(s),DAY=86400000,PERIOD='2026-09-30',INTERVAL=15*60000;
  const link=(u,t)=>'<a target="_blank" rel="noopener noreferrer" href="'+u+'">'+t+' ↗</a>';
  const SEC='https://www.sec.gov/Archives/edgar/data/1876042/000187604226000309/finalq3epr-110326.htm';
  const IR='https://investor.circle.com/';
  root.innerHTML=`
    <header class="cm-head">
      <div><h2>Circle · USDC 长期观察</h2><p>美元代币化 · 行业增长 / 市占率 / 盈利兑现</p></div>
      <button type="button" id="cm-refresh">刷新数据</button>
    </header>
    <div id="cm-status" class="cm-meta" role="status">正在核对链上数据…</div>
    <div class="cm-grid" id="cm-market" aria-live="polite">
      <article><span>美元稳定币行业流通量</span><strong id="cm-total">—</strong><small id="cm-total-change">30 日变化 —</small></article>
      <article><span>USDC 流通量</span><strong id="cm-usdc">—</strong><small id="cm-usdc-change">30 日变化 —</small></article>
      <article><span>USDC 市场份额</span><strong id="cm-share">—</strong><small id="cm-share-change">30 日变化 —</small></article>
    </div>
    <div class="cm-meta">统一口径：DefiLlama 全部美元锚定稳定币、名义流通量；不是实际美元市值。<span id="cm-source"></span>
      ${link('https://defillama.com/stablecoins','DefiLlama')} · ${link('https://www.circle.com/transparency','Circle 官方储备')}</div>
    <details class="cm-details" id="cm-details">
      <summary>查看趋势、财报、机构采用与政策</summary>
      <div class="cm-chart-head">
        <div class="cm-control" aria-label="趋势指标">
          <button type="button" data-metric="usdc" aria-pressed="true">USDC 流通量</button>
          <button type="button" data-metric="total" aria-pressed="false">行业总量</button>
          <button type="button" data-metric="share" aria-pressed="false">市场份额</button>
        </div>
        <div class="cm-control" aria-label="趋势区间">
          <button type="button" data-days="30" aria-pressed="false">30日</button>
          <button type="button" data-days="90" aria-pressed="true">90日</button>
          <button type="button" data-days="365" aria-pressed="false">1年</button>
        </div>
      </div>
      <div class="cm-chart"><canvas id="cm-chart" role="img" aria-label="USDC 历史变化图"></canvas><p id="cm-chart-fallback" hidden>趋势图暂不可用，请查看下方变化表。</p></div>
      <div class="cm-table-wrap"><table class="cm-table"><caption>历史变化（同日数据）</caption><thead><tr><th>时间</th><th>行业</th><th>USDC</th><th>份额</th></tr></thead><tbody id="cm-changes"></tbody></table></div>

      <div class="cm-sect"><h3>使用场景与机构采用</h3><span>2026 Q3 · 公司披露</span></div>
      <div class="cm-grid">
        <article><span>USDC 链上交易量（季度）</span><strong>$13.9T</strong><small class="cm-pos">同比 +49%</small><p>未剔除所有机器人及重复周转；不等于支付额或收入。</p></article>
        <article><span>CPN 年化支付总量</span><strong>$41.3B</strong><small>季度披露的年化水平</small><p>不是已实现全年收入。观察真实跨境支付增长。</p></article>
        <article><span>Arc 主网</span><strong class="cm-textval">已上线</strong><small>2026-09-16</small><p>公司披露上线首日 100+ 机构及生态建设者，不等于活跃付费客户。</p></article>
      </div>
      <p class="cm-meta">Tazapay：Circle 已签署收购协议，预计 2027 年交割，仍待监管批准。数据来源：${link(SEC,'SEC 季度公告')} · ${link('https://visaonchainanalytics.com/transactions','Visa 调整后交易量（实时查看，非纯支付）')} · ${link('https://www.circle.com/pressroom','机构合作公告')}</p>

      <div class="cm-sect"><h3>盈利能力</h3><span>2026 Q3 · 11月4日公布</span></div>
      <div id="cm-filing" class="cm-meta" role="status">财报数据为注明日期的已核实快照，正在核对 SEC 是否出现新财报。</div>
      <div class="cm-grid">
        <article><span>总收入及储备收益</span><strong>$865M</strong><small class="cm-pos">同比 +17%</small><p>储备收益 $658M，同比 −8%；平均储备收益率 3.5%。</p></article>
        <article><span>持续经营净利润</span><strong>$226M</strong><small class="cm-pos">同比 +5%</small><p>渠道、交易及其他成本 $412M；收入扣除这些成本后 $453M。</p></article>
        <article><span>其他收入</span><strong>$207M</strong><small>其中 ARC 预售 $182M</small><p>剔除 ARC 预售后仅 $25M，同比 −11%；不能把一次性预售视为持续收入。</p></article>
      </div>
      <p class="cm-meta">收入扣除分销等成本后利润率（RLDC margin）52%，剔除 ARC 预售为39.7%，非GAAP口径。财报仍需逐季核实，不自动猜测。 ${link(SEC,'官方公告')} · ${link(IR,'投资者关系 / 下次财报')}</p>

      <div class="cm-sect"><h3>监管政策</h3><span>事件记录 · 2026-12-19 核对</span></div>
      <div class="cm-policy">
        <article><h4>GENIUS Act</h4><p>OCC 实施细则预计 2027-01-18 生效。关注发行许可、储备及利息限制。</p>${link('https://occ.gov/news-issuances/bulletins/2026/bulletin-2026-50.html','OCC 最终规则')}</article>
        <article><h4>CLARITY Act</h4><p>2026-09-15 参议院推进动议未获通过；需继续观察新一届国会进度。不可将其视为已成法。</p>${link('https://www.senate.gov/legislative/LIS/roll_call_votes/vote1192/vote_119_2_00234.htm','参议院投票')} · ${link('https://www.congress.gov/bill/119th-congress/house-bill/3633/actions','法案进度')}</article>
        <article><h4>SEC Rule 611 / 610(e)</h4><p>2026-12-18 通过废除；联邦公报刊登后 180 天生效。可能促进交易创新，并不自动批准 USDC 用于证券结算。</p>${link('https://www.sec.gov/newsroom/press-releases/2026-136-sec-rescinds-regulation-nms-rules-611-610e','SEC 决议')}</article>
      </div>
      <div class="cm-thesis"><h3>每季检验</h3><p>行业与 USDC 同步增长？份额能否保持？支付结算是否真实采用？扣除渠道及一次性收入后盈利是否增长？任意一项持续背离，就重新检验投资逻辑。</p></div>
    </details>`;
  let current=null,filing=null,chart=null,days=90,metric='usdc',busy=false,checked=0,stale=true,poll=0,baseline=false;
  const fmt=(n,d=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const signed=(n,suffix)=>Number.isFinite(n)?(n>0?'+':'')+fmt(n,2)+suffix:'—';
  const formatB=n=>'$'+fmt(n/1e9,2)+'B';
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d));
  function validSupply(x){
    const l=x?.latest;
    return validDate(x?.observed)&&l?.date===x.observed&&Number.isFinite(l.total)&&l.total>=l.usdc&&l.usdc>0&&Number.isFinite(l.share)&&l.share>=0&&l.share<=100&&Array.isArray(x.history)&&x.history.length>1&&x.history.every(p=>validDate(p.date)&&Number.isFinite(p.usdc)&&p.usdc>0&&Number.isFinite(p.total)&&p.total>=p.usdc&&Number.isFinite(p.share)&&p.share>=0&&p.share<=100);
  }
  function showDelta(el,n,unit){
    el.textContent='30 日变化 '+signed(n,unit);
    el.classList.toggle('cm-pos',n>0);el.classList.toggle('cm-neg',n<0);
  }
  function renderSupply(){
    if(!current)return;
    const c=current,delta=c.changes?.['30'];
    $('#cm-total').textContent=formatB(c.latest.total);$('#cm-usdc').textContent=formatB(c.latest.usdc);$('#cm-share').textContent=fmt(c.latest.share,2)+'%';
    showDelta($('#cm-total-change'),delta?.total,'%');showDelta($('#cm-usdc-change'),delta?.usdc,'%');showDelta($('#cm-share-change'),delta?.share,' pp');
    const age=Date.now()-Date.parse(c.observed);
    $('#cm-source').textContent=' 数据日 '+c.observed+' (UTC) · ';
    $('#cm-status').textContent=(baseline?'已核实离线快照':stale||age>3*DAY?'旧数据 · 更新未确认':'已获取链上数据')+' · '+(Number.isFinite(Date.parse(c.updated))?new Date(c.updated).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'获取时间未确认')+' 北京时间'+(busy?' · 检查中':'');
    $('#cm-changes').replaceChildren(...[7,30,365].map(n=>{
      const tr=document.createElement('tr');for(const [i,v] of [n===365?'1年':n+'日',c.changes?.[n]?.total,c.changes?.[n]?.usdc,c.changes?.[n]?.share].entries()){
        const td=document.createElement(i===0?'th':'td');td.textContent=i===0?v:signed(v,i===3?' pp':'%');if(i&&Number.isFinite(v))td.className=v>0?'cm-pos':v<0?'cm-neg':'';tr.append(td);
      }return tr;
    }));
    renderChart();
  }
  function renderFiling(){
    const el=$('#cm-filing'),f=filing;el.replaceChildren();
    const text=validDate(f?.date)?(f.date>PERIOD?'发现更新的 SEC 财报（'+f.date+'）：下方仍为 Q3 快照，请核对新一期原文。':'SEC 最近核对财报截至 '+f.date+'；下方为已核实 Q3 快照。'):'SEC 财报进度暂不可用；下方为已核实 Q3 快照。';
    el.append(text+(f?.stale?'（旧检查结果）':''));
    if(validDate(f?.date)&&typeof f.url==='string'&&/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/1876042\/[0-9]+\/[\w.\-]+$/.test(f.url)){
      const a=document.createElement('a');a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' 查看最近 SEC 财报 ↗';el.append(a);
    }
  }
  function renderChart(){
    if(!current||!$('#cm-details').open||!page.classList.contains('active'))return;
    if(chart){chart.destroy();chart=null;}
    const canvas=$('#cm-chart'),fallback=$('#cm-chart-fallback');
    if(!window.Chart){canvas.hidden=true;fallback.hidden=false;return;}
    const p=current.history.filter(x=>Date.parse(x.date)>=Date.parse(current.observed)-days*DAY);
    const v=p.map(x=>metric==='share'?x.share:x[metric]/1e9);
    const unit=metric==='share'?'%':'B USD',color=metric==='share'?'#38bdf8':'#22c7a8';
    const theme=getComputedStyle(root);
    try{
      canvas.hidden=false;fallback.hidden=true;
      chart=new Chart(canvas,{type:'line',data:{labels:p.map(x=>x.date),datasets:[{data:v,borderColor:color,borderWidth:2,pointRadius:0,pointHoverRadius:4,tension:0.15,fill:true,backgroundColor:metric==='share'?'rgba(56,189,248,.09)':'rgba(34,199,168,.09)'}]},options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fmt(c.parsed.y,2)+(metric==='share'?'%':' B USD')}}},scales:{x:{ticks:{color:theme.getPropertyValue('--text-3'),maxTicksLimit:5,maxRotation:0,callback:function(i){return this.getLabelForValue(i).slice(5);}},grid:{display:false}},y:{ticks:{color:theme.getPropertyValue('--text-3'),maxTicksLimit:5,callback:n=>fmt(n,1)+' '+unit},grid:{color:'rgba(120,150,180,.12)'}}}}});
    }catch{canvas.hidden=true;fallback.hidden=false;}
  }
  async function get(url){
    const c=new AbortController(),t=setTimeout(()=>c.abort(),22000);
    try{const r=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:c.signal});if(r.status===401)throw Error('login');if(!r.ok)throw Error('upstream');return await r.json();}finally{clearTimeout(t);}
  }
  async function refresh(force=false){
    if(busy||document.hidden||!page.classList.contains('active')||(!force&&Date.now()-checked<INTERVAL))return;
    busy=true;checked=Date.now();$('#cm-refresh').disabled=true;$('#cm-refresh').textContent='检查中…';
    try{
      const data=await get('/api/circle-monitor');
      if(validSupply(data.supply)&&(!current||data.supply.observed>=current.observed)){
        current=data.supply;stale=!!current.stale;baseline=false;
      }else stale=true;
      if(validDate(data.filing?.date)&&(!filing||data.filing.date>=filing.date))filing=data.filing;
      else if(filing)filing={...filing,stale:true};
    }catch(e){stale=true;if(filing)filing={...filing,stale:true};if(e.message==='login')$('#cm-status').textContent='登录已失效，请重新登录后刷新。';}
    if(!current){
      try{const b=await get('/circle-baseline.json');if(validSupply(b.supply)){current=b.supply;baseline=true;stale=true;}if(!filing&&validDate(b.filing?.date))filing={...b.filing,stale:true};}catch{}
    }
    busy=false;$('#cm-refresh').disabled=false;$('#cm-refresh').textContent='刷新数据';
    if(current)renderSupply();else $('#cm-status').textContent='暂无可核实链上数据，请刷新或查看 DefiLlama 原始数据。';
    renderFiling();
  }
  root.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.id==='cm-refresh'){refresh(true);return;}
    if(button.dataset.metric){metric=button.dataset.metric;root.querySelectorAll('[data-metric]').forEach(x=>x.setAttribute('aria-pressed',String(x===button)));}
    else if(button.dataset.days){days=Number(button.dataset.days);root.querySelectorAll('[data-days]').forEach(x=>x.setAttribute('aria-pressed',String(x===button)));}
    else return;
    renderChart();
  });
  $('#cm-details').addEventListener('toggle',()=>{if($('#cm-details').open)requestAnimationFrame(renderChart);});
  const jump=document.getElementById('ocean-circle-link');
  jump?.addEventListener('click',()=>{showPage('news');requestAnimationFrame(()=>root.scrollIntoView({block:'start'}));});
  function wake(){
    clearInterval(poll);
    if(!document.hidden&&page.classList.contains('active')){refresh();renderChart();poll=setInterval(()=>refresh(),60000);}
  }
  new MutationObserver(wake).observe(page,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',wake);window.addEventListener('online',()=>refresh(true));wake();
})();
