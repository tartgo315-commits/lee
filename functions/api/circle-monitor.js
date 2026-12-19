const BASE='https://stablecoins.llama.fi/stablecoincharts/all';
const SEC='https://data.sec.gov/submissions/CIK0001876042.json';
const DAY=86400000, TTL=15*60000, KEEP=7*DAY;
const memory=new Map(),pending=new Map();
const SOURCE='https://defillama.com/stablecoins';
const FILING_SOURCE='https://www.sec.gov/edgar/browse/?CIK=1876042';
const recent=(n)=>Number.isFinite(n)&&n>0;
async function getJSON(url){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
  try{
    const r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'LEE Wealth/1.0 (https://lee-dmo.pages.dev/)'},redirect:'error',signal:ctrl.signal});
    if(!r.ok)throw Error('source HTTP '+r.status);
    const text=await r.text();
    if(text.length>10000000)throw Error('unexpected response');
    return JSON.parse(text);
  }finally{clearTimeout(timer);}
}
function series(raw,now){
  if(!Array.isArray(raw))throw Error('invalid history');
  const map=new Map();
  for(const item of raw){
    const stamp=Number(item.date)*1000,amount=item.totalCirculating?.peggedUSD;
    if(Number.isFinite(stamp)&&stamp>0&&stamp<=now&&recent(amount))
      map.set(new Date(stamp).toISOString().slice(0,10),amount);
  }
  return map;
}
export function supplyData(total,usdc,now=Date.now()){
  const a=series(total,now),b=series(usdc,now);
  const pts=[...b].filter(([d,v])=>a.has(d)&&v<=a.get(d)).sort(([a],[b])=>a.localeCompare(b))
    .map(([date,usdc])=>({date,usdc,total:a.get(date),share:usdc/a.get(date)*100}));
  const last=pts.at(-1);
  if(!last||pts.length<2||now-Date.parse(last.date)>7*DAY)throw Error('no recent common reading');
  const changes={};
  for(const days of [7,30,365]){
    const target=Date.parse(last.date)-days*DAY;
    const prev=pts.findLast(x=>Date.parse(x.date)<=target);
    changes[days]=prev&&target-Date.parse(prev.date)<=2*DAY?{
      total:(last.total/prev.total-1)*100,usdc:(last.usdc/prev.usdc-1)*100,share:last.share-prev.share
    }:null;
  }
  return {source:SOURCE,observed:last.date,latest:last,changes,history:pts.filter(x=>Date.parse(x.date)>=Date.parse(last.date)-365*DAY),updated:new Date(now).toISOString()};
}
export function latestFiling(data,now=Date.now()){
  const r=data?.filings?.recent;
  if(!Array.isArray(r?.form))throw Error('invalid filings');
  const candidates=r.form.map((form,i)=>({form,date:r.reportDate?.[i],filed:r.filingDate?.[i],accession:r.accessionNumber?.[i],document:r.primaryDocument?.[i]}))
    .filter(x=>['10-Q','10-K'].includes(x.form)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Date.parse(x.filed)<=now&&/^\d{10}-\d{2}-\d{6}$/.test(x.accession)&&/^[\w.\-]+$/.test(x.document));
  candidates.sort((a,b)=>b.date.localeCompare(a.date)||b.filed.localeCompare(a.filed));
  const f=candidates[0];if(!f)throw Error('no filing');
  return {form:f.form,date:f.date,filed:f.filed,url:'https://www.sec.gov/Archives/edgar/data/1876042/'+f.accession.replaceAll('-','')+'/'+f.document,updated:new Date(now).toISOString(),source:FILING_SOURCE};
}
async function remember(id,cache){
  let x=memory.get(id);
  try{const r=await cache?.match(id);if(r){const y=await r.json();if(!x||y.updated>x.updated)x=y;}}catch{}
  return x;
}
async function save(id,x,cache){
  memory.set(id,x);
  try{await cache?.put(id,Response.json(x,{headers:{'Cache-Control':'public, max-age='+KEEP/1000}}));}catch{}
}
async function cachedFeed(id,load,now,cache){
  const old=await remember(id,cache);
  if(old&&now-Date.parse(old.updated)>=0&&now-Date.parse(old.updated)<TTL)return old;
  if(!pending.has(id))pending.set(id,(async()=>{
    try{
      const data=await load();
      // Never replace a more recent observation with an older source response.
      if(old&&(data.observed||data.date)<(old.observed||old.date))throw Error('older reading');
      await save(id,data,cache);return data;
    }catch{ return old?{...old,stale:true}:{unavailable:true};}
  })().finally(()=>pending.delete(id)));
  return pending.get(id);
}
export async function circleRequest(request,{get=getJSON,now=Date.now(),cache=globalThis.caches?.default}={}){
  if(request.method!=='GET')return Response.json({error:'GET only'},{status:405});
  const origin=new URL(request.url).origin;
  const [supply,filing]=await Promise.all([
    cachedFeed(origin+'/__circle_cache/v1/supply',async()=>{const [a,b]=await Promise.all([get(BASE),get(BASE+'?stablecoin=2')]);return supplyData(a,b,now);},now,cache),
    cachedFeed(origin+'/__circle_cache/v1/filing',async()=>latestFiling(await get(SEC),now),now,cache)
  ]);
  return Response.json({supply,filing},{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export async function onRequest({request}){return circleRequest(request);}
