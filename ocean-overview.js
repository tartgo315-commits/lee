// Presentation only. Use the ledger's complete snapshots and existing return calculations.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const labels={today:'今日',month:'本月',year:'全年',9999:'全部',30:'近 30 天',90:'近 90 天'};
  const sign=n=>n>0?'+':n<0?'−':'';
  const money=n=>Number.isFinite(n)?sign(n)+fc(Math.abs(n),'CNY',2):'—';
  const tone=n=>n<0?'ocean-minus':n>0?'ocean-plus':'';
  const day=s=>WealthMath.dayIndex(s);
  function period(range,date,state){
    const {display,fxPeriods,local}=PortfolioAnalysis.overviewComparisons(state,date);
    const label=labels[range];
    const end=day(date);
    let cutoff=range==='month'?day(date.slice(0,7)+'-01')-1:
      range==='year'?day(date.slice(0,4)+'-01-01')-1:range==='today'?end-1:
      range===9999?Number.NEGATIVE_INFINITY:end-range;
    const points=new Map();
    for(const s of [...(D.navHistory||[]),local.prev,local.year]){
      if(!s||s.complete===false||day(s.date)==null||day(s.date)<cutoff||s.date>=date||
         WealthMath.number(s.cny)==null||s.cny<0)continue;
      const prev=points.get(s.date);
      if(!prev||(s.recordedAt||'')>=(prev.recordedAt||''))points.set(s.date,s);
    }
    const base=[...points.values()].sort((a,b)=>a.date.localeCompare(b.date))[0];
    let report;
    if(range==='today')report=display.latest?.span===1?display.latest:null;
    else if(range==='year')report=display.year;
    else if(range===9999)report=display.total;
    else if(base){
      report=WealthInsights.estimatePeriod(D,state,date,base);
      if(report)report.rate=report.capital!=null?report.gain/report.capital:null;
    }
    if(!state.complete)report=null;
    const partial=report&&(range==='month'||range==='year')&&day(report.date)>cutoff&&
      !(range==='year'&&!report.partial);
    if(report&&range!==9999)cutoff=day(report.date);
    const fx=fxPeriods.find(r=>r.label===label);
    return {range,label,cutoff,report,fx,date,partial};
  }
  function draw({label,report:r,fx,date,range,partial},state,hist,limits){
    const amount=$('ov-cny'),cny=state.knownCny;
    if(Number.isFinite(cny)){
      const value=fc(cny,'CNY',2);
      const split=value.match(/^(.*)(\.\d\d)$/);
      amount.textContent=split?split[1]:value;
      if(split){const cents=document.createElement('small');cents.textContent=split[2];amount.append(cents);}
    }
    const name=range===9999?'累计':partial?(range==='month'?'本月':'本年')+'已记录':label;
    const rate=Number.isFinite(r?.rate)?'<b>'+sign(r.rate)+(Math.abs(r.rate)*100).toFixed(2)+'%</b>':'';
    const from=r?.date?.startsWith(date.slice(0,4))?r.date.slice(5):r?.date;
    $('ocean-result').innerHTML=r?
      name+'收益 <strong class="'+tone(r.gain)+'">'+money(r.gain)+rate+'</strong><small>'+from+' 起'+(r.estimated?' · 估算':'')+'</small>':
      name+'收益　— <small>'+(!state.complete?'估值不完整':'暂无可比基准')+'</small>';
    // Only subtract FX from a return calculated over precisely the same dates.
    const matched=r&&Number.isFinite(fx?.total)&&r.date===fx.date;
    const nonFx=matched?WealthMath.sum([r.gain,-fx.total]):null;
    const cell=(action,title,n)=>'<button type="button" data-insight="'+action+'"><span>'+title+
      '</span><strong class="'+tone(n)+'">'+money(n)+'</strong></button>';
    $('ocean-contributions').innerHTML=cell('gain',matched?'投资损益 · 估算':'资产变化',matched?nonFx:r?.delta)+
      (fx?cell('currency','汇率影响 · 估算',matched?fx.total:null):'')+
      cell('gain',r?.principal?'净转入及补记本金':'净转入',r?WealthMath.sum([r.net,r.principal]):null);
    $('ocean-method').textContent='曲线为折算总资产，包含资金进出。收益已扣除已记净转入和补记本金。'+
      (matched?'投资损益为收益扣除汇率影响后的估算值。汇率影响按'+(fx.historical?'各段期初余额':'当前外币余额')+'估算，已包含在收益中。':
        fx?'缺同一时段的收益或汇率基准，暂不拆分。':'滚动区间只列资产变化与净转入。');
    $('ov-trend-empty').textContent=!state.complete?'估值不完整，等待完整快照':range==='today'?'缺少昨日完整估值':'区间内至少需要两次完整估值';
    $('chart-ov').setAttribute('aria-label',label+'人民币总资产走势，共 '+hist.length+' 个估值点');
    const brief=$('ocean-limits');
    brief.hidden=!limits||hist.length<2;
    brief.textContent=brief.hidden?'':'最高 '+fc(hist[limits.high].cny,'CNY',2)+'　最低 '+fc(hist[limits.low].cny,'CNY',2);
    allocation(state);
  }
  function allocation(state){
    const root=$('ocean-allocation'),total=state.knownCny;
    if(!(total>0)){root.textContent=state.complete?'暂无可分配资产':'等待完整估值';return;}
    const b=typeBreakdownForCharts();
    const groups=[['股票与基金',WealthMath.sum([b.stock_us,b.fund_cn]),'#5078f5'],['定期存款',b.term_deposit,'#61b9b6'],
      ['活期现金',b.cash,'#efb762'],['黄金',b.gold,'#a999ec'],['在途 / 暂估',b.in_transit,'#df8eb7'],['其他',b.other,'#8594ae']];
    if(groups.some(([,v])=>v<0)||Math.abs(WealthMath.sum(groups.map(g=>g[1]))-total)>.02){
      root.textContent='分类金额暂无法完整拆分，请查看持仓明细';return;
    }
    let bars='',legend='';
    for(const [label,value,color] of groups){
      if(!value)continue;
      const percent=(100*value/total).toFixed(1).replace(/\.0$/,'')+'%';
      bars+='<i style="flex:'+value+';background:'+color+'"></i>';
      legend+='<span title="'+fc(value,'CNY',2)+'"><i style="background:'+color+'"></i>'+label+' <b>'+percent+'</b></span>';
    }
    root.innerHTML=(!state.complete?'<small>仅含已知估值</small>':'')+'<div class="ocean-track" aria-hidden="true">'+bars+'</div><div class="ocean-legend">'+legend+'</div>';
  }
  function trend(ctx,labels,vals,markers){
    const c=ctx.getContext('2d'),h=ctx.parentElement.clientHeight||130,w=ctx.parentElement.clientWidth||500;
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'rgba(94,169,255,.42)');g.addColorStop(1,'rgba(83,146,250,0)');
    const line=c.createLinearGradient(0,0,w,0);
    line.addColorStop(0,'#6c9dff');line.addColorStop(1,'#89eced');
    return {type:'line',data:{labels,datasets:[{data:vals,borderColor:line,backgroundColor:g,borderWidth:2.4,
      fill:true,cubicInterpolationMode:'monotone',...markers,pointHoverRadius:5,pointBorderWidth:0}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{intersect:false,mode:'index'},
        plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>fc(c.raw,'CNY',2)}}},
        scales:{x:{grid:{display:false},border:{display:false},ticks:{maxRotation:0,autoSkip:false,color:'#c1d4f6',font:{size:11},
          callback:function(i){const last=this.chart.data.labels.length-1,count=this.width<460?3:4;
            if(i!==Math.round(last*Math.round(i*count/last)/count))return '';
            const d=this.getLabelForValue(i);return d.slice(0,4)===this.getLabelForValue(0).slice(0,4)?d.slice(5).replace('-','/'):d.slice(2).replaceAll('-','/');}}},
        y:{grid:{color:'rgba(206,226,255,.13)'},border:{display:false},ticks:{display:w>=580,maxTicksLimit:4,font:{size:11},color:'#c1d4f6',callback:v=>fc(v,'CNY',0)}}}}};
  }
  function privacy(button){
    const page=$('page-overview'),hide=page.classList.toggle('ocean-private');
    // Stop focus, pointer and accessibility navigation into visually obscured figures.
    for(const area of page.querySelectorAll('.ocean-balance,.ocean-return,.term-nav-chart,#ocean-contributions,#ocean-history,#wi-home,.term-nav-goal,.term-alloc-card,#wi-strip,.term-zone-portfolio,#ocean-allocation,#valuation-explanation')){
      area.inert=hide;
    }
    button.setAttribute('aria-pressed',String(hide));
    button.setAttribute('aria-label',hide?'显示总览金额':'隐藏总览金额');
    button.firstElementChild.className='ti ti-eye'+(hide?'-off':'');
  }
  function more(button){
    const open=$('ocean-more').hidden;
    $('ocean-more').hidden=!open;
    button.setAttribute('aria-expanded',String(open));
  }
  window.OceanOverview={period,draw,trend,privacy,more};
})();
