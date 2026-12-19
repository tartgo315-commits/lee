import {plain,requireValue,dateOnly,localInstant} from './_market-data.js';

const SEC='https://www.sec.gov', NV='https://nvidianews.nvidia.com', GO='https://abc.xyz';
const tickers=SEC+'/files/company_tickers.json', nvCalendar=NV+'/news?q=financial+results', goCalendar=GO+'/investor/news/';
const qNumber=s=>['first','second','third','fourth'].indexOf(s.toLowerCase())+1;
const safeFile=s=>/^[\w-]+\.html?$/i.test(s);
function filing(r,i,cik){
  const accession=r.accessionNumber[i].replace(/-/g,'');
  requireValue(/^\d{18}$/.test(accession)&&safeFile(r.primaryDocument[i]));
  return SEC+'/Archives/edgar/data/'+cik+'/'+accession+'/'+r.primaryDocument[i];
}
function pressLink(html){
  for(const [,file,title] of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/ig)){
    if(safeFile(file)&&(/press release|earnings (?:release|results)|^99\.0?1\b/i.test(plain(title))||/ex(?:hibit)?[-_]?99[-_]?1|pr\.htm/i.test(file)))return file;
  }
  throw Error('Missing earnings exhibit');
}

// Filings use different fiscal calendars, units, and column order. Only read
// explicitly labelled rows, preserving the issuer's reporting currency.
function issuerValues(cik,s,v){
  const money=m=>m[1].includes('(')?-Number(m[1].replace(/[(),]/g,'')):Number(m[1].replace(/,/g,''));
  let m;
  if(cik===1318605){
    // Tesla: five quarterly observations, newest last, then changes.
    const table=s.match(/F I N A N C I A L S U M M A R Y \(Unaudited\) \(\$ in millions,[^)]*\)(?: Q[1-4]-20\d\d){5} YoY(.{0,2800})/i)?.[1]||'';
    m=table.match(/Total revenues(?: [\d,]+){4} ([\d,]+)\b/i);
    if(m)v.revenue=money(m)/100;
    m=table.match(/EPS attributable to common stockholders, diluted \(GAAP\)(?: \(?[\d.]+\)?){4} (\(?[\d.]+\)?)/i);
    if(m)v.eps=money(m);
    if(/O U T L O O K Volume.{0,1600}optimizing our existing production capacity before building new factories/i.test(s))v.guidance='扩建工厂及产线前，优先提高现有产能利用率';
  }
  if(cik===1341439){
    m=s.match(/Total quarterly revenues (?:increased|decreased) [\d.]+% to \$([\d.]+) billion/i);
    if(m)v.revenue=money(m)*10;
    m=s.match(/EARNINGS PER SHARE ATTRIBUTABLE TO COMMON SHAREHOLDERS: Basic .{0,60}?Diluted \$ (\(?\d+\.\d+\)?)/i);
    if(m)v.eps=money(m);
    m=s.match(/Guidance for Q([1-4]) FY (20\d\d).{0,160}?Total revenues are expected to grow .{0,100}?between ([\d.]+)% and ([\d.]+)% in USD/i);
    if(m)v.guidance='FY'+m[2]+' Q'+m[1]+' 美元营收预计增长 '+m[3]+'%–'+m[4]+'%';
  }
  if(cik===1876042){
    m=s.match(/Total revenue and reserve income in Q[1-4].\d\d of \$([\d,.]+) million/i);
    if(m){v.revenue=money(m)/100;v.revenueLabel='收入及储备收益 · 亿美元';}
    m=s.match(/Earnings \(loss\) per share attributable to common stockholders: Basic .{0,80}?Diluted \$ (\(?\d+\.\d+\)?)/i);
    if(m)v.eps=money(m);
    m=s.match(/Other Revenue FY (20\d\d) \$([\d.]+)[-–]\$([\d.]+)M\b/i);
    if(m)v.guidance='FY'+m[1]+' 其他收入 '+(+m[2]/100)+'–'+(+m[3]/100)+' 亿美元';
  }
  if(cik===1822966){
    m=s.match(/Three Months Ended .{0,150}?\(in thousands, except share and per share amounts\) (?:20\d\d ){4}Revenue(?: \([^)]*\))? \$ ([\d,]+)/i);
    if(m){v.revenue=money(m)/100000;v.revenueThousands=money(m);}
    m=s.match(/Loss per Share of Class A Common Stock: Basic and Diluted \$ (\(?\d+\.\d+\)?)/i);
    if(m)v.eps=money(m);
  }
  if(cik===1181412){
    m=s.match(/Net income \(loss\) per share of common stock attributable to common shareholders Basic .{0,260}?Diluted [.\s]+\$ (\(?\d+\.\d+\)?)/i);
    if(m)v.eps=money(m);
  }
}

async function koreanRelease(symbol,get,now){
  const calendar='https://news.skhynix.com/en/tag/financial-results/';
  const list=await get(calendar);
  const [,source,q,y]=requireValue(list.match(/href="(https:\/\/news\.skhynix\.com\/en\/q([1-4])-(20\d\d)-business-results\/)"/i));
  const s=plain(await get(source));
  const label=requireValue(s.match(/SK hynix Announces ([1-4])Q(\d\d) Financial Results/i));
  requireValue(label[1]===q&&label[2]===y.slice(-2));
  const [,date,revenue,op]=requireValue(s.match(/Seoul, ([a-z]+ \d{1,2}, 20\d\d).{0,200}?recorded ([\d.]+) trillion won in revenues?, ([\d.]+) trillion won in operating profit/i));
  const releasedDay=dateOnly(date);
  const values={revenueWon:+revenue,operatingWon:+op};
  const outlook=s.match(/expects the structure in which demand exceeds supply to persist through (20\d\d)/i);
  if(outlook)values.guidance='预计存储器供不应求将持续至 '+outlook[1]+' 年';
  return {source,calendar,period:y+' Q'+q,company:'SK hynix',symbol,releasedDay,location:'韩国',values,
    overdue:now-Date.parse(releasedDay)>130*86400000,next:null};
}

export function parseResults(html,form="",cik=0){
  const s=plain(html),intro=s.slice(0,1800);
  const head=intro.match(/(First|Second|Third|Fourth)[- ]Quarter (?:Fiscal (?:Year )?)?(20\d\d)/i);
  const end=intro.match(/quarter (?:of [^,]{1,45}, )?(?:ended|ending) ([a-z]+\.? \d{1,2}, 20\d\d)/i);
  const stamp=intro.match(/([a-z]{3,9}\.? \d{1,2}, 20\d\d)\s*(?:[—–―-]\s*)?.{1,130}?\btoday (?:announced|reported)/i);
  const releasedDay=stamp?dateOnly(stamp[1]):null;
  const note=plain(form).match(/Item\s*2\.02.{0,110}?On ([a-z]+ \d{1,2}, 20\d\d), (.{0,380})/i);
  const periodInForm=note?.[2].match(/quarter (?:which )?ended ([a-z]+ \d{1,2}, 20\d\d)/i);
  const periodEnd=end?dateOnly(end[1]):periodInForm?dateOnly(periodInForm[1]):null;
  const published=note&&/(?:issued (?:a press|an earnings) release|released its financial results|announced its financial results)/i.test(note[2])?dateOnly(note[1]):null;
  const fy=intro.match(/\bQ([1-4]) FY(\d\d(?:\d\d)?) results/i);
  const update=intro.match(/\bQ([1-4]) (20\d\d) Update\b/i);
  const period=head?'FY'+head[2]+' Q'+qNumber(head[1]):fy?'FY'+(fy[2].length===2?'20':'')+fy[2]+' Q'+fy[1]:
    update?'FY'+update[2]+' Q'+update[1]:periodEnd?'截至 '+periodEnd:null;
  requireValue(period);
  const revenue=intro.match(/(?:Consolidated Alphabet revenues (?:increased|decreased) [\d.]+% to|(?:^|[• ])Revenue of) \$([\d,.]+) (billion|million)/i);
  const eps=intro.match(/GAAP and non-GAAP earnings per diluted share were \$([\d.]+\d)/i)
    ||s.match(/Diluted net income per common share \$ [\d.]+ \$ ([\d.]+\d)\b/i);
  const guide=s.match(/outlook for the (first|second|third|fourth) quarter of fiscal (20\d\d)[^:]{0,120}:\s*•?\s*Revenue is expected to be \$([\d.]+) billion(?:, plus or minus ([\d.]+)%)?/i);
  const values={};
  if(revenue)values.revenue=Number(revenue[1].replace(/,/g,''))*(revenue[2].toLowerCase()==='million'?0.01:10);
  if(eps)values.eps=Number(eps[1]);
  if(guide)values.guidance='FY'+guide[2]+' Q'+qNumber(guide[1])+' 营收 '+Number((+guide[3]*10).toFixed(2))+' 亿美元'+(guide[4]?' ±'+guide[4]+'%':'');
  issuerValues(cik,s,values);
  return {period,periodEnd,releasedDay:releasedDay||published,values};
}

// Use only a company's explicit publication time. A call time and a filing timestamp
// are separate events. Never attach a clock to a date-only announcement.
export function nvAnnouncement(html){
  const s=plain(html);
  const match=s.match(/([a-z]+ \d{1,2}, 20\d\d) NVIDIA will host a conference call on [a-z]+, ([a-z]+ \d{1,2})(?:, (20\d\d))?, at .{1,115}?financial results for the (first|second|third|fourth) quarter of fiscal year (20\d\d)/i);
  if(!match)return null;
  const day=dateOnly(match[2]+', '+(match[3]||match[1].slice(-4)));
  const days=(Date.parse(day)-Date.parse(dateOnly(match[1])))/86400000;
  if(days<0||days>100)return null;
  const clock=s.match(/results are publicly announced at (approximately )?(\d{1,2}(?::\d\d)? [ap]\.m\.) PT/i);
  if(!clock||!/ahead of the call/i.test(s))return null;
  return {period:'FY'+match[5]+' Q'+qNumber(match[4]),day,
    at:localInstant(day,clock[2],'America/Los_Angeles'),approx:!!clock[1]};
}
export function alphabetAnnouncement(html){
  const text=plain(html);
  const event=text.match(/(?:release|publish|announce) (?:its )?(?:first|second|third|fourth)[- ]quarter (?:20\d\d )?financial results on (?:[a-z]+, )?([a-z]+ \d{1,2}, 20\d\d)(?: at (\d{1,2}(?::\d\d)? [ap]\.m\.) (?:PT|Pacific Time))?/i);
  const dateOnlyNotice=text.match(/on ([a-z]+ \d{1,2}, 20\d\d) to view the earnings release before the conference call/i);
  if(!event&&!dateOnlyNotice)return null;
  const day=dateOnly((event||dateOnlyNotice)[1]);
  return {day,at:event?.[2]?localInstant(day,event[2],'America/Los_Angeles'):null};
}
async function companySchedule(data,cik,get,now){
  if(cik===1045810){
    data.calendar=nvCalendar;
    const list=await get(nvCalendar);
    const paths=[...new Set(Array.from(list.matchAll(/href="(\/news\/nvidia-sets-conference-call-for-[\w-]+-financial-results[\w-]*)"/ig),m=>m[1]))];
    requireValue(paths.length>0);
    for(const path of paths.slice(0,2)){
      const plan=nvAnnouncement(await get(NV+path));
      if(!plan)continue;
      if(Date.parse(plan.at)>now){data.next={...plan,source:NV+path};continue;}
      if(plan.day===data.releasedDay && plan.period===data.period){
        data.announced={...plan,source:NV+path};
        break;
      }
      if(data.releasedDay && plan.day>data.releasedDay)data.overdue=true;
    }
  }else if(cik===1652044){
    data.calendar=goCalendar;
    const list=await get(goCalendar);
    const path=list.match(/href="(?:https:\/\/abc\.xyz)?(\/investor\/news\/news-details\/20\d\d\/Alphabet-Announces-Date-of-[\w-]+\/(?:default\.aspx)?)"/i)?.[1];
    if(!path)throw Error('No confirmed announcement');
    const event=alphabetAnnouncement(await get(GO+path));
    if(event){
      const {day,at}=event;
      const plan={day,at,source:GO+path};
      if(at?Date.parse(at)>now:day>new Date(now).toISOString().slice(0,10))data.next=plan;
      else if(day===data.releasedDay&&at)data.announced=plan;
      else if(data.releasedDay&&day>data.releasedDay)data.overdue=true;
    }
  }
}

export async function earnings(symbol,get,now){
  const company=requireValue(Object.values(JSON.parse(await get(tickers))).find(c=>c.ticker===symbol.replace('.','-')));
  const cik=+company.cik_str;
  requireValue(Number.isSafeInteger(cik)&&cik>0);
  if(cik===2120882)return koreanRelease(symbol,get,now);
  const filings='https://data.sec.gov/submissions/CIK'+String(cik).padStart(10,'0')+'.json';
  const r=JSON.parse(await get(filings)).filings.recent;
  const eligible=i=>Date.parse(r.acceptanceDateTime[i])<=now;
  const index=r.form.findIndex((form,i)=>form==='8-K'&&/(?:^|,)\s*2\.02(?:,|$)/.test(r.items[i])&&eligible(i));
  requireValue(index>=0);
  const filingUrl=filing(r,index,cik);
  const form=await get(filingUrl);
  const source=new URL(pressLink(form),filingUrl).href;
  const data={...parseResults(await get(source),form,cik),symbol,company:company.title,filing:filingUrl,source,
    accepted:r.acceptanceDateTime[index],next:null};
  requireValue(!data.releasedDay||data.releasedDay<=new Date(now).toISOString().slice(0,10));
  if(data.periodEnd){
    requireValue(data.periodEnd<=r.filingDate[index]);
    if(r.form.some((f,i)=>/^10-[QK]$/.test(f)&&r.reportDate[i]>data.periodEnd&&eligible(i)))data.overdue=true;
    const n=r.form.findIndex((f,i)=>/^10-[QK]$/.test(f)&&r.reportDate[i]===data.periodEnd&&eligible(i));
    if(cik===1652044 && n>=0){
      const url=filing(r,n,cik);
      try{
        const text=plain(await get(url));
        const g=text.match(/In (20\d\d), we expect to significantly increase, relative to (20\d\d), our investment in our technical infrastructure/i);
        if(g&&+g[1]>=+data.periodEnd.slice(0,4)){
          data.values.guidance=g[1]+' 年技术基础设施投资预计较 '+g[2]+' 年显著增加';
          data.guidanceSource=url;
          data.guidanceForm=r.form[n];
        }
      }catch {data.guidanceError=true;}
    }
  }
  try{await companySchedule(data,cik,get,now);}catch {data.calendarError=true;}
  if(now-Date.parse(data.accepted)>130*86400000)data.overdue=true;
  return data;
}

