const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('Node 24 and front-end mirrors',()=>{
  assert.equal(process.versions.node.split('.')[0],'24');
  for (const name of ['index.html','portfolio-analysis.css','wealth-design.css']){
    assert.ok(fs.readFileSync(name).equals(fs.readFileSync('public/'+name)),name);
  }
});

const {chromium}=require("playwright-core");
const {execFileSync}=require("node:child_process");
const read=path=>fs.readFileSync(path,'utf8');
const html=read('public/index.html');
function part(from, to) {
  const a=html.indexOf(from), b=html.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,from);
  return html.slice(a,b);
}
// Mount only the two view fragments. No boot scripts, storage, network or login.
const overview=part('<div class="page active" id="page-overview">','<section class="term-zone term-zone-portfolio">')+'</div></div>';
const history=part('<div class="page" id="page-history">','<section id="history-panel-returns"')+'</div>';
const css=[...html.matchAll(/<style>([\s\S]*?)<\/style>|<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(m=>m[1]||read('public/'+m[2])).join('\n');
assert.ok(css.includes('#ov-extremes')&&css.includes('--control-link'));
fs.writeFileSync('layout.html',overview+history);
fs.writeFileSync('preflight.css','@tailwind base;\n@tailwind utilities;\n');
execFileSync('node_modules/.bin/tailwindcss',['-i','preflight.css','--content','layout.html','-o','base.css']);
const iconBase='node_modules/@tabler/icons-webfont/dist/';
const iconData=fs.readFileSync(iconBase+'fonts/tabler-icons.woff2').toString('base64');
const icons=read(iconBase+'tabler-icons.min.css').replace(/@font-face\s*\{[^}]*\}/,'@font-face{font-family:"tabler-icons";src:url(data:font/woff2;base64,'+iconData+')}');
const font=fs.readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64');
const doc='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,'+font+')}\n'+read('base.css')+icons+'\n'+css+'</style></head><body><div class="main-wrap"><div class="main">'+overview+history+'</div></div></body></html>';
const charts=part('const fmt=(n,d=0)','function toCNY(v,c)')+'\n'+part('function setRange(days,btn)','// ══ REGION PAGE')+'\n'+part('let _navChartInst=null;', 'const HISTORY_TABS=');
const mock=()=>{
  window.today=()=> '2031-06-30';
  window.currentIntelligenceRows=()=>[];
  window.D={navHistory:[]};
  window.valuationStatus=()=>({estimated:[],complete:true,knownCny:window.amount,rows:[{}]});
  window.PortfolioMetrics={
    series:d=>d.navHistory,adjusted:()=>({max:.1853})
  };
  window.WealthMath={
    dayIndex:s=>Date.parse(s)/86400000,round:n=>n,number:Number,sum:a=>a.reduce((v,w)=>v+w,0)
  };
};
const fill=(mode)=>{
  const big=mode==='long',empty=mode==='empty',now=mode==='today',size=big?1e5:1;
  const v=empty?0:Math.round((now?5781234:3456789)*size);
  window.amount=v;
  const days=[580,164,93,77,67,53,37,32,27,25,23,21,19,17,15,14,9,7,6,5,4,3,2,1];
  D.navHistory=empty?[]:days.map((d,i)=>({
    date:new Date(Date.parse(today())-86400000*d).toISOString().slice(0,10),
    cny:size*(2750000+i*31000+140000*Math.cos(i*1.6)+(d===19?-430000:d===4?422000:0))+.34
  }));
  const val=(id,s)=>document.getElementById(id).textContent=s;
  val('ov-cny',fc(v,'CNY'));val('ov-usd',fc(v/7.1,'USD'));val('ov-aud',fc(v/4.6,'AUD'));
  const update=document.getElementById('quote-recomputed-at');
  update.hidden=false;update.textContent='更新于 18:10';
  document.getElementById('valuation-explanation').innerHTML='<button class="valuation-details-btn">估值说明</button>';
  const item=(title,gain,date)=>empty?null:{title,gain:gain*size,date,net:5340*size,delta:6543*size,estimated:big};
  WealthInsights.periods=()=>({display:{latest:item('今日收益',1234.56,'2031-06-29'),year:item('今年收益',-34567.89,'2030-12-31'),total:item('累计收益',123456.78,'2030-01-01')}});
  WealthInsights.checks=()=>empty?[]:[{title:'查看估值明细',action:'gain',severity:1}];
  PortfolioAnalysis.rangeReturn=()=>empty?null:{estimated:big,date:'2031-06-01',gain:12345.67*size,net:0,delta:5678*size,principal:0};
  PortfolioAnalysis.dashboard();
  document.querySelector('#ov-dash').classList.toggle('is-empty',empty);
  val('goal-current',fc(v,'CNY'));val('goal-target','目标 '+fc(6000000*size,'CNY'));val('goal-pct','57.6%');
  val('goal-remaining','还差 '+fc(2543211*size,'CNY'));val('goal-eta','预计达成 2035-06');
  for(const id of ['ov-alloc-legend','ov-liq-legend']){
    document.getElementById(id).innerHTML=['第一组','第二组','第三组'].map((name,i)=>'<div class="ov-pie-leg-row"><span class="ov-pie-leg-dot" style="background:#729acc"></span><span class="ov-pie-leg-name">'+name+'</span><span class="ov-pie-leg-val">'+[50,30,20][i]+'% · '+fc(v*[.5,.3,.2][i],'CNY')+'</span></div>').join('');
  }
  for(const id of ['chart-goal','chart-alloc-region','chart-alloc-liq']){
    if(!Chart.getChart(id))new Chart(document.getElementById(id),{type:'doughnut',data:{datasets:[{data:id==='chart-goal'?[58,42]:[50,30,20],borderWidth:0,backgroundColor:['#4f80d5','#52beaa','#9288d7']}]},options:{animation:false,cutout:'80%',maintainAspectRatio:false,plugins:{legend:{display:false}}}});
  }
};

const inspect=({view,mode})=>{
  const ov=view==='overview',empty=mode==='empty';
  const root=document.querySelector(ov?'#ov-dash':'#page-history');
  const get=q=>root.querySelector(q),box=e=>e.getBoundingClientRect(),r=q=>box(get(q));
  const fails=[],ok=(test,msg)=>{if(!test)fails.push(msg)};
  const tag=e=>e.id||e.className||e.tagName;
  ok(root.scrollWidth<=root.clientWidth+1&&document.querySelector('.main').scrollWidth<=innerWidth+1,'page overflow');
  const chart=r(ov?'.nav-chart-wrap':'.history-chart-plot');
  ok(chart.height>=(ov?125:183)&&chart.width>innerWidth*.4,'plot '+chart.width+' x '+chart.height);
  if(!empty)ok(chart.bottom<=r('.nav-extremes').top+1,'chart placement');
  if(mode==='today'){
    if(ov&&[1440,1920].includes(innerWidth))ok(box(root).height<=550,'desktop dashboard height '+box(root).height);
    if(ov&&innerWidth===320)ok(r('#wi-strip').top<775,'smallest screen '+r('#wi-strip').top);
    if(ov&&[375,390,430].includes(innerWidth))ok(r('#wi-strip').top<=710,'mobile shortcut position '+r('#wi-strip').top);
    if(!ov){
      ok(chart.height<=310,'history plot density');
      const tabs=[...root.querySelectorAll('.history-tabs [role=tab]')];
      ok(tabs.every(t=>box(t).top===box(tabs[0]).top&&box(t).width>=44&&box(t).height>=(innerWidth<=1000?44:32)),'navigation sizing');
    }
  }
  const cv=get(ov?'#chart-ov':'#nav-history-chart');
  ok(get('.nav-extremes').hidden===empty,'record visibility');
  ok(r(ov?'#ov-trend-empty':'#nav-chart-empty').height>0===empty,'empty state');
  if(!empty){
    ok(Math.abs(box(cv).height-chart.height)<2&&cv.width>100 && Chart.getChart(cv)?.chartArea.width>80,'canvas');
    for(const selector of ['.nav-date span','time','strong','.nav-relative']){
      const a=r('.nav-high '+selector), b=r('.nav-low '+selector);
      ok(Math.abs(a.top-b.top)<1,selector+' alignment');
    }
    for(const record of root.querySelectorAll('.nav-extreme')){
      const money=record.querySelector('strong');
      ok(box(money).height<parseFloat(getComputedStyle(money).lineHeight)*1.5,'amount wrap '+box(money).width);
      let nodes=[...record.querySelectorAll('span,time,em,strong')].map(box);
      for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
        const a=nodes[i],b=nodes[j];
        ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<1,'record collision '+i+' '+j);
      }
    }
  }
  const rt=[...root.querySelectorAll('.range-tabs .rt')];
  ok(rt.length===3&&rt.filter(a=>a.classList.contains('active')).length===1,'range active');
  ok(rt.every(a=>box(a).width>=43&&box(a).height>=(innerWidth<=1000?43:31)&&box(a).top===box(rt[0]).top),'range sizing');
  if(ov){
    const hero=r('.term-nav-hero'),tree=r('.term-nav-chart'),stats=r('#wi-home'),strip=r('#wi-strip');
    ok(innerWidth<=740?Math.abs(hero.bottom-tree.top)<1:Math.abs(hero.right-tree.left)<1&&hero.top===tree.top,'panel seam '+hero.bottom+' '+tree.top);
    ok(tree.bottom<=stats.top&&stats.bottom<=strip.top,'order');
    ok(r('.term-nav-chart-foot').bottom<=chart.top,'chart controls');
    ok(getComputedStyle(get('button[data-insight="risk"]')).backgroundColor!==getComputedStyle(get('.wi-stats button')).backgroundColor,'risk');
    ok(root.querySelectorAll('.wi-stats button').length===4,'metric count');
    ok(r('#ov-cny').height<parseFloat(getComputedStyle(get('#ov-cny')).lineHeight)*1.5,'CNY wrap');
  }else{
    ok(r('#daily-nav-status').bottom<=r('#nav-chart-wrap').top,'status');
    ok(r('#nav-chart-wrap').bottom<=r('#history-panel-trend>.privacy-note').top,'note');
  }
  for(const e of root.querySelectorAll(ov?'*:not(canvas)':'.history-tabs *,#daily-nav-status,#nav-chart-wrap,#nav-chart-wrap *')){
    const b=box(e);
    if(!(b.width&&b.height)||e.closest('.visually-hidden,[hidden]')||e.tagName==='CANVAS')continue;
    ok(b.left>=-1&&b.right<=innerWidth+1,'out of viewport '+tag(e));
    if(e.clientWidth>0)ok(e.scrollWidth<=e.clientWidth+1,'overflow '+tag(e)+' '+e.scrollWidth+'/'+e.clientWidth);
    if(e.clientHeight>0 && /hidden|clip/.test(getComputedStyle(e).overflowY))ok(e.scrollHeight<=e.clientHeight+1,'clip '+tag(e));
  }
  return {fails,w:Math.round(chart.width),h:Math.round(chart.height),y:Math.round(chart.y),total:Math.round(box(root).height),start:Math.round(r(ov?"#wi-strip":"#nav-chart-wrap").top)};
};
async function run(){
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true});
  const errors=[],samples=[];let count=0,clicks=0;
  try{
    for (const mobile of [false,true]){
      const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
      page.on('pageerror',e=>{errors.push(e.message);console.log('FAIL: page',e.message.slice(0,200))});
      await page.route('**/*',route=>route.abort());
      await page.setContent(doc);
      await page.addScriptTag({path:'node_modules/chart.js/dist/chart.umd.js'});
      await page.evaluate(mock);
      await page.addScriptTag({path:'wealth-insights.js'});
      await page.addScriptTag({path:'portfolio-analysis.js'});
      await page.addScriptTag({content:'let ovChart=null,ovRange=30,__ovChartDays=null,__ovChartDark=null;Chart.defaults.animation=false;\n'+charts});
      const cdp=await page.context().newCDPSession(page);
      for(const w of (mobile?[320,360,375,390,430,540,740]:[741,768,960,1000,1001,1180,1280,1440,1920])){
        await page.setViewportSize({width:w,height:mobile?844:900});
        for(const light of [true,false]){
          await page.evaluate(light=>document.body.classList.toggle('light',light),light);
          for(const mode of ['today','long','empty']){
            await page.evaluate(fill,mode);
            for(const view of ['overview','history']){
              await page.evaluate(v=>{
                const ov=v==='overview';
                document.querySelector('#page-overview').classList.toggle('active',ov);
                document.querySelector('#page-history').classList.toggle('active',!ov);
                document.querySelector('.main').scrollTop=0;window.scrollTo(0,0);
                if(ov)setRange(30,document.querySelector('.term-nav-chart .rt'));else renderNavChart('ALL');
              },view);
              await page.evaluate(async()=>{await document.fonts.ready; await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))});
              const label=[w,light?'light':'dark',mode,view].join('-');
              const result=await page.evaluate(inspect,{mode,view});
              count++;
              if(result.fails.length)errors.push(label+': '+result.fails.slice(0,5).join(', '));
              if(w<=430&&mode==='today'&&view==='overview')console.log("QA: width and component sizes",w,light,await page.evaluate(()=>JSON.stringify([...document.querySelectorAll('#ov-dash>*,#wi-home>*')].map(e=>[e.id||e.className,e.offsetTop,e.offsetHeight]))));
              if(mode==='today'&&light)samples.push([w,view,result.w,result.h,result.y,result.total,result.start]);
              if(mode==='today'&&(w===1440&&!light||w===390&&light||w===320&&light&&view==="overview"||w===430&&!light&&view==="overview")||mode==='long'&&w===320&&light){
                const shot=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:79,captureBeyondViewport:true,clip:{x:0,y:0,width:w,height:mobile?1050:665,scale:mobile?.9:.82}});
                for(const m of shot.data.match(/.{1,6500}/g))console.log('SHOT_'+label+' '+m);
              }
              if(mode==='today'&&(w===320||w===1440||w===390)){
                const sel=view==='overview'?'.term-nav-chart .rt':'#nav-chart-wrap .rt';
                const btn=page.locator(sel);
                for(const i of [1,2,0]){
                  await btn.nth(i).click({timeout:3500});
                  assert.ok(await btn.nth(i).evaluate(b=>b.classList.contains('active')));
                  clicks++;
                }
              }
            }
          }
        }
      }
      await page.close();
    }
    console.log('QA: width,view,plot width/height/top,view height,strip or panel top '+JSON.stringify(samples));
    for(const item of errors.slice(0,32))console.log('FAIL: '+item);
    console.log('RESULT: layouts '+count+', range clicks '+clicks+', errors '+errors.length);
    assert.equal(errors.length,0);
  }finally{await browser.close()}
}
run().catch(err=>{console.error('FAIL: '+err.stack.slice(0,1000));process.exitCode=1});
