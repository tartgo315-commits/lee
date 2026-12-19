import {macro, requireValue} from '../_market-data.js';
import {earnings} from '../_market-earnings.js';

const feeds=new Set(['cpi','jobs','gdp','pce','retail','fed','bonds','earnings']);
const TTL=15*60000, KEEP=30*86400;
const local=new Map(), pending=new Map();
const upstreamHosts=new Set(['www.bls.gov','www.bea.gov','apps.bea.gov','www.census.gov','home.treasury.gov',
  'www.federalreserve.gov','www.sec.gov','data.sec.gov','abc.xyz','nvidianews.nvidia.com','news.skhynix.com']);
let tickerMap;
async function retrieve(url){
  const u=new URL(url);
  requireValue(u.protocol==='https:' && upstreamHosts.has(u.host));
  if(u.pathname==='/files/company_tickers.json' && tickerMap?.until>Date.now())return tickerMap.text;
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),11000);
  try{
    const r=await fetch(url,{signal:ctrl.signal,redirect:'manual',headers:{
      'User-Agent':'LEE Wealth/1.0 (https://lee-dmo.pages.dev/)',Accept:'*/*'
    }});
    if(!r.ok)throw new Error('source-'+r.status);
    const text=await r.text();
    requireValue(text && text.length<12500000);
    if(u.pathname==='/files/company_tickers.json' && JSON.parse(text)['0']?.ticker) tickerMap={text,until:Date.now()+86400000};
    return text;
  }finally{clearTimeout(timer);}
}
function lastTime(data){return Date.parse(data.observed||data.released||data.accepted||data.releasedDay);}
export function isDue(data,now){
  return (data.next?.at && Date.parse(data.next.at)<=now) ||
    (data.next?.day && !data.next.at && data.next.day<=new Date(now).toISOString().slice(0,10));
}
// Edge cache stores only parsed public facts, with no session headers or account identifiers.
// The short freshness window is separate from the retention period for failure recovery.
async function remembered(id,cache){
  let entry=local.get(id);
  try{
    const hit=await cache?.match(id);
    if(hit){
      const disk=await hit.json();
      if(!entry || disk.updated>entry.updated)entry=disk;
    }
  }catch { /* use in-memory fallback */ }
  return entry;
}
async function save(id,data,cache){
  if(local.size>=128)local.delete(local.keys().next().value);
  local.set(id,data);
  try{
    await cache?.put(id,Response.json(data,{headers:{'Cache-Control':'public, max-age='+KEEP}}));
  }catch { /* memory cache remains available */ }
}
function send(data,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export async function marketRequest(request,{get=retrieve,now=Date.now(),cache=globalThis.caches?.default}={}){
  if(request.method!=='GET')return send({error:'GET only'},405);
  const url=new URL(request.url),key=url.searchParams.get('feed'),symbol=url.searchParams.get('symbol')||'';
  if(!feeds.has(key)||(key==='earnings'?!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)||symbol.endsWith('.AX'):!!symbol))return send({error:'invalid feed'},400);
  const id=url.origin+'/__market_cache/v2/'+key+'/'+symbol;
  const old=await remembered(id,cache);
  const age=old?now-Date.parse(old.updated):Infinity;
  const force=url.searchParams.get('refresh')==='1';
  if(old && !isDue(old,now) && age>=0 && age<(force?60000:TTL))return send({...old,cached:true});
  if(!pending.has(id)){
    const run=async()=>{
      const result=key==='earnings'?await earnings(symbol,get,now):await macro(key,get,now);
      const time=lastTime(result);
      requireValue(time<=now && (!old||time>=lastTime(old)));
      requireValue(Object.values(result.values).every(v=>typeof v!=='number'||Number.isFinite(v)));
      if(old && time===lastTime(old)){
        if(result.calendarError && old.next)result.next=old.next;
        if(result.calendarError && old.announced)result.announced=old.announced;
        if(result.sepError&&old.dots){result.dots=old.dots;result.sep=old.sep;}
        if(result.guidanceError && old.guidanceSource){
          result.values.guidance=old.values.guidance;
          result.guidanceSource=old.guidanceSource;result.guidanceForm=old.guidanceForm;
        }
      }
      const due=result.overdue || (old&&isDue(old,now)&&time<=lastTime(old));
      const data={...result,key,updated:new Date(now).toISOString()};
      if(due)return {...(old||data),stale:true,reason:'pending',next:result.next||null};
      await save(id,data,cache);
      return data;
    };
    pending.set(id,run().finally(()=>pending.delete(id)));
  }
  try{return send(await pending.get(id));}
  catch(error){
    const reason=/^source-\d{3}$/.test(error.message)?error.message:error.message==='Unconfirmed release'?'unconfirmed':error.name==='AbortError'?'timeout':'fetch';
    return old?send({...old,stale:true,reason}):send({key,unavailable:true,reason},503);
  }
}
export async function onRequest({request}){return marketRequest(request);}

