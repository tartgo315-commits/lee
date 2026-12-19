// Synthetic fixtures only. Live data is never bundled in production.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localInstant,blsData,monthSchedule,beaData,retailData,treasury,statementData,fedSchedule,dotTable,macro,sources} from './functions/_market-data.js';
import {parseResults,nvAnnouncement,alphabetAnnouncement,earnings} from './functions/_market-earnings.js';
import {marketRequest} from './functions/api/market.js';

const b='embargoed until 8:30 a.m. (ET) Thursday, July 11, 2024 ';
const cpi=b+'CONSUMER PRICE INDEX - JUNE 2024 Table A. Percent changes in CPI for All Urban Consumers '+
  'All items 0.0 0.0 0.1 0.0 0.1 0.2 -0.3 3.1 Food 0.2 All items less food and energy 0.1 0.3 0.4 0.1 0.2 0.3 0.0 3.2 Commodities';
const schedule='June 2024 Jul. 11, 2024 08:30 AM July 2024 Aug. 14, 2024 08:30 AM August 2024 Sep. 12, 2024 08:30 AM';
const after=Date.parse('2024-07-12T12:00Z'),before=Date.parse('2024-07-11T12:29Z');
const request=(id,query='feed=cpi')=>new Request('https://'+id+'.test/api/market?'+query);
const fetchFixture=async u=>u===sources.cpi?cpi:schedule;
const broken=async()=>{throw Error('unavailable');};
test('Eastern daylight and standard clocks are independent of the server timezone',()=>{
  assert.equal(localInstant('2024-07-10','8:30 am'),'2024-07-10T12:30:00.000Z');
  assert.equal(localInstant('2024-01-10','8:30 am'),'2024-01-10T13:30:00.000Z');
  assert.equal(localInstant('2024-01-10','2:00 pm'),'2024-01-10T19:00:00.000Z');
});
test('CPI and core month/year values remain distinct from reference month and next release',async()=>{
  const result=await macro('cpi',fetchFixture,after);
  assert.equal(result.period,'2024年6月');
  assert.deepEqual(result.values,{mom:-0.3,yoy:3.1,coreMom:0,coreYoy:3.2});
  assert.deepEqual(result.next,{at:'2024-08-14T12:30:00.000Z',period:'2024年7月'});
  assert.throws(()=>blsData('cpi',cpi.replace('-0.3','N/A')));
});
test('Payroll sign, unemployment level rather than point change, and private hourly earnings',()=>{
  const v=blsData('jobs',b+'THE EMPLOYMENT SITUATION - JUNE 2024 Total nonfarm payroll employment fell by 28,000, and the unemployment rate rose by 0.2 percentage point to 4.3 percent. Average hourly earnings for all employees on private nonfarm payrolls rose by 9 cents, or 0.3 percent, to $30.25. Over the past 12 months, average hourly earnings have increased by 3.2 percent.').values;
  assert.deepEqual(v,{payroll:-28000,unemployment:4.3,hourly:30.25,wageMom:0.3,wageYoy:3.2});
});
test('GDP preserves revision stage, PCE supports a flat month and a negative core reading',()=>{
  const intro='EMBARGOED UNTIL RELEASE AT 8:30 a.m. EST, Tuesday, February 20, 2024 ';
  const gdp=beaData('gdp',intro+'GDP (Second Estimate) and Corporate Profits, 4th Quarter 2023 Real gross domestic product (GDP ) decreased at an annual rate of 0.4 percent.');
  assert.equal(gdp.values.annualized,-0.4);assert.match(gdp.period,/2023 Q4 · 二次/);
  const pce=beaData('pce',intro+'Personal Income and Outlays, January 2024 From the preceding month, the PCE price index was unchanged. Excluding food and energy, the PCE price index decreased 0.2 percent. From the same month one year ago, the PCE price index increased 1.8 percent. Excluding food and energy, the PCE price index rose 2.0 percent.');
  assert.deepEqual(pce.values,{mom:0,coreMom:-0.2,yoy:1.8,coreYoy:2});
});
test('Advance retail feed excludes margin of error and a separate revised-sales schedule',()=>{
  const result=retailData('<item><description>sales for June 2024 were $123.4 billion (+/-0.5 percent) June 2024: 0.0* % Change</description><guid>retail_sales</guid><pubDate>Mon, 15 Jul 2024 08:30:00 -0400</pubDate></item>');
  assert.equal(result.values.mom,0);assert.equal(result.released,'2024-07-15T12:30:00.000Z');
  assert.equal(monthSchedule('Advance Monthly Retail Trade Report Data Month Release Date at 8:30 am July 2024 August 15, 2024 Monthly Retail Trade Report Data Month June 2024 August 14, 2024',true).length,1);
});
test('Treasury uses one observation, never combines maturities across incomplete days',()=>{
  const row=(n,two,ten)=>'<entry><d:NEW_DATE>2024-07-'+n+'T00:00:00</d:NEW_DATE><d:BC_2YEAR>'+two+'</d:BC_2YEAR><d:BC_10YEAR>'+ten+'</d:BC_10YEAR></entry>';
  const v=treasury(row(10,4,5)+row(11,3,'')+row(12,4,4),after);
  assert.equal(v.observed,'2024-07-10T19:30:00.000Z');
  assert.deepEqual(v.values,{twoYear:4,tenYear:5});
});
test('FOMC decision, fractional range, tentative second day, empty dot cells',()=>{
  const v=statementData('July 17, 2024 Federal Reserve issues FOMC statement For release at 2:00 p.m. EDT The Committee decided to lower the target range for the federal funds rate by 1/4 percentage point to 4-1/2 to 4-3/4 percent.');
  assert.deepEqual(v.values,{low:4.5,high:4.75,action:'下调'});
  const dates=fedSchedule('2024 FOMC Meetings <div class="fomc-meeting__month"><strong>July</strong></div><div class="fomc-meeting__date">16-17*</div>');
  assert.equal(dates[0].at,v.released);assert.ok(dates[0].tentative);
  const dot=dotTable('<h4 id="xt6">Figure 2. FOMC participants example</h4><table><tr><th>level</th><th>2024</th><th>2025</th></tr><tr><th>3.500</th><td>&nbsp;</td><td>4</td></tr></table>');
  assert.deepEqual(dot.cells,[[3.5,0,4]]);
});
test('New FOMC meeting without SEP never borrows the previous dot plot',async()=>{
  const cal='2024 FOMC Meetings <div class="fomc-meeting__month">July</div><div class="fomc-meeting__date">16-17</div> <a href="/newsevents/pressreleases/monetary20240717a.htm">HTML</a><a href="/monetarypolicy/fomcprojtabl20240612.htm">HTML</a>';
  const statement='July 17, 2024 Federal Reserve issues FOMC statement For release at 2:00 p.m. EDT The Committee decided to maintain the target range for the federal funds rate at 4 to 4-1/4 percent.';
  const v=await macro('fed',async u=>u===sources.fed?cal:statement,Date.parse('2024-07-18T01:00Z'));
  assert.equal(v.sep,undefined);assert.equal(v.next,null);
});
test('Issuer date, fiscal period, GAAP EPS and revenue guidance remain distinct',()=>{
  const v=parseResults('Example Third Quarter Fiscal 2025 • Revenue of $1.2 billion — Nov. 15, 2024 — Example Inc today reported revenue for the third quarter ended October 31, 2024. GAAP and non-GAAP earnings per diluted share were $1.10 and $2.30. Outlook for the fourth quarter of fiscal 2025 is as follows: • Revenue is expected to be $2.0 billion, plus or minus 5%.');
  assert.equal(v.releasedDay,'2024-11-15');assert.equal(v.period,'FY2025 Q3');assert.equal(v.values.eps,1.1);
  assert.match(v.values.guidance,/FY2025 Q4.*20 亿美元 ±5%/);
});
test('A call time never becomes a publication timestamp',()=>{
  const notice='October 1, 2024 NVIDIA will host a conference call on Tuesday, October 15, at 2 p.m. PT to discuss its financial results for the third quarter of fiscal year 2025.';
  assert.equal(nvAnnouncement(notice),null);
  const timed=nvAnnouncement(notice+' Ahead of the call, results are publicly announced at approximately 1:20 p.m. PT.');
  assert.ok(timed.approx);assert.equal(timed.at,'2024-10-15T20:20:00.000Z');
  assert.deepEqual(alphabetAnnouncement('Conference call on July 22 at 1:30pm PT. Visit on July 22, 2024 to view the earnings release before the conference call.'),{day:'2024-07-22',at:null});
});
test('Only already accepted 8-K item 2.02, with an official exhibit on SEC',async()=>{
  const r={form:['8-K','8-K','8-K'],items:['2.02','1.01','2.02,9.01'],acceptanceDateTime:['2025-01-01T01:00Z','2024-07-11T01:00Z','2024-07-10T01:00Z'],accessionNumber:['','','0000000042-24-000001'],primaryDocument:['','','a.htm'],filingDate:['','','2024-07-10']};
  const fetcher=async url=>url.includes('company_tickers')?'{"0":{"ticker":"ABC","cik_str":42,"title":"ABC"}}':url.includes('submissions')?JSON.stringify({filings:{recent:r}}):url.endsWith('a.htm')?'<a href="ex99.htm">Press Release</a>':'Second Quarter 2024 Results ABC today announced financial results for the quarter ended June 30, 2024.';
  const out=await earnings('ABC',fetcher,after);
  assert.equal(out.releasedDay,null);assert.equal(out.accepted,r.acceptanceDateTime[2]);assert.equal(out.next,null);
  assert.equal(out.values.guidance,undefined);assert.equal(out.source,'https://www.sec.gov/Archives/edgar/data/42/000000004224000001/ex99.htm');
});
test('Shared cache, independent TTL, stale on error, missing initial data and embargo guard',async()=>{
  const req=request('cache');
  let calls=0;
  const get=async u=>{calls++;return fetchFixture(u);};
  const fetchAt=async(now,fn=get)=>(await marketRequest(req,{get:fn,now})).json();
  const [v,w]=await Promise.all([fetchAt(after),fetchAt(after)]);
  assert.equal(calls,2);assert.deepEqual(v,w);
  assert.ok((await fetchAt(after+1000)).cached);assert.equal(calls,2);
  const old=await fetchAt(after+16*60000,broken);
  assert.ok(old.stale);assert.equal(old.updated,v.updated);assert.deepEqual(old.values,v.values);
  const cold=await marketRequest(request('cold'),{get:broken,now:after});assert.equal(cold.status,503);
  const early=await marketRequest(request('early'),{get,now:before});assert.equal(early.status,503);
});
test('After release deadline never label the previous print as new or list a past date as next',async()=>{
  const req=request('late');
  const first=await (await marketRequest(req,{get:fetchFixture,now:after})).json();
  const newTime=Date.parse(first.next.at)+10;
  const late=await (await marketRequest(req,{get:fetchFixture,now:newTime})).json();
  assert.equal(late.reason,'pending');assert.ok(late.stale);assert.equal(late.updated,first.updated);
  assert.ok(Date.parse(late.next.at)>newTime);
  const updated=async u=>u===sources.cpi?cpi.replace('Thursday, July 11','Wednesday, August 14').replace('JUNE','JULY'):schedule;
  const fresh=await (await marketRequest(req,{get:updated,now:newTime+30000})).json();
  assert.equal(fresh.period,'2024年7月');assert.ok(!fresh.stale);
  assert.equal(fresh.next.period,'2024年8月');assert.notEqual(fresh.updated,first.updated);
});
test('Calendar failure preserves a valid release without inventing a date',async()=>{
  const v=await macro('cpi',async url=>url===sources.cpi?cpi:broken(),after);
  assert.equal(v.next,null);assert.ok(v.calendarError);assert.equal(v.values.yoy,3.1);
});
test('Inputs are allowlisted and unsupported input cannot trigger an arbitrary request',async()=>{
  for(const q of ['feed=__proto__','feed=cpi&symbol=ABC','feed=earnings&symbol=https://example.org','feed=earnings&symbol=','feed=bond'])assert.equal((await marketRequest(request('bad',q),{get:broken})).status,400);
  assert.equal((await marketRequest(new Request('https://local.test/api/market?feed=cpi',{method:'POST'}))).status,405);
});
test('An issuer release can use the 8-K announcement date, never its acceptance time',()=>{
  const data=parseResults('Q2 FY24 results. Total quarterly revenues increased 9% to $9.4 billion. Guidance for Q3 FY 2024 Total revenues are expected to grow between 3% and 5% in constant currency and between 2% and 4% in USD.',
    'Item 2.02 Results of Operations and Financial Condition On June 11, 2024, Sample Corp. issued a press release announcing financial results for its fiscal second quarter ended May 31, 2024.',1341439);
  assert.equal(data.releasedDay,'2024-06-11');
  assert.equal(data.periodEnd,'2024-05-31');assert.equal(data.period,'FY2024 Q2');
  assert.equal(data.values.revenue,94);assert.match(data.values.guidance,/2%–4%/);
});
test('Foreign issuer source retains won and Korean publication date independently of SEC',async()=>{
  const getter=async url=>url.includes('company_tickers')?'{"0":{"ticker":"SKHY","cik_str":2120882,"title":"SK hynix"}}':
    url.includes('financial-results/')?'<a href="https://news.skhynix.com/en/q2-2024-business-results/">Release</a>':
    'SK hynix Announces 2Q24 Financial Results Seoul, July 17, 2024 – SK hynix recorded 10.5678 trillion won in revenues, 2.1234 trillion won in operating profit';
  const out=await earnings('SKHY',getter,Date.parse('2024-07-22T12:00Z'));
  assert.equal(out.releasedDay,'2024-07-17');assert.equal(out.accepted,undefined);
  assert.equal(out.values.revenueWon,10.5678);assert.equal(out.values.revenue,undefined);
});
test('Workers upstream request uses manual redirects and rejects cross-site redirects',async()=>{
  const saved=globalThis.fetch;
  const checks=[];
  try{
    globalThis.fetch=async (url,options)=>{
      checks.push(options.redirect);
      return new Response('',{status:302,headers:{location:'https://example.invalid/'}});
    };
    const res=await marketRequest(request('redirect'),{now:after});
    assert.deepEqual(checks,['manual','manual']);assert.equal(res.status,503);
    assert.equal((await res.json()).reason,'source-302');
  }finally{globalThis.fetch=saved;}
});
test('Site mirrors have the same board, route and markup',()=>{
  for(const f of ['index.html','market-board.css','market-board.js','functions/api/market.js','functions/_market-data.js','functions/_market-earnings.js','api/market.js']){
    assert.equal(fs.readFileSync(new URL(f,import.meta.url),'utf8'),fs.readFileSync(new URL('./public/'+f,import.meta.url),'utf8'));
  }
});

