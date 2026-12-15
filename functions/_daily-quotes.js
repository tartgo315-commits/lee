import '../calculation-engine.js';
import '../stock-sessions.js';
import { fetchFundNav } from './_fund-nav.js';
import { fetchNasdaqQuote } from './_nasdaq-quote.js';
import { fetchCcbGold } from './_ccb-gold.js';

const W=globalThis.WealthMath, sessions=globalThis.StockSessions;
const valid=n=>Number.isFinite(n)&&n>0;
const safely=async job=>{try{return await job();}catch{return null;}};
async function json(fetcher,url){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5500);
  try{
    const r=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'Mozilla/5.0'},signal:controller.signal});
    return r.ok?await r.json():null;
  }finally{clearTimeout(timer);}
}
async function chart(fetcher,symbol,currency,extended=false){
  const data=await json(fetcher,'https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?interval=1m&range=1d'+(extended?'&includePrePost=true':''));
  const r=data?.chart?.result?.[0];
  return !data?.chart?.error&&r?.meta?.symbol===symbol&&r.meta.currency===currency?r:null;
}
async function rates(fetcher,now){
  const [usd,aud]=await Promise.all([['CNY=X','CNY'],['AUDUSD=X','USD']].map(async ([s,c])=>{
    const r=await safely(()=>chart(fetcher,s,c)),at=r?.meta?.regularMarketTime*1000,price=Number(r?.meta?.regularMarketPrice);
    return valid(price)&&at<=now+120000&&at>=now-72*3600000?{at,price}:null;
  }));
  if(usd&&aud&&usd.price>1&&usd.price<20&&aud.price>.1&&aud.price<3&&Math.abs(usd.at-aud.at)<21600000){
    return {USD:usd.price,AUD:usd.price*aud.price,at:Math.min(usd.at,aud.at)};
  }
  const d=await safely(()=>json(fetcher,'https://latest.currency-api.pages.dev/v1/currencies/cny.json'));
  if(W.dayIndex(d?.date)!=null&&d.cny?.usd>.05&&d.cny.usd<1&&d.cny.aud>.05&&d.cny.aud<1){
    const at=Date.parse(d.date);
    if(at<=now&&at>=now-5*86400000)return {USD:1/d.cny.usd,AUD:1/d.cny.aud,at,reference:true};
  }
  return null;
}

async function equity(fetcher,symbol,currency,now){
  if(!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(symbol))return null;
  const [official,raw]=await Promise.all([
    currency==='USD'?safely(()=>fetchNasdaqQuote(symbol,fetcher,()=>now)):null,
    safely(()=>chart(fetcher,symbol,currency,true))
  ]);
  // Only the newest valid bar is needed in addition to the regular session quote.
  let best=official?{price:official.price,at:official.quoteAt,reference:official.delayed}:null;
  if(raw){
    const closes=raw.indicators?.quote?.[0]?.close||[],stamps=raw.timestamp||[];
    const i=closes.findLastIndex((price,i)=>valid(price)&&stamps[i]>0&&stamps[i]*1000<=now+120000);
    const result={meta:raw.meta,timestamp:i>=0?[stamps[i]]:[],indicators:{quote:[{close:i>=0?[closes[i]]:[]}]}};
    const q=sessions.select(sessions.fromChart({chart:{result:[result]}},symbol,now),now);
    if(q?.at&&(!best||q.at>best.at))best={price:q.price,at:q.at,reference:q.estimated};
  }
  return valid(best?.price)&&best.at>=now-7*86400000?best:null;
}

// Work on cloned rows only. Market providers see public symbols, never balances or quantities.
export async function refreshDailyQuotes(data,now,fetcher=fetch){
  const products=data.products.map(p=>({...p})),fx={...data.fx};
  const jobs=new Map(),quotes={},cache=data.dailyNav?.quotes||{};
  const today=W.dateInZone(new Date(now),'Asia/Shanghai');
  const load=(id,job)=>{
    if(!jobs.has(id))jobs.set(id,safely(job));
    return jobs.get(id);
  };
  const tasks=[];
  let references=0;
  for(const p of products){
    if(p.type==='stock_us'&&Number(p.shares)>0){
      const {ticker,currency}=W.stockIdentity(p),key='stock:'+ticker;
      tasks.push(async()=>{
        const q=await load(key,()=>equity(fetcher,ticker,currency,now));
        const local=p.quoteSelection?.at||0;
        const best=cache[key]?.at>(q?.at||0)?cache[key]:q;
        if(valid(best?.price)&&best.at>=local&&best.at<=now+120000){
          p.currentPrice=best.price;quotes[key]=best;
          p.quoteReference=!q||best!==q||!!best.reference||now-best.at>24*3600000;
        }else p.quoteReference=true;
        if(p.quoteReference)references++;
      });
    }else if(p.type==='fund_cn'&&Number(p.fundShares)>0){
      const code=String(p.fundCode||'').trim(),key='fund:'+code;
      if(!/^\d{6}$/.test(code)||(p.fundCurrency||'CNY')!=='CNY'){references++;continue;}
      tasks.push(async()=>{
        const q=await load(key,()=>fetchFundNav(code,fetcher));
        const choices=[q,cache[key],{price:Number(p.fundPrice),date:p.updatedAt,type:p.fundQuoteType,code}]
          .filter(v=>v?.code===code&&valid(v.price)&&W.dayIndex(v.date)!=null&&v.date<=today&&['official','estimate'].includes(v.type))
          .sort((a,b)=>Number(b.type==='official')-Number(a.type==='official')||b.date.localeCompare(a.date));
        const best=choices[0];
        if(best){
          p.fundPrice=best.price;p.fundQuoteType=best.type;
          quotes[key]={code,price:best.price,date:best.date,type:best.type};
        }
        if(!best||best!==q||best.type!=='official'||W.dayIndex(today)-W.dayIndex(best.date)>4)references++;
      });
    }else if(p.type==='gold'&&Number(p.grams)>0&&/建行|建设银行|CCB/i.test((p.account||'')+' '+(p.name||''))){
      tasks.push(async()=>{
        const q=await load('gold',()=>fetchCcbGold(fetcher,()=>now));
        const best=[q,cache.gold,p.goldQuote].filter(v=>v?.source==='ccb_redemption'&&valid(v.price)&&Date.parse(v.quoteAt)<=now+60000)
          .sort((a,b)=>Date.parse(b.quoteAt)-Date.parse(a.quoteAt))[0];
        if(best){p.goldPrice=best.price;p.goldQuote=best;quotes.gold=best;}
        if(!q||q!==best||q.stale){p.goldQuoteFailedAt=new Date(now).toISOString();references++;}
        else delete p.goldQuoteFailedAt;
      });
    }
  }
  if(products.some(p=>p.type==='stock_us'||(p.tdCur||p.fundCurrency||p.currency||'CNY')!=='CNY')||
     Object.values(data.usAccountMeta||{}).some(m=>Number(m?.idleUsd)>0)){
    tasks.push(async()=>{
      const q=await rates(fetcher,now);
      const best=cache.fx?.at>(q?.at||0)?cache.fx:q;
      if(best&&!(Date.parse(data.fxMeta?.quoteAt)>best.at)&&valid(best.USD)&&valid(best.AUD)){
        fx.USD=best.USD;fx.AUD=best.AUD;quotes.fx=best;
      }
      if(!best||best!==q||best.reference||!quotes.fx||now-best.at>86400000)references++;
    });
  }
  await Promise.all(tasks.map(fn=>fn()));
  return {products,fx,quotes,references};
}
