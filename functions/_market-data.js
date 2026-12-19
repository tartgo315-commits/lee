// Public releases only. All dates with a clock are stored as UTC instants.
// A publication date without a verified clock stays a civil date.
const BLS='https://www.bls.gov', BEA='https://www.bea.gov', CENSUS='https://www.census.gov';
const FED='https://www.federalreserve.gov', TREASURY='https://home.treasury.gov';
export const sources={
  cpi:BLS+'/news.release/cpi.nr0.htm', jobs:BLS+'/news.release/empsit.nr0.htm',
  cpical:BLS+'/schedule/news_release/cpi.htm', jobscal:BLS+'/schedule/news_release/empsit.htm',
  bea:BEA+'/news/current-releases', beacal:BEA+'/news/schedule',
  beajson:'https://apps.bea.gov/API/signup/release_dates.json',
  retail:CENSUS+'/economic-indicators/indicator.xml', retailcal:CENSUS+'/retail/release_schedule.html',
  retailPage:CENSUS+'/retail/sales.html', fed:FED+'/monetarypolicy/fomccalendars.htm',
  rule:FED+'/economy-at-a-glance-policy-rate.htm',
  bonds:TREASURY+'/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=',
  method:TREASURY+'/policy-issues/financing-the-government/interest-rate-statistics'
};

export function requireValue(v){
  if(v==null || v===false || v==='' || (typeof v==='number'&&!Number.isFinite(v))) throw Error('Unconfirmed release');
  return v;
}
export function plain(html){
  return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<[^>]*>/g,' ').replace(/&#(x[\da-f]+|\d+);/gi,(_,v)=>String.fromCodePoint(v[0]==='x'?parseInt(v.slice(1),16):Number(v)))
    .replace(/&nbsp;|&thinsp;/gi,' ').replace(/&amp;/g,'&').replace(/&minus;|−/g,'-').replace(/\s+/g,' ').trim();
}
const ET='America/New_York', months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const two=n=>String(n).padStart(2,'0');
function month(s){return requireValue(months.indexOf(s.slice(0,3).toLowerCase())+1||null);}
export function dateOnly(s){
  const [,m,d,y]=requireValue(s.match(/([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(20\d\d)\b/));
  const day=y+'-'+two(month(m))+'-'+two(d);
  requireValue(new Date(day+'T12:00:00Z').toISOString().startsWith(day));
  return day;
}
const offsets=new Map();
export function localInstant(day,clock,zone=ET){
  const [,hours,minutes,ampm]=requireValue(clock.match(/^(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\.?$/i));
  requireValue(+hours>0 && +hours<=12 && +(minutes||0)<60);
  const t=Date.parse(day+'T'+two(+hours%12+(/p/i.test(ampm)?12:0))+':'+(minutes||'00')+':00Z');
  if(!offsets.has(zone))offsets.set(zone,new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'shortOffset'}));
  const fmt=offsets.get(zone);
  const offset=Number(fmt.formatToParts(t+6*3600000).find(p=>p.type==='timeZoneName').value.slice(3));
  return new Date(t-requireValue(offset)*3600000).toISOString();
}
function embargo(s){
  const [,clock,date]=requireValue(s.match(/embargoed until.{0,38}?(\d{1,2}:\d\d\s*[ap]\.m\.).{0,35}?([a-z]+ \d{1,2}, 20\d\d)/i));
  return localInstant(dateOnly(date),clock);
}
function monthLabel(s){
  const [,m,y]=requireValue(s.match(/([a-z]+)\.?\s+(20\d\d)/i));
  return y+'年'+month(m)+'月';
}
function nextAfter(events,now,published){
  const sorted=events.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  return {next:sorted.find(e=>Date.parse(e.at)>now)||null,
    overdue:sorted.some(e=>Date.parse(e.at)<=now && Date.parse(e.at)>Date.parse(published))};
}
export function monthSchedule(html,retail=false){
  const text=plain(html);
  const fixed=retail?requireValue(text.match(/Advance Monthly Retail Trade Report Data Month Release Date at (\d+:\d+ [ap]m)/i))[1]:null;
  const rows=retail?text.split(/Advance Monthly Retail Trade Report Data Month/i)[1].split(/Monthly Retail Trade Report Data Month|Monthly Wholesale|Historic/i)[0]:text;
  const pattern=retail?/([a-z]+ 20\d\d) ([a-z]+\.? \d{1,2}, 20\d\d)/gi:
    /([a-z]+ 20\d\d) ([a-z]+\.? \d{1,2}, 20\d\d) (\d{1,2}:\d\d [ap]m)/gi;
  const map=[];
  for(const [,period,date,clock] of rows.matchAll(pattern)){
    if(!months.includes(period.slice(0,3).toLowerCase())) continue;
    map.push({period:monthLabel(period),at:localInstant(dateOnly(date),fixed||clock)});
  }
  requireValue(map.length>0);
  return map;
}
function signed(verb,n){return /decreas|declin|fell|down|drop|lost|reduc|contract/i.test(verb)?-Math.abs(+n):+n;}
export function blsData(key,html){
  const s=plain(html), released=embargo(s);
  const period=monthLabel(requireValue(s.match(/(?:CONSUMER PRICE INDEX|THE EMPLOYMENT SITUATION) [-–—] ([a-z]+ 20\d\d)/i))[1]);
  const base={period,released,source:sources[key],calendar:sources[key+'cal']};
  if(key==='cpi'){
    const table=requireValue(s.split(/Table A\. Percent changes in CPI for All Urban Consumers/i)[1]).slice(0,2800);
    function row(re){
      const v=requireValue(table.match(re))[1].trim().split(/\s+/).map(Number);
      requireValue(v.length===8 && v.every(Number.isFinite));
      return [v[7],v[6]];
    }
    const [yoy,mom]=row(/All items ((?:[+-]?\d+\.\d+\s+)+)Food/i);
    const [coreYoy,coreMom]=row(/All items less food and energy ((?:[+-]?\d+\.\d+\s+)+)Commodities/i);
    return {...base,values:{yoy,mom,coreYoy,coreMom}};
  }
  const [,phrase,count]=requireValue(s.match(/Total nonfarm payroll employment (.{0,105}?)([+-]?\d{1,3}(?:,\d{3})+)\b/i));
  const payroll=signed(phrase,count.replace(/,/g,''));
  const unemployment=+requireValue(s.match(/unemployment rate [^%]{0,110}?(\d+\.\d+) percent\b/i))[1];
  const wage=requireValue(s.match(/average hourly earnings for all employees on private nonfarm payrolls (.{0,155}?)\$([\d.]+\d)\b(.{0,230})/i));
  const hourly=+wage[2], change=wage[1].match(/([\d.]+) percent/i);
  const annual=wage[3].match(/(?:12 months|year)[^%]{0,100}?earnings (.{0,45}?)([\d.]+) percent/i);
  return {...base,values:{payroll,unemployment,hourly,wageMom:change?signed(wage[1],change[1]):null,
    wageYoy:annual?signed(annual[1],annual[2]):null}};
}

function beaPeriod(key,s){
  if(key==='pce')return monthLabel(requireValue(s.match(/Personal Income and Outlays, ([a-z]+ 20\d\d)/i))[1]);
  const [,stage,q,y]=requireValue(s.match(/(?:GDP|Gross Domestic Product) \((Advance|Second|Third) Estimate\).{0,145}?([1-4])(?:st|nd|rd|th) Quarter(?: of)? (20\d\d)/i));
  return y+' Q'+q+' · '+({advance:'初值',second:'二次估计',third:'三次估计'})[stage.toLowerCase()];
}
function pcePair(s){
  const changes=Array.from(s.matchAll(/(increased|decreased|rose|fell|declined) (?:by )?(\d+\.\d+) percent|was unchanged|remained unchanged/gi));
  requireValue(/excluding food and energy/i.test(s) && changes.length>=2);
  return changes.slice(0,2).map(m=>m[1]?signed(m[1],m[2]):0);
}
export function beaData(key,html){
  const s=plain(html), released=embargo(s), section=s.slice(s.search(/EMBARGOED UNTIL/i));
  const period=beaPeriod(key,section.slice(0,500));
  if(key==='gdp'){
    const [,verb,v]=requireValue(section.match(/Real gross domestic product \(GDP\s*\) (increased|decreased|declined|grew|fell|contracted) at an annual rate of ([\d.]+) percent/i));
    return {period,released,values:{annualized:signed(verb,v)}};
  }
  const m=requireValue(section.match(/From the preceding month, the PCE price index(.{1,340}?)From the same month one year ago, the PCE price index(.{1,290})/i));
  const [mom,coreMom]=pcePair(m[1]),[yoy,coreYoy]=pcePair(m[2]);
  return {period,released,values:{mom,coreMom,yoy,coreYoy}};
}
async function bea(key,get,now){
  const list=await get(sources.bea);
  const slug=key==='gdp'?/href="(\/news\/20\d\d\/(?:gdp|gross-domestic-product)-(?:advance|second|third)-estimate-[\w-]+)"/i:
    /href="(\/news\/20\d\d\/personal-income-and-outlays-[\w-]+)"/i;
  const source=BEA+requireValue(list.match(slug))[1], release=await get(source);
  const result={...beaData(key,release),source,calendar:sources.beacal};
  try{return {...result,...await beaSchedule(key,get,now,result,release)};}
  catch{return {...result,calendarError:true,next:null};}
}
async function beaSchedule(key,get,now,result,release){
  const name=key==='gdp'?'Gross Domestic Product':'Personal Income and Outlays';
  const times=JSON.parse(await get(sources.beajson))[name].release_dates;
  requireValue(times.length>0);
  const schedule=nextAfter(times.map(d=>({at:new Date(d).toISOString()})),now,result.released);
  if(schedule.next){
    const text=plain(release).split(/Next release:/i)[1]||'';
    const note=text.match(/([a-z]+ \d{1,2}, 20\d\d), at (\d{1,2}:\d\d [ap]\.m\.)/i);
    if(note && localInstant(dateOnly(note[1]),note[2])===schedule.next.at){
      try {schedule.next.period=beaPeriod(key,text.slice(0,230));} catch { /* date only */ }
    }
  }
  return schedule;
}
export function retailData(xml){
  const item=requireValue(Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),m=>m[1]).find(x=>/>retail_sales<\/guid>/.test(x)));
  const released=new Date(requireValue(item.match(/<pubDate>([^<]+)</))[1]).toISOString();
  const [,label,mom]=requireValue(item.match(/([a-z]+ 20\d\d):\s*([+-]?[\d.]+)\*?\s*% Change/i));
  const amount=item.match(/sales for [a-z]+ 20\d\d were \$([\d,.]+) billion/i);
  return {released,period:monthLabel(label),source:sources.retailPage,feed:sources.retail,calendar:sources.retailcal,
    values:{mom:requireValue(+mom),amount:amount?+amount[1].replace(/,/g,''):null}};
}

export function treasury(xml,now){
  const rows=[];
  const today=new Date(now).toISOString().slice(0,10);
  for(const entry of xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)){
    const tag=k=>entry[1].match(new RegExp('<d:'+k+'[^>]*>([^<]+)</d:'+k+'>'))?.[1];
    const date=tag('NEW_DATE')?.slice(0,10), twoYear=tag('BC_2YEAR'), tenYear=tag('BC_10YEAR');
    if(!date || !twoYear || !tenYear || !Number.isFinite(+twoYear + +tenYear))continue;
    if(date<=today)rows.push({period:date,values:{twoYear:+twoYear,tenYear:+tenYear}});
  }
  rows.sort((a,b)=>b.period.localeCompare(a.period));
  for(const row of rows){
    const observed=localInstant(row.period,'3:30 pm');
    if(Date.parse(observed)<=now)return {...row,observed};
  }
}

function decimal(s){
  if(!s.includes('/'))return requireValue(+s);
  const [num,b]=s.split('/'),[a,n]=num.includes('-')?num.split('-'):[0,num];
  return requireValue(+a+n/b);
}
export function statementData(html){
  const s=plain(html);
  const [,date,clock]=requireValue(s.match(/([a-z]+ \d{1,2}, 20\d\d) Federal Reserve issues FOMC statement For release at (\d+:\d\d [ap]\.m\.)/i));
  const [,decision,low,high]=requireValue(s.match(/(maintain|keep|raise|increase|lower|reduce|cut) the target range for the federal funds rate.{0,65}? (?:at|to|of) ([\d./-]+) to ([\d./-]+) percent/i));
  const action=({maintain:'维持',keep:'维持',raise:'上调',increase:'上调',lower:'下调',reduce:'下调',cut:'下调'})[decision.toLowerCase()];
  const period=dateOnly(date);
  requireValue(decimal(high)>decimal(low));
  return {period,released:localInstant(period,clock),values:{action,low:decimal(low),high:decimal(high)}};
}
export function fedSchedule(html){
  const events=[];
  for(const [,year,chunk] of html.matchAll(/(20\d\d) FOMC Meetings([\s\S]*?)(?=20\d\d FOMC Meetings|$)/gi)){
    for(const [,monthText,days] of chunk.matchAll(/class="fomc-meeting__month[^"]*">([\s\S]{1,160}?)<\/div>\s*<div class="fomc-meeting__date[^"]*">([^<]+)/gi)){
      const end=days.trim().match(/^\d{1,2}\s*[-–]\s*(\d{1,2})(\*)?$/);
      if(!end)continue;
      const date=year+'-'+two(month(plain(monthText).split('/').at(-1).trim()))+'-'+two(end[1]);
      // Federal Reserve's stated second-day release time. Meeting dates are provisional.
      events.push({at:localInstant(date,'2:00 pm'),period:end[2]?'议息 · 含预测':'议息',tentative:true});
    }
  }
  requireValue(events.length>0);
  return events;
}
export function dotTable(html){
  const table=html.match(/id="(xt\d+)">Figure 2\. FOMC participants[^<]+<\/h4>[\s\S]{0,500}?<table\b[^>]*>([\s\S]*?)<\/table>/i);
  if(!table)return null;
  const [head,...rows]=Array.from(table[2].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),r=>
    Array.from(r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi),c=>plain(c[1])));
  const years=head.slice(1).map(s=>s==='Longer run'?'长期':s);
  if(!years.length||!years.every(s=>/^(?:20\d\d|长期)$/.test(s)))return null;
  const cells=rows.map(r=>r.map(Number));
  if(!cells.length||!cells.every(r=>r.length===head.length && Number.isFinite(r[0]) &&
    r.slice(1).every(n=>Number.isInteger(n)&&n>=0&&n<=25)))return null;
  return {anchor:table[1],years,cells:cells.filter(r=>r.slice(1).some(Boolean))};
}
async function fed(get,now){
  const cal=await get(sources.fed);
  const dates=Array.from(cal.matchAll(/href="\/newsevents\/pressreleases\/monetary(\d{8})a\.htm"/g),m=>m[1]).sort().reverse();
  for(const stamp of dates){
    if(stamp>new Date(now).toISOString().slice(0,10).replace(/-/g,''))continue;
    const source=FED+'/newsevents/pressreleases/monetary'+stamp+'a.htm';
    const data=statementData(await get(source));
    requireValue(data.period.replace(/-/g,'')===stamp);
    if(Date.parse(data.released)>now)continue;
    const result={...data,source,calendar:sources.fed,rule:sources.rule};
    try{Object.assign(result,nextAfter(fedSchedule(cal),now,data.released));}
    catch{result.calendarError=true;}
    const sep='/monetarypolicy/fomcprojtabl'+stamp+'.htm';
    if(cal.includes('href="'+sep+'"')){
      result.sep=FED+sep;
      try{
        result.dots=dotTable(await get(result.sep));
        if(result.dots)result.sep+='#'+result.dots.anchor;
        else result.sepError=true;
      }catch {result.sepError=true;}
    }
    return result;
  }
  throw Error('No published decision');
}

export async function macro(key,get,now){
  if(key==='gdp'||key==='pce')return bea(key,get,now);
  if(key==='fed')return fed(get,now);
  if(key==='bonds'){
    const year=+new Intl.DateTimeFormat('en-US',{year:'numeric',timeZone:ET}).format(now);
    for(const y of [year,year-1]){
      const source=sources.bonds+y;
      const row=treasury(await get(source),now);
      if(row)return {...row,source,method:sources.method,overdue:now-Date.parse(row.observed)>4*86400000};
      if(new Date(now).getUTCMonth()!==0)break;
    }
    throw Error('No complete curve');
  }
  const [release,calendar]=await Promise.all([get(sources[key]),get(sources[key+'cal']).catch(()=>null)]);
  const result=key==='retail'?retailData(release):blsData(key,release);
  try{
    const events=monthSchedule(calendar,key==='retail');
    return {...result,...nextAfter(events,now,result.released)};
  }catch{return {...result,calendarError:true,next:null};}
}

